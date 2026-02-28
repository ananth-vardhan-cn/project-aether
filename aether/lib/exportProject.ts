import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { File } from '../types';

/**
 * Export the current project as a static site zip (HTML/CSS/JS/etc).
 * This matches a "Badger-style" output that can be deployed anywhere.
 */
export async function exportProjectAsZip(
    projectName: string,
    files: File[]
): Promise<void> {
    const zip = new JSZip();

    // Clean project name for folder
    const folderName = projectName.replace(/[^a-zA-Z0-9-_]/g, '-').toLowerCase();

    const normalizePath = (filePath: string) => {
        if (filePath.startsWith('./')) return filePath.slice(2);
        if (filePath.startsWith('/')) return filePath.slice(1);
        return filePath;
    };

    for (const file of files) {
        const path = normalizePath(file.name) || 'index.html';
        zip.file(path, file.content ?? '');
    }

    // ========== Generate and Download ==========
    const blob = await zip.generateAsync({ type: 'blob' });
    saveAs(blob, `${folderName}.zip`);
}
