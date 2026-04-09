import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getClientAuthSession } from '../lib/clientAuthSession';
import { File, GenerationStep, GeneratedProject, AIModel, type ChatAttachment } from '../types';
import { RealtimeChannel } from '@supabase/supabase-js';
import { capturePostHogEvent } from '@/lib/posthog-client';

const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_BASE_DELAY_MS = 1200;
const DEFAULT_MAX_DELAY_MS = 6000;
const MAX_CONTEXT_FILE_COUNT = 12;
const MAX_CONTEXT_FILE_CHARS = 8000;
const MAX_CONTEXT_TOTAL_CHARS = 60000;
const GENERATION_JOB_STATUS_POLL_INTERVAL_MS = 1500;
const GENERATION_JOB_STATUS_TIMEOUT_MS = (() => {
    const raw = Number(process.env.NEXT_PUBLIC_AETHER_JOB_STATUS_TIMEOUT_MS || '');
    if (Number.isFinite(raw) && raw > 0) {
        return Math.min(Math.max(Math.round(raw), 30_000), 30 * 60_000);
    }
    return 5 * 60_000;
})();
const GENERATION_JOB_REALTIME_ENABLED = (() => {
    const enabled = parseBooleanEnv(process.env.NEXT_PUBLIC_AETHER_GENERATION_JOBS_REALTIME);
    if (enabled != null) return enabled;
    return true;
})();
const GENERATION_JOB_POLL_MAX_INTERVAL_MS = (() => {
    const raw = Number(process.env.NEXT_PUBLIC_AETHER_JOB_STATUS_POLL_MAX_MS || '');
    if (Number.isFinite(raw) && raw > 0) {
        return Math.min(Math.max(Math.round(raw), 2000), 60_000);
    }
    return 15_000;
})();

function parseBooleanEnv(value: string | undefined): boolean | null {
    if (typeof value !== 'string') return null;
    const normalized = value.trim().toLowerCase();
    if (!normalized) return null;
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return null;
}

function parseCanaryUserIdSet(raw: string | undefined) {
    const ids = String(raw || '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean);
    return new Set(ids);
}

function parseCanaryPercent(raw: string | undefined): number | null {
    if (!String(raw || '').trim()) return null;
    const parsed = Number(String(raw || '').trim());
    if (!Number.isFinite(parsed)) return null;
    return Math.min(100, Math.max(0, parsed));
}

function stablePercentForUserId(userId: string): number {
    // Simple deterministic hash -> [0, 99]
    let hash = 0;
    for (let i = 0; i < userId.length; i += 1) {
        hash = ((hash << 5) - hash + userId.charCodeAt(i)) | 0;
    }
    return Math.abs(hash) % 100;
}

/**
 * Get file type for icon display
 */
const getFileType = (filename: string): GenerationStep['fileType'] => {
    const ext = filename.split('.').pop()?.toLowerCase();
    if (ext === 'tsx' || ext === 'ts' || ext === 'jsx' || ext === 'js') return 'tsx';
    if (ext === 'css') return 'css';
    if (ext === 'json') return 'json';
    if (ext === 'html' || ext === 'htm') return 'html';
    return 'other';
};

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(attempt: number) {
    const exp = Math.min(DEFAULT_MAX_DELAY_MS, DEFAULT_BASE_DELAY_MS * Math.pow(2, Math.max(0, attempt - 1)));
    const jitter = exp * (0.2 + Math.random() * 0.2);
    return Math.round(exp + jitter);
}

function getErrorStatus(err: unknown): number | undefined {
    if (!err || typeof err !== 'object') return undefined;
    const anyErr = err as { status?: unknown; context?: { status?: unknown } };
    const status = anyErr.status ?? anyErr.context?.status;
    return typeof status === 'number' ? status : undefined;
}

function getErrorMessage(err: unknown): string {
    if (err instanceof Error) return err.message;
    try {
        return JSON.stringify(err);
    } catch {
        return String(err);
    }
}

async function throwEdgeFunctionError(err: unknown, response?: Response) {
    let message = getErrorMessage(err);
    let status = getErrorStatus(err);
    let code: string | undefined;

    if (response) {
        status = response.status || status;
        const responseType = (response.headers.get('Content-Type') ?? 'text/plain').split(';')[0].trim();
        try {
            if (responseType === 'application/json') {
                const body = (await response.json().catch(() => null)) as null | { error?: unknown; code?: unknown };
                if (body && typeof body === 'object') {
                    if (body.code) code = String(body.code);
                    if (body.error) message = String(body.error);
                }
            } else {
                const text = await response.text().catch(() => '');
                if (text) message = text;
            }
        } catch {
            // ignore
        }
    }

    const errorOut = new Error(code ? `${message} (${code})` : message) as Error & { status?: number; code?: string };
    if (status) errorOut.status = status;
    if (code) errorOut.code = code;
    throw errorOut;
}

function isRetryableGenerationError(err: unknown) {
    const errCode = (err as { code?: unknown })?.code;
    if (typeof errCode === 'string') {
        const normalizedCode = errCode.trim().toUpperCase();
        // Our own gateway limits should fail fast (retrying just burns more rate-limit budget).
        if (
            normalizedCode === 'RATE_LIMITED'
            || normalizedCode === 'CONCURRENCY_LIMIT'
            || normalizedCode === 'EMAIL_NOT_VERIFIED'
        ) {
            return false;
        }
    }
    const message = getErrorMessage(err).toLowerCase();
    if (message.includes('worker_limit')) return false;
    if (message.includes('generation_output_too_large')) return false;
    if (message.includes('generation_timeout')) return false;
    if (message.includes('generation job timed out before completion')) return false;
    if (message.includes('failed to send a request to the edge function')) return true;
    if (message.includes('no response')) return true;
    // Plan quota exhaustion should surface immediately without retry loops.
    if (
        message.includes('generation_quota_exceeded') ||
        message.includes('monthly_limit_reached')
    ) {
        return false;
    }
    const status = getErrorStatus(err);
    if (status === 429 || status === 502 || status === 503 || status === 504) return true;
    if (message.includes('429') || message.includes('rate limit') || message.includes('quota')) return true;
    if (message.includes('502') || message.includes('bad gateway') || message.includes('gateway timeout') || message.includes('upstream')) return true;
    if (message.includes('503') || message.includes('unavailable') || message.includes('overloaded')) return true;
    if (message.includes('failed to fetch')) return true;
    if (message.includes('networkerror')) return true;
    if (message.includes('timeout') || message.includes('timed out')) return true;
    return false;
}

function isEmailNotVerifiedError(err: unknown) {
    const errCode = String((err as { code?: unknown })?.code || '').trim().toUpperCase();
    if (errCode === 'EMAIL_NOT_VERIFIED') return true;
    const message = getErrorMessage(err).toLowerCase();
    return message.includes('email_not_verified') || message.includes('verify your email to unlock free credits');
}

function captureGenerationBlockedEvent(err: unknown) {
    if (!isEmailNotVerifiedError(err)) return;
    capturePostHogEvent('generation_blocked_unverified_email');
}

function shouldFallbackFromGeminiPro(err: unknown, provider: string, modelId: string) {
    if (provider !== 'gemini') return false;
    if (!String(modelId || '').toLowerCase().includes('pro')) return false;
    const status = getErrorStatus(err);
    if (status === 502 || status === 503 || status === 504) return true;
    const message = getErrorMessage(err).toLowerCase();
    return (
        message.includes('bad gateway')
        || message.includes('gateway timeout')
        || message.includes('upstream')
        || message.includes('no files were generated')
        || message.includes('incomplete_generation')
        || message.includes('generation_no_html_output')
        || message.includes('generation ended before closing the project')
        || message.includes('generation ended before all files were fully written')
        || message.includes('failed to send a request to the edge function')
        || message.includes('no response')
        || message.includes('timeout')
        || message.includes('timed out')
    );
}

type GenerateAppResponse = {
    files?: Array<{ name: string; content: string; type: string }>;
    previewCode?: string;
    buildPlan?: string;
    build_plan?: string;
    buildSummary?: string;
    build_summary?: string;
    tokenCount?: number;
    token_count?: number;
    cacheHit?: boolean;
    deduped?: boolean;
    error?: string;
};

type GenerateAppInvokeBody = {
    prompt: string;
    sessionId?: string;
    provider: string;
    modelId: string;
    bypassCache: boolean;
    currentFiles: Array<{ name: string; content: string; type: string }>;
    attachments?: ChatAttachment[];
};

function truncateText(value: string, maxChars: number) {
    const source = String(value || '');
    if (source.length <= maxChars) return source;
    return `${source.slice(0, maxChars)}\n\n[...truncated ${source.length - maxChars} chars...]`;
}

function buildBoundedCurrentFiles(files: File[]) {
    const boundedFiles = (files || []).slice(0, MAX_CONTEXT_FILE_COUNT);
    const output: Array<{ name: string; content: string; type: string }> = [];
    let used = 0;

    for (const file of boundedFiles) {
        const name = String(file?.name || '').trim();
        if (!name) continue;
        const content = truncateText(String(file?.content || ''), MAX_CONTEXT_FILE_CHARS);
        const nextUsed = used + name.length + content.length;
        if (nextUsed > MAX_CONTEXT_TOTAL_CHARS) break;
        output.push({
            name,
            content,
            type: file.type,
        });
        used = nextUsed;
    }

    return output;
}

function normalizeGeneratedResponse(typedData: GenerateAppResponse | null): GeneratedProject {
    const files: File[] = (typedData?.files || []).map((f) => ({
        name: f.name,
        content: f.content,
        type: f.type as File['type'],
    }));

    const previewCode = typedData?.previewCode || '';
    const safeFiles = (() => {
        if (files.length > 0) return files;
        if (!previewCode.trim()) return files;
        return [{
            name: 'index.html',
            content: previewCode,
            type: 'html' as const,
        }];
    })();

    if (safeFiles.length === 0 && !previewCode.trim()) {
        throw new Error('No files were returned from generation. Please retry with a shorter prompt.');
    }

    return {
        files: safeFiles,
        previewCode,
        buildPlan: typedData?.buildPlan || typedData?.build_plan || '',
        buildSummary: typedData?.buildSummary || typedData?.build_summary || '',
        tokenCount: typedData?.tokenCount || typedData?.token_count || 0,
        cacheHit: Boolean(typedData?.cacheHit),
        deduped: Boolean(typedData?.deduped),
    };
}

type GenerationJobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

type GenerateAppJobResponse = {
    jobId?: string;
    status?: string;
    output?: GenerateAppResponse;
    error?: string | null;
};

function shouldUseGenerationJobsForUser(userId: string) {
    const enabled = parseBooleanEnv(process.env.NEXT_PUBLIC_AETHER_USE_GENERATION_JOBS) ?? false;
    if (!enabled) return false;

    const canaryUserIds = parseCanaryUserIdSet(process.env.NEXT_PUBLIC_AETHER_GENERATION_JOBS_CANARY_USER_IDS);
    if (canaryUserIds.size > 0) {
        return canaryUserIds.has(userId);
    }

    const canaryPercent = parseCanaryPercent(process.env.NEXT_PUBLIC_AETHER_GENERATION_JOBS_CANARY_PERCENT);
    if (canaryPercent != null) {
        if (canaryPercent <= 0) return false;
        if (canaryPercent >= 100) return true;
        return stablePercentForUserId(userId) < canaryPercent;
    }

    return true;
}

function normalizeJobStatus(value: unknown): GenerationJobStatus | null {
    const raw = String(value || '').trim().toLowerCase();
    if (raw === 'pending' || raw === 'running' || raw === 'completed' || raw === 'failed' || raw === 'cancelled') {
        return raw;
    }
    return null;
}

function isGenerationJobsUnavailableError(err: unknown) {
    const status = getErrorStatus(err);
    if (status === 404 || status === 501) return true;
    const message = getErrorMessage(err).toLowerCase();
    if (!message.includes('generate-app-job')) return false;
    return (
        message.includes('not found')
        || message.includes('does not exist')
        || message.includes('failed to send a request to the edge function')
    );
}

async function invokeGenerateAppDirect(accessToken: string, body: GenerateAppInvokeBody): Promise<GenerateAppResponse | null> {
    const { data, error, response } = await supabase.functions.invoke('generate-app', {
        headers: { Authorization: `Bearer ${accessToken}` },
        body,
    });

    if (error) {
        await throwEdgeFunctionError(error, response);
    }

    const typed = data as GenerateAppResponse | null;
    if (typed?.error) {
        throw new Error(String(typed.error));
    }
    return typed;
}

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

async function pollGenerationJob(
    accessToken: string,
    jobId: string,
    functionName: string
): Promise<GenerateAppResponse | null> {
    const startedAtMs = Date.now();

    const deferred = createDeferred<GenerateAppResponse | null>();
    let done = false;

    const finalizeFromPayload = (statusPayload: GenerateAppJobResponse | null) => {
        const status = normalizeJobStatus(statusPayload?.status);
        if (!status) {
            throw new Error('Invalid generation job status response.');
        }

        if (status === 'completed') {
            const output = statusPayload?.output || null;
            if (output?.error) {
                throw new Error(String(output.error));
            }
            return { done: true, output };
        }

        if (status === 'failed' || status === 'cancelled') {
            throw new Error(String(statusPayload?.error || `Generation job ${status}.`));
        }

        return { done: false as const };
    };

    const pollOnce = async () => {
        const { data, error, response } = await supabase.functions.invoke(functionName, {
            headers: { Authorization: `Bearer ${accessToken}` },
            body: { action: 'status', jobId },
        });

        if (error) {
            await throwEdgeFunctionError(error, response);
        }

        const statusPayload = data as GenerateAppJobResponse | null;
        const result = finalizeFromPayload(statusPayload);
        if (result.done) {
            done = true;
            deferred.resolve(result.output);
        }
    };

    let channel: RealtimeChannel | null = null;
    if (GENERATION_JOB_REALTIME_ENABLED) {
        channel = supabase
            .channel(`generation_job_${jobId}`)
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'generation_jobs',
                    filter: `id=eq.${jobId}`,
                },
                (payload) => {
                    if (done) return;
                    const newRow = payload.new as Partial<{ status?: unknown }>;
                    const nextStatus = normalizeJobStatus(newRow?.status);
                    if (!nextStatus) return;
                    if (nextStatus === 'completed' || nextStatus === 'failed' || nextStatus === 'cancelled') {
                        void pollOnce().catch((err) => {
                            if (done) return;
                            done = true;
                            deferred.reject(err);
                        });
                    }
                }
            )
            .subscribe((status) => {
                if (done) return;
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    // Realtime is best-effort; polling will still resolve.
                    console.warn(`Realtime subscription for ${jobId} failed (${status}). Falling back to polling.`);
                }
            });
    }

    const hasVisibilityApi =
        typeof document !== 'undefined'
        && typeof document.addEventListener === 'function'
        && typeof document.removeEventListener === 'function';

    const isPageHidden = () => {
        if (!hasVisibilityApi) return false;
        return document.visibilityState === 'hidden';
    };

    const waitForVisibleOrDone = (maxWaitMs: number) => {
        if (!hasVisibilityApi || !isPageHidden() || done) {
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            let timeoutId: number | null = null;
            const cleanup = () => {
                document.removeEventListener('visibilitychange', onVisibilityChange);
                if (timeoutId != null) clearTimeout(timeoutId);
            };
            const finish = () => {
                cleanup();
                resolve();
            };
            const onVisibilityChange = () => {
                if (done) return finish();
                if (!isPageHidden()) return finish();
            };

            document.addEventListener('visibilitychange', onVisibilityChange);
            if (Number.isFinite(maxWaitMs) && maxWaitMs > 0) {
                timeoutId = setTimeout(finish, Math.round(maxWaitMs)) as unknown as number;
            }
        });
    };

    const pollLoop = async () => {
        let nextDelayMs = GENERATION_JOB_STATUS_POLL_INTERVAL_MS;
        while (!done && Date.now() - startedAtMs <= GENERATION_JOB_STATUS_TIMEOUT_MS) {
            if (isPageHidden()) {
                // Avoid hammering the gateway while the tab is in the background.
                const remainingMs = Math.max(0, GENERATION_JOB_STATUS_TIMEOUT_MS - (Date.now() - startedAtMs));
                await waitForVisibleOrDone(remainingMs);
                // If we became visible, continue loop and poll immediately.
                if (done) return;
            }

            try {
                await pollOnce();
            } catch (err) {
                if (done) return;
                done = true;
                deferred.reject(err);
                return;
            }

            if (done) return;
            // Exponential backoff with jitter to reduce request volume at scale.
            const jitter = Math.round(nextDelayMs * (0.15 + Math.random() * 0.2));
            await sleep(nextDelayMs + jitter);
            nextDelayMs = Math.min(GENERATION_JOB_POLL_MAX_INTERVAL_MS, Math.round(nextDelayMs * 1.35));
        }

        if (!done) {
            done = true;
            deferred.reject(new Error('Generation job timed out before completion. Please retry.'));
        }
    };

    // Kick once immediately (covers cases where realtime publication isn't enabled for generation_jobs).
    void pollLoop();

    try {
        return await deferred.promise;
    } finally {
        done = true;
        if (channel) {
            try {
                await channel.unsubscribe();
            } catch {
                // ignore
            }
        }
    }
}

async function invokeGenerateAppViaJobs(accessToken: string, body: GenerateAppInvokeBody): Promise<GenerateAppResponse | null> {
    const { data, error, response } = await supabase.functions.invoke('generate-app-job', {
        headers: { Authorization: `Bearer ${accessToken}` },
        body: { action: 'start', request: body },
    });

    if (error) {
        await throwEdgeFunctionError(error, response);
    }

    const startPayload = data as GenerateAppJobResponse | null;
    const status = normalizeJobStatus(startPayload?.status);
    if (!status) {
        throw new Error('Invalid generation job start response.');
    }

    if (status === 'completed') {
        const output = startPayload?.output || null;
        if (output?.error) {
            throw new Error(String(output.error));
        }
        return output;
    }

    if (status === 'failed' || status === 'cancelled') {
        throw new Error(String(startPayload?.error || `Generation job ${status}.`));
    }

    const jobId = String(startPayload?.jobId || '').trim();
    if (!jobId) {
        throw new Error('Generation job did not return a jobId.');
    }

    return pollGenerationJob(accessToken, jobId, 'generate-app-job');
}

async function invokeGenerateApp(accessToken: string, userId: string, body: GenerateAppInvokeBody): Promise<GenerateAppResponse | null> {
    if (!shouldUseGenerationJobsForUser(userId)) {
        return invokeGenerateAppDirect(accessToken, body);
    }

    try {
        return await invokeGenerateAppViaJobs(accessToken, body);
    } catch (error: unknown) {
        if (!isGenerationJobsUnavailableError(error)) {
            throw error;
        }
        console.warn('generate-app-job is unavailable; falling back to direct generate-app invocation.');
        return invokeGenerateAppDirect(accessToken, body);
    }
}

function shouldRefreshSession(sessionExpiresAt?: number | null) {
    if (typeof sessionExpiresAt !== 'number') return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return sessionExpiresAt < nowSec + 30;
}

function isAuthRequiredError(err: unknown) {
    const status = getErrorStatus(err);
    if (status === 401) return true;
    const errorLike = err as { code?: unknown; message?: unknown };
    if (String(errorLike?.code || '').toUpperCase() === 'AUTH_REQUIRED') return true;
    const message = String(errorLike?.message || getErrorMessage(err)).toLowerCase();
    return (
        message.includes('auth_required')
        || message.includes('you must be signed in')
        || message.includes('signin required')
        || message.includes('sign in required')
        || message.includes('unauthorized')
    );
}

async function getFreshAuthContext(forceRefresh = false) {
    const authSnapshot = await getClientAuthSession();
    let session = authSnapshot.session;
    let accessToken = authSnapshot.accessToken;
    let userId = authSnapshot.userId;

    if (forceRefresh || !session || !accessToken || !userId) {
        const { data: { session: directSession } } = await supabase.auth.getSession();
        if (directSession) {
            session = directSession;
            accessToken = directSession.access_token ?? null;
            userId = directSession.user?.id ?? null;
        }
    }

    if (session && (forceRefresh || shouldRefreshSession(session.expires_at))) {
        const refreshed = await supabase.auth.refreshSession().catch(() => null);
        const refreshedSession = refreshed?.data?.session ?? session;
        session = refreshedSession;
        accessToken = refreshedSession?.access_token ?? accessToken ?? null;
        userId = refreshedSession?.user?.id ?? userId ?? null;
    }

    if (!accessToken || !userId) {
        throw new Error('You must be signed in to generate apps');
    }

    return { accessToken, userId };
}

export const generateAppCodeStream = async (
    prompt: string,
    currentFiles: File[],
    onStepChange: (steps: GenerationStep[]) => void,
    onBuildPlanChange?: (buildPlan: string) => void,
    selectedModel?: AIModel,
    attachments?: ChatAttachment[],
    requestOptions?: { bypassCache?: boolean }
): Promise<GeneratedProject> => {

    if (!isSupabaseConfigured) {
        throw new Error("Supabase is not configured.");
    }

    let authContext = await getFreshAuthContext();
    const userId = authContext.userId;

    // Default to Gemini 3 Flash if no model selected
    const provider = selectedModel?.provider || 'gemini';
    let modelId = selectedModel?.id || 'gemini-3-flash-preview';

    // Create generation session for real-time updates
    const { data: sessionData, error: sessionError } = await supabase
        .from('generation_sessions')
        .insert({
            user_id: userId,
            status: 'pending',
            steps: []
        })
        .select()
        .single();

    if (sessionError) {
        console.error('Failed to create generation session:', sessionError);
        // Fallback to non-realtime mode
        return generateWithoutRealtime(
            prompt,
            currentFiles,
            onStepChange,
            provider,
            modelId,
            attachments,
            requestOptions
        );
    }

    const generationSessionId = sessionData.id;
    let channel: RealtimeChannel | null = null;
    let sawMeaningfulServerProgress = false;

    // Show initial step
    const initialSteps: GenerationStep[] = [{
        id: 'init',
        label: 'Analyzing requirements',
        status: 'in-progress'
    }];
    onStepChange(initialSteps);

    try {
        // Subscribe to real-time updates
        channel = supabase
            .channel(`generation_${generationSessionId}`)
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'generation_sessions',
                    filter: `id=eq.${generationSessionId}`
                },
                (payload) => {
                    const newData = payload.new as Partial<{
                        steps: GenerationStep[];
                        build_plan: string;
                        buildPlan: string;
                    }>;
                    if (newData.steps && Array.isArray(newData.steps)) {
                        if (newData.steps.some((step) => step.id !== 'init')) {
                            sawMeaningfulServerProgress = true;
                        }
                        onStepChange(newData.steps);
                    }
                    // Stream build plan as soon as it's available
                    const streamedBuildPlan = String(newData.build_plan || newData.buildPlan || '').trim();
                    if (streamedBuildPlan && onBuildPlanChange) {
                        onBuildPlanChange(streamedBuildPlan);
                    }
                }
            )
            .subscribe();

        let lastError: unknown = null;
        for (let attempt = 1; attempt <= DEFAULT_MAX_ATTEMPTS; attempt += 1) {
            try {
                const typedData = await invokeGenerateApp(authContext.accessToken, authContext.userId, {
                    prompt,
                    sessionId: generationSessionId,
                    provider,
                    modelId,
                    bypassCache: Boolean(requestOptions?.bypassCache),
                    currentFiles: buildBoundedCurrentFiles(currentFiles),
                    attachments: attachments?.length ? attachments : undefined,
                });
                return normalizeGeneratedResponse(typedData);
            } catch (err: unknown) {
                lastError = err;
                const shouldReauth = attempt < DEFAULT_MAX_ATTEMPTS && isAuthRequiredError(err);
                if (shouldReauth) {
                    authContext = await getFreshAuthContext(true);
                    onStepChange([{
                        id: 'auth-refresh',
                        label: `Refreshing session. Retrying (${attempt + 1}/${DEFAULT_MAX_ATTEMPTS})...`,
                        status: 'in-progress',
                    }]);
                    continue;
                }
                const shouldFallbackModel = attempt < DEFAULT_MAX_ATTEMPTS
                    && shouldFallbackFromGeminiPro(err, provider, modelId);
                if (shouldFallbackModel) {
                    modelId = 'gemini-3-flash-preview';
                    onStepChange([{
                        id: 'model-fallback',
                        label: `Gemini 3.1 Pro is temporarily unavailable. Retrying with Gemini 3 Flash (${attempt + 1}/${DEFAULT_MAX_ATTEMPTS})...`,
                        status: 'in-progress',
                    }]);
                    continue;
                }
                // If generation already progressed server-side, avoid automatic retries that can
                // duplicate expensive calls when the final response fails at the transport edge.
                if (sawMeaningfulServerProgress) {
                    throw err instanceof Error ? err : new Error(getErrorMessage(err));
                }
                const canRetry = attempt < DEFAULT_MAX_ATTEMPTS && isRetryableGenerationError(err);
                if (!canRetry) {
                    captureGenerationBlockedEvent(err);
                    throw err instanceof Error ? err : new Error(getErrorMessage(err));
                }

                const delayMs = getRetryDelayMs(attempt);
                onStepChange([{
                    id: 'retry',
                    label: `Model/API busy. Retrying (${attempt + 1}/${DEFAULT_MAX_ATTEMPTS}) in ${Math.round(delayMs / 1000)}s...`,
                    status: 'in-progress',
                }]);
                await sleep(delayMs);
            }
        }

        captureGenerationBlockedEvent(lastError);
        throw lastError instanceof Error ? lastError : new Error(getErrorMessage(lastError));

    } catch (error: unknown) {
        throw error;
    } finally {
        // Cleanup
        if (channel) {
            supabase.removeChannel(channel);
        }

        // Delete session after completion
        await supabase
            .from('generation_sessions')
            .delete()
            .eq('id', generationSessionId);
    }
};

/**
 * Fallback for when real-time session creation fails
 */
async function generateWithoutRealtime(
    prompt: string,
    currentFiles: File[],
    onStepChange: (steps: GenerationStep[]) => void,
    provider: string = 'gemini',
    modelId: string = 'gemini-3-flash-preview',
    attachments?: ChatAttachment[],
    requestOptions?: { bypassCache?: boolean }
): Promise<GeneratedProject> {
    let authContext = await getFreshAuthContext();
    let workingModelId = modelId;
    const existingFileNames = new Set(currentFiles.map(f => f.name));

    const steps: GenerationStep[] = [{
        id: 'init',
        label: 'Analyzing requirements',
        status: 'in-progress'
    }];
    onStepChange(steps);

    let data: GenerateAppResponse | null = null;
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= DEFAULT_MAX_ATTEMPTS; attempt += 1) {
        try {
            data = await invokeGenerateApp(authContext.accessToken, authContext.userId, {
                prompt,
                provider,
                modelId: workingModelId,
                bypassCache: Boolean(requestOptions?.bypassCache),
                currentFiles: buildBoundedCurrentFiles(currentFiles),
                attachments: attachments?.length ? attachments : undefined,
            });
            break;
        } catch (err: unknown) {
            lastError = err;
            const shouldReauth = attempt < DEFAULT_MAX_ATTEMPTS && isAuthRequiredError(err);
            if (shouldReauth) {
                authContext = await getFreshAuthContext(true);
                steps[0].label = `Refreshing session. Retrying (${attempt + 1}/${DEFAULT_MAX_ATTEMPTS})...`;
                onStepChange([...steps]);
                continue;
            }
            const shouldFallbackModel = attempt < DEFAULT_MAX_ATTEMPTS
                && shouldFallbackFromGeminiPro(err, provider, workingModelId);
            if (shouldFallbackModel) {
                workingModelId = 'gemini-3-flash-preview';
                steps[0].label = `Gemini 3.1 Pro is temporarily unavailable. Retrying with Gemini 3 Flash (${attempt + 1}/${DEFAULT_MAX_ATTEMPTS})...`;
                onStepChange([...steps]);
                continue;
            }
            const canRetry = attempt < DEFAULT_MAX_ATTEMPTS && isRetryableGenerationError(err);
            if (!canRetry) {
                captureGenerationBlockedEvent(err);
                throw err instanceof Error ? err : new Error(getErrorMessage(err));
            }
            const delayMs = getRetryDelayMs(attempt);
            steps[0].label = `Model/API busy. Retrying (${attempt + 1}/${DEFAULT_MAX_ATTEMPTS}) in ${Math.round(delayMs / 1000)}s...`;
            onStepChange([...steps]);
            await sleep(delayMs);
        }
    }

    if (!data) {
        captureGenerationBlockedEvent(lastError);
        throw lastError instanceof Error ? lastError : new Error(getErrorMessage(lastError));
    }

    steps[0].status = 'completed';
    onStepChange([...steps]);
    const normalized = normalizeGeneratedResponse(data);
    const safeFiles = normalized.files;

    // Show files after completion
    for (const file of safeFiles) {
        const action = existingFileNames.has(file.name) ? 'Updating' : 'Creating';
        steps.push({
            id: file.name,
            label: `${action} ${file.name}`,
            status: 'completed',
            fileType: getFileType(file.name),
            lineCount: (file.content.match(/\n/g) || []).length + 1
        });
        onStepChange([...steps]);
    }

    return {
        ...normalized,
    };
}
