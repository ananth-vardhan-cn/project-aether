import React, { useMemo, useState } from 'react';
import { Icons } from './ui/Icons';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

interface ShareModalProps {
    isOpen: boolean;
    onClose: () => void;
    projectName: string;
    shareId: string | null | undefined;
    isPublic: boolean;
    onShare: () => Promise<string>;
    onUnshare: () => Promise<void>;
}

export const ShareModal: React.FC<ShareModalProps> = ({
    isOpen,
    onClose,
    projectName,
    shareId,
    isPublic,
    onShare,
    onUnshare,
}) => {
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const shareUrl = useMemo(() => {
        if (!shareId) return '';
        if (typeof window === 'undefined') return '';
        return `${window.location.origin}/share/${encodeURIComponent(shareId)}`;
    }, [shareId]);

    const handleToggleShare = async () => {
        setError(null);
        setLoading(true);
        try {
            if (isPublic) {
                await onUnshare();
            } else {
                await onShare();
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to update sharing status';
            setError(message);
        } finally {
            setLoading(false);
        }
    };

    const handleCopyLink = async () => {
        if (!shareUrl) return;
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setError('Failed to copy link');
        }
    };

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <div className="flex items-start gap-3">
                        <div className="bg-muted text-primary flex h-10 w-10 items-center justify-center rounded-lg border">
                            <Icons.Share size={18} />
                        </div>
                        <div className="min-w-0">
                            <DialogTitle>Share Project</DialogTitle>
                            <DialogDescription className="truncate">{projectName}</DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="space-y-5">
                    <div className="flex items-center justify-between gap-4 rounded-lg border bg-card p-4">
                        <div className="flex items-start gap-3">
                            <Icons.Globe size={18} className={isPublic ? 'text-primary' : 'text-muted-foreground'} />
                            <div>
                                <p className="text-sm font-medium">Public access</p>
                                <p className="text-muted-foreground text-xs">
                                    {isPublic ? 'Anyone with the link can view' : 'Only you can access'}
                                </p>
                            </div>
                        </div>
                        <Switch
                            checked={isPublic}
                            disabled={loading}
                            onCheckedChange={() => {
                                void handleToggleShare();
                            }}
                            aria-label="Public access"
                        />
                    </div>

                    {isPublic && shareId ? (
                        <div className="space-y-2">
                            <Label>Share link</Label>
                            <div className="flex gap-2">
                                <div className="relative flex-1">
                                    <Icons.Link size={16} className="text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                                    <Input readOnly value={shareUrl} className="pl-9 font-mono text-xs" />
                                </div>
                                <Button
                                    onClick={() => {
                                        void handleCopyLink();
                                    }}
                                    disabled={!shareUrl}
                                    className="shrink-0"
                                >
                                    {copied ? (
                                        <>
                                            <Icons.Check size={16} />
                                            Copied
                                        </>
                                    ) : (
                                        <>
                                            <Icons.Copy size={16} />
                                            Copy
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    ) : null}

                    {error ? (
                        <div className="text-destructive bg-destructive/10 rounded-lg border border-destructive/20 px-3 py-2 text-sm">
                            {error}
                        </div>
                    ) : null}
                </div>

                <DialogFooter>
                    <Button variant="secondary" onClick={onClose} disabled={loading}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

