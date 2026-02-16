import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getClientAuthSession } from '../lib/clientAuthSession';
import { File, GenerationStep, GeneratedProject, AIModel, type ChatAttachment } from '../types';
import { RealtimeChannel } from '@supabase/supabase-js';

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 1200;
const DEFAULT_MAX_DELAY_MS = 12000;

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
    const message = getErrorMessage(err).toLowerCase();
    // Plan quota exhaustion should surface immediately without retry loops.
    if (
        message.includes('generation_quota_exceeded') ||
        message.includes('daily_limit_reached') ||
        message.includes('monthly_limit_reached')
    ) {
        return false;
    }
    const status = getErrorStatus(err);
    if (status === 429 || status === 503 || status === 504 || status === 502) return true;
    if (message.includes('429') || message.includes('rate limit') || message.includes('quota')) return true;
    if (message.includes('503') || message.includes('unavailable') || message.includes('overloaded')) return true;
    if (message.includes('timeout') || message.includes('timed out')) return true;
    return false;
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

async function getFreshAccessToken() {
    const { accessToken } = await getClientAuthSession();
    if (!accessToken) {
        throw new Error('You must be signed in to generate apps');
    }
    return accessToken;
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

    const accessToken = await getFreshAccessToken();
    const { data: { user }, error: userError } = await supabase.auth.getUser(accessToken);

    if (userError || !user) {
        throw new Error(userError?.message || 'You must be signed in to generate apps');
    }

    const userId = user.id;

    // Default to Gemini 3 Flash if no model selected
    const provider = selectedModel?.provider || 'gemini';
    const modelId = selectedModel?.id || 'gemini-3-flash-preview';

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
                        onStepChange(newData.steps);
                    }
                    // Stream build plan as soon as it's available
                    if (newData.build_plan && onBuildPlanChange) {
                        onBuildPlanChange(newData.build_plan);
                    }
                }
            )
            .subscribe();

        let lastError: unknown = null;
        for (let attempt = 1; attempt <= DEFAULT_MAX_ATTEMPTS; attempt += 1) {
            try {
                // Call the Edge Function with session ID, provider, and model
                const { data, error, response } = await supabase.functions.invoke('generate-app', {
                    headers: { Authorization: `Bearer ${accessToken}` },
                    body: {
                        prompt,
                        sessionId: generationSessionId,
                        provider,
                        modelId,
                        bypassCache: Boolean(requestOptions?.bypassCache),
                        currentFiles: currentFiles.map(f => ({
                            name: f.name,
                            content: f.content,
                            type: f.type,
                        })),
                        attachments: attachments?.length ? attachments : undefined,
                    },
                });

                if (error) {
                    await throwEdgeFunctionError(error, response);
                }

                const typedData = data as GenerateAppResponse | null;
                // Check for API key errors from the response
                if (typedData?.error) {
                    throw new Error(String(typedData.error));
                }

                // Parse files
                const files: File[] = (typedData?.files || []).map((f) => ({
                    name: f.name,
                    content: f.content,
                    type: f.type as File['type'],
                }));

                const previewCode = typedData?.previewCode || '';

                return {
                    files,
                    previewCode,
                    buildPlan: typedData?.buildPlan || typedData?.build_plan || '',
                    buildSummary: typedData?.buildSummary || typedData?.build_summary || '',
                    tokenCount: typedData?.tokenCount || typedData?.token_count || 0,
                    cacheHit: Boolean(typedData?.cacheHit),
                    deduped: Boolean(typedData?.deduped),
                };
            } catch (err: unknown) {
                lastError = err;
                const canRetry = attempt < DEFAULT_MAX_ATTEMPTS && isRetryableGenerationError(err);
                if (!canRetry) {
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
    const accessToken = await getFreshAccessToken();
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
            const result = await supabase.functions.invoke('generate-app', {
                headers: { Authorization: `Bearer ${accessToken}` },
                body: {
                    prompt,
                    provider,
                    modelId,
                    bypassCache: Boolean(requestOptions?.bypassCache),
                    currentFiles: currentFiles.map(f => ({
                        name: f.name,
                        content: f.content,
                        type: f.type,
                    })),
                    attachments: attachments?.length ? attachments : undefined,
                },
            });

            if (result.error) {
                await throwEdgeFunctionError(result.error, result.response);
            }

            const typed = result.data as GenerateAppResponse | null;
            if (typed?.error) {
                throw new Error(String(typed.error));
            }

            data = typed;
            break;
        } catch (err: unknown) {
            lastError = err;
            const canRetry = attempt < DEFAULT_MAX_ATTEMPTS && isRetryableGenerationError(err);
            if (!canRetry) {
                throw err instanceof Error ? err : new Error(getErrorMessage(err));
            }
            const delayMs = getRetryDelayMs(attempt);
            steps[0].label = `Model/API busy. Retrying (${attempt + 1}/${DEFAULT_MAX_ATTEMPTS}) in ${Math.round(delayMs / 1000)}s...`;
            onStepChange([...steps]);
            await sleep(delayMs);
        }
    }

    if (!data) {
        throw lastError instanceof Error ? lastError : new Error(getErrorMessage(lastError));
    }

    steps[0].status = 'completed';
    onStepChange([...steps]);

    const files: File[] = (data.files || []).map((f) => ({
        name: f.name,
        content: f.content,
        type: f.type as File['type'],
    }));

    // Show files after completion
    for (const file of files) {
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

    const previewCode = data.previewCode || '';

    return {
        files,
        previewCode,
        buildPlan: data.buildPlan || data.build_plan || '',
        buildSummary: data.buildSummary || data.build_summary || '',
        tokenCount: data.tokenCount || data.token_count || 0,
        cacheHit: Boolean(data.cacheHit),
        deduped: Boolean(data.deduped),
    };
}
