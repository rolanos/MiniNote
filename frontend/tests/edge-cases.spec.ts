import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Note, NoteListItem, Notebook } from '../src/api/notes';

async function notebook(request: APIRequestContext): Promise<Notebook> {
  const response = await request.post('/api/notebooks', { data: { name: `Границы ${randomUUID()}` } });
  expect(response.status()).toBe(201);
  return response.json();
}

async function note(request: APIRequestContext, notebookId: string, title: string, content = ''): Promise<Note> {
  const response = await request.post('/api/notes', { data: { notebookId, title, content } });
  expect(response.status()).toBe(201);
  return response.json();
}

test('Поиск трактует проценты, подчёркивания и обратную косую черту буквально', async ({ request }) => {
  const book = await notebook(request);
  const match = await note(request, book.id, 'Отчёт 90%_готов\\май');
  await note(request, book.id, 'Отчёт 90XаГОТОВмай');
  await note(request, book.id, 'Другой отчёт', '90% готов\\май');
  const response = await request.get('/api/notes', { params: { notebookId: book.id, query: '90%_ГОТОВ\\МАЙ' } });
  expect(response.ok()).toBeTruthy();
  const notes: NoteListItem[] = await response.json();
  expect(notes.map(item => item.id)).toEqual([match.id]);
});

test('Суффикс дубля заголовка не разрезает эмодзи у границы длины', async ({ request }) => {
  const book = await notebook(request);
  const prefix = 'я'.repeat(195);
  const title = `${prefix}🗒abc`;
  const [original, duplicate] = [await note(request, book.id, title), await note(request, book.id, title)];
  expect(original.title).toBe(title);
  expect(duplicate.title).toBe(`${prefix} (2)`);
  expect(duplicate.title.length).toBeLessThanOrEqual(200);
});

test('Перестановка с неверным соседом сохраняет порядок и версии заметок', async ({ request }) => {
  const book = await notebook(request);
  const first = await note(request, book.id, 'Первая');
  const second = await note(request, book.id, 'Вторая');
  const trashed = await note(request, book.id, 'Корзина');
  const trash = await request.post(`/api/notes/${trashed.id}/trash`, { data: { version: trashed.version } });
  expect(trash.ok()).toBeTruthy();
  const position = `/api/notes/${first.id}/position`;
  expect((await request.patch(position, { data: { targetId: second.id, before: true } })).status()).toBe(204);
  const list = async () => (await request.get('/api/notes', { params: { notebookId: book.id } })).json();
  const ordered: NoteListItem[] = await list();
  expect(ordered.map(item => item.id)).toEqual([first.id, second.id]);

  for (const [targetId, status] of [[first.id, 400], [trashed.id, 404], [randomUUID(), 404]] as const) {
    expect((await request.patch(position, { data: { targetId, before: true } })).status()).toBe(status);
  }
  expect(await list()).toEqual(ordered);
  expect((await (await request.get(`/api/notes/${first.id}`)).json()).version).toBe(first.version);
  expect((await (await request.get(`/api/notes/${second.id}`)).json()).version).toBe(second.version);
});

test('Предпросмотр отклоняет неверную версию, коллизию заголовков и повтор связи', async ({ request }) => {
  const book = await notebook(request);
  const entry = await note(request, book.id, 'Заголовок');
  const tagged = await request.patch(`/api/notes/${entry.id}/organization`, {
    data: { version: entry.version, tagName: `Границы ${randomUUID()}` },
  });
  expect(tagged.ok()).toBeTruthy();
  const initial = await request.get('/api/backups');
  expect(initial.ok()).toBeTruthy();
  const backup = await initial.json();
  const original = backup.notes.find((item: { id: string }) => item.id === entry.id);
  const withNote = (patch: object) => ({ ...backup, notes: [...backup.notes, { ...original, id: randomUUID(), ...patch }] });
  const invalid = [
    { ...backup, version: 2 },
    { ...backup, notebooks: backup.notebooks.filter((item: Notebook) => item.id === book.id) },
    withNote({ title: original.title.toUpperCase() }),
    withNote({ title: 'Связь повторяется', tagIds: [...original.tagIds, ...original.tagIds] }),
    withNote({ title: 'Неверная контрольная сумма', creationFingerprint: 'invalid' }),
  ];
  for (const data of invalid) {
    expect((await request.post('/api/backups/preview', { data })).status()).toBe(400);
  }
  expect(await (await request.get('/api/backups')).json()).toEqual(backup);
});

test('Импорт Markdown принимает BOM и CRLF, отклоняет неверную кодировку', async ({ page, request }) => {
  const book = await notebook(request);
  await page.goto('/');
  await page.getByRole('button', { name: book.name, exact: true }).click();
  const input = page.getByLabel('Файл заметки Markdown');
  await input.setInputFiles({ name: 'битый.md', mimeType: 'text/markdown', buffer: Buffer.from([0xc3, 0x28]) });
  await expect(page.getByRole('alert')).toContainText('UTF-8');
  const list = async () => (await request.get('/api/notes', { params: { notebookId: book.id } })).json();
  expect(await list()).toEqual([]);

  await input.setInputFiles({
    name: 'иконки.MD', mimeType: 'text/markdown', buffer: Buffer.from('\ufeff# Заметка 🗒\r\n\r\n- [x] Готово\r\n'),
  });
  await expect(page.getByRole('checkbox', { name: 'Готово' })).toBeChecked();
  await expect(page.getByText('Сохранено', { exact: true })).toBeVisible();
  const notes: NoteListItem[] = await list();
  expect(notes).toHaveLength(1);
  expect(notes[0].title).toBe('Заметка 🗒');
  expect((await (await request.get(`/api/notes/${notes[0].id}`)).json()).content).toBe('- [x] Готово\n');
});

test('Строки внутри блоков Markdown остаются текстом, чекбоксы снаружи сохраняются', async ({ page, request }) => {
  const book = await notebook(request);
  const examples = [
    '````md',
    '- [ ] Пример внутри кода',
    '```',
    '- [x] Пример после короткой границы',
    '````',
    '  ~~~text',
    '- [ ] Пример с тильдами',
    '  ~~~~',
  ].join('\n');
  const trailing = '```md\n- [ ] Пример в незакрытом блоке';
  const content = `${examples}\n- [ ] Настоящая задача\n${trailing}`;
  await page.goto('/');
  await page.getByRole('button', { name: book.name, exact: true }).click();
  await page.getByLabel('Файл заметки Markdown').setInputFiles({
    name: 'Примеры.md', mimeType: 'text/markdown', buffer: Buffer.from(`# Примеры\n\n${content}`),
  });
  await expect(page.getByText('Сохранено', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Текст заметки', exact: true })).toHaveValue(examples);
  const code = page.getByRole('textbox', { name: 'Продолжение заметки', exact: true });
  await expect(code).toHaveValue(trailing);
  await expect(page.getByRole('checkbox')).toHaveCount(1);

  const notes: NoteListItem[] = await (await request.get('/api/notes', { params: { notebookId: book.id } })).json();
  expect(notes).toHaveLength(1);
  const path = `/api/notes/${notes[0].id}`;
  const saved = page.waitForResponse(response => new URL(response.url()).pathname === path
    && response.request().method() === 'PUT' && response.ok());
  await page.getByRole('checkbox', { name: 'Настоящая задача', exact: true }).check();
  await saved;
  expect((await (await request.get(path)).json()).content).toBe(content.replace('- [ ] Настоящая задача', '- [x] Настоящая задача'));

  await code.click();
  await code.press('End');
  await page.getByRole('button', { name: 'Вставить чекбокс' }).click();
  await expect(page.getByRole('textbox', { name: 'Текст пункта' })).toBeFocused();
  await expect(code).toHaveValue(trailing);
});

test('Блокноты доступны при сбое загрузки тегов, повторный запрос возвращает фильтр', async ({ page, request }) => {
  const book = await notebook(request);
  const entry = await note(request, book.id, `Заметка ${randomUUID()}`);
  const tag = { id: randomUUID(), name: 'Восстановленный тег' };
  let tagsAvailable = false;
  await page.route('**/api/tags', route => tagsAvailable
    ? route.fulfill({ json: [tag] })
    : route.fulfill({ status: 503, json: { title: 'Теги недоступны' } }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить теги');
  await page.getByRole('button', { name: book.name, exact: true }).click();
  const card = page.getByRole('button', { name: `Открыть заметку: ${entry.title}`, exact: true });
  await expect(card).toBeVisible();

  tagsAvailable = true;
  await page.getByRole('button', { name: 'Повторить загрузку блокнотов и тегов', exact: true }).click();
  const filter = page.getByRole('combobox', { name: 'Фильтр по тегу' });
  await expect(filter.getByRole('option', { name: tag.name, exact: true })).toHaveCount(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(card).toBeVisible();
});
