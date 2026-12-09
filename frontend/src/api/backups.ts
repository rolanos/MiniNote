import { fetchApi } from './http';

export const maxBackupBytes = 64 * 1024 * 1024;

export interface BackupPreview {
  version: number;
  notebooks: number;
  tags: number;
  activeNotes: number;
  trashedNotes: number;
  archivedNotes: number;
  templates?: number | null;
}

export async function getBackup() {
  const response = await fetchApi('/api/backups', {}, 120_000);
  const name = response.headers.get('Content-Disposition')?.match(/MiniNote-[0-9-]+\.json/)?.[0];
  return { blob: await response.blob(), name: name ?? 'MiniNote.json' };
}

function postBackup(action: 'preview' | 'import', file: File) {
  return fetchApi(`/api/backups/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: file,
  }, 120_000);
}

export async function previewBackup(file: File): Promise<BackupPreview> {
  return (await postBackup('preview', file)).json() as Promise<BackupPreview>;
}

export async function importBackup(file: File): Promise<void> {
  await postBackup('import', file);
}
