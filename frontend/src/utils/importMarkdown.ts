import type { NoteDraft } from '../api/notes';

const maxFileBytes = 8 * 1024 * 1024;
const maxTitleLength = 200;
const maxContentLength = 2_610_000;

export async function readMarkdown(file: File): Promise<NoteDraft> {
  if (!/\.md$/i.test(file.name)) throw new Error('Выберите файл Markdown с расширением .md.');
  if (file.size > maxFileBytes) throw new Error('Размер файла Markdown должен быть не больше 8 МБ.');

  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('Выберите Markdown-файл в кодировке UTF-8.');
  }
  if (text.includes('\0')) throw new Error('Файл не содержит корректного текста Markdown.');

  const normalized = text.replace(/\r\n?/g, '\n');
  const heading = /^(?:[ \t]*\n)* {0,3}#[ \t]+([^\n]+)(?:\n|$)/.exec(normalized);
  const title = heading?.[1].trim() || file.name.slice(0, -3).trim();
  const content = heading ? normalized.slice(heading[0].length).replace(/^[ \t]*\n/, '') : normalized;
  if (title.length > maxTitleLength) throw new Error('Заголовок заметки должен быть не длиннее 200 символов.');
  if (content.length > maxContentLength) throw new Error('Текст заметки превышает допустимую длину.');

  return { title, content };
}
