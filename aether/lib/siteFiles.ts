import type { File } from '../types';
import { normalizeProjectFilePath } from '@/lib/page-path';

export function findPrimaryHtml(files: File[]): File | null {
    const normalized = files.map((file) => ({ ...file, name: normalizeProjectFilePath(file.name) }));
    const indexHtml = normalized.find((file) => file.name.toLowerCase() === 'index.html');
    if (indexHtml) return indexHtml;
    const firstHtml = normalized.find((file) => file.name.toLowerCase().endsWith('.html'));
    return firstHtml ?? null;
}

export function getPreviewHtml(files: File[], fallback: string = '') {
    return findPrimaryHtml(files)?.content?.trim() || fallback;
}

function upsertFile(files: File[], next: File[]): File[];
function upsertFile(files: File[], next: File): File[];
function upsertFile(files: File[], next: File | File[]): File[] {
    const nextFiles = Array.isArray(next) ? next : [next];
    const fileMap = new Map<string, File>();

    for (const file of files) {
        fileMap.set(normalizeProjectFilePath(file.name), { ...file, name: normalizeProjectFilePath(file.name) });
    }

    for (const file of nextFiles) {
        fileMap.set(normalizeProjectFilePath(file.name), { ...file, name: normalizeProjectFilePath(file.name) });
    }

    return Array.from(fileMap.values());
}

export function setFileContent(files: File[], fileName: string, content: string, type?: File['type']): File[] {
    const normalizedName = normalizeProjectFilePath(fileName);
    const updated = { name: normalizedName, content, type: type ?? 'html' } satisfies File;
    return upsertFile(files, updated);
}

export function removeFile(files: File[], fileName: string): File[] {
    const normalizedName = normalizeProjectFilePath(fileName);
    return files.filter((file) => normalizeProjectFilePath(file.name) !== normalizedName);
}
