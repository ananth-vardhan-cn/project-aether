import type { Project } from '../types';

export function compareProjectsPinnedFirst(a: Project, b: Project) {
    // Pinned projects come first
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;

    // Both pinned: sort by pinnedAt (most recently pinned first)
    if (a.isPinned && b.isPinned) {
        return (b.pinnedAt || 0) - (a.pinnedAt || 0);
    }

    // Both unpinned: sort by lastModified
    return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime();
}

