import type { Note } from '../api/notes';

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadMarkdown(note: Note) {
  const title = note.title.replace(/\s+/g, ' ').trim();
  const base = Array.from(title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')).slice(0, 100).join('').replace(/[. ]+$/, '');
  const text = `# ${title}\n\n${note.content}`;
  downloadFile(new Blob([text.endsWith('\n') ? text : `${text}\n`], { type: 'text/markdown;charset=utf-8' }),
    `${base || 'Заметка'}.md`);
}
