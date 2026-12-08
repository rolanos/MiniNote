import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Note, Notebook } from '../src/api/notes';

async function notebook(request: APIRequestContext): Promise<Notebook> {
  const response = await request.post('/api/notebooks', { data: { name: `Спринт 4 ${randomUUID()}` } });
  expect(response.status()).toBe(201);
  return response.json();
}

async function seed(request: APIRequestContext, book: Notebook, title: string, content = ''): Promise<Note> {
  const response = await request.post('/api/notes', { data: { notebookId: book.id, title, content } });
  expect(response.status()).toBe(201);
  return response.json();
}

const card = (page: Page, title: string) => page.getByRole('button', { name: `Открыть заметку: ${title}`, exact: true });
const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'Разделы заметок' })
  .getByRole('button', { name, exact: true });

async function action(page: Page, title: string, name: string) {
  await page.getByRole('button', { name: `Действия заметки: ${title}`, exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

test('US-16: закрепление в общем списке и блокноте, перезагрузка и открепление', async ({ page, request }) => {
  const book = await notebook(request);
  const pinned = await seed(request, book, `Ранняя ${randomUUID()}`);
  const newer = await seed(request, book, `Поздняя ${randomUUID()}`);
  await page.goto('/');
  await view(page, book.name).click();
  const titles = page.locator('.note-card h3');
  await expect(titles).toHaveText([newer.title, pinned.title]);
  await card(page, pinned.title).click();
  await page.getByLabel('Текст заметки', { exact: true }).fill('Черновик перед закреплением');
  await action(page, pinned.title, 'Закрепить');
  await expect(titles).toHaveText([pinned.title, newer.title]);
  await expect(card(page, pinned.title)).toContainText('Закреплено');
  expect(await (await request.get(`/api/notes/${pinned.id}`)).json())
    .toMatchObject({ isPinned: true, content: 'Черновик перед закреплением' });
  await page.reload();
  await expect(page.locator('.note-card h3').first()).toHaveText(pinned.title);
  await view(page, book.name).click();
  await expect(titles).toHaveText([pinned.title, newer.title]);
  await action(page, pinned.title, 'Открепить');
  await expect(titles).toHaveText([newer.title, pinned.title]);
  await expect(card(page, pinned.title)).not.toContainText('Закреплено');
  expect((await (await request.get(`/api/notes/${pinned.id}`)).json()).isPinned).toBe(false);
});

test('US-16: устаревшая версия не закрепляет заметку', async ({ request }) => {
  const book = await notebook(request);
  const note = await seed(request, book, 'Версии');
  const url = `/api/notes/${note.id}/organization`;
  const first = await request.patch(url, { data: { version: note.version, isPinned: true } });
  expect(first.status()).toBe(200);
  expect((await request.patch(url, { data: { version: note.version, isPinned: false } })).status()).toBe(409);
  expect((await (await request.get(`/api/notes/${note.id}`)).json()).isPinned).toBe(true);
});

test('US-17: режимы сортировки учитывают закрепление и сохраняют ручной порядок', async ({ page, request }) => {
  const book = await notebook(request);
  let a = await seed(request, book, 'Альфа');
  const c = await seed(request, book, 'Гамма');
  const d = await seed(request, book, 'Дельта');
  let b = await seed(request, book, 'Бета');
  const pin = async (note: Note): Promise<Note> => {
    const response = await request.patch(`/api/notes/${note.id}/organization`, { data: { version: note.version, isPinned: true } });
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  a = await pin(a);
  b = await pin(b);
  expect((await request.patch(`/api/notes/${a.id}/position`, { data: { targetId: b.id, before: true } })).status()).toBe(204);
  expect((await request.patch(`/api/notes/${a.id}/position`, { data: { targetId: c.id, before: true } })).status()).toBe(400);
  expect((await request.get('/api/notes', { params: { sort: 'unknown' } })).status()).toBe(400);

  await page.goto('/');
  await view(page, book.name).click();
  const titles = page.locator('.note-card h3');
  const sort = page.getByLabel('Сортировка заметок');
  await expect(titles).toHaveText([a.title, b.title, d.title, c.title]);
  await sort.selectOption('title');
  await expect(titles).toHaveText([a.title, b.title, c.title, d.title]);
  await sort.selectOption('created');
  await expect(titles).toHaveText([b.title, a.title, d.title, c.title]);
  const edit = async (note: Note) => {
    const response = await request.put(`/api/notes/${note.id}`, {
      data: { version: note.version, title: note.title, content: 'Изменено' },
    });
    expect(response.status()).toBe(200);
    const updated: Note = await response.json();
    expect(updated.createdAt).toBe(note.createdAt);
    expect(Date.parse(updated.updatedAt)).toBeGreaterThan(Date.parse(note.updatedAt));
    return updated;
  };
  await edit(c);
  await edit(a);
  await sort.selectOption('modified');
  await expect(titles).toHaveText([a.title, b.title, c.title, d.title]);
  await page.reload();
  await expect(sort).toHaveValue('modified');
  await view(page, book.name).click();
  await expect(titles).toHaveText([a.title, b.title, c.title, d.title]);
  await sort.selectOption('manual');
  await expect(titles).toHaveText([a.title, b.title, d.title, c.title]);
});

test('US-18: архив исключён из рабочего списка и возвращает заметку с тегами и отметками', async ({ page, request }) => {
  const book = await notebook(request);
  let note = await seed(request, book, `Архив ${randomUUID()}`, 'Исходный текст\n- [x] Готово\n- [ ] Позже');
  const other = await seed(request, book, 'Оставить в блокноте');
  const tagged = await request.patch(`/api/notes/${note.id}/organization`, {
    data: { version: note.version, tagName: `Тег ${randomUUID()}`, isPinned: true },
  });
  expect(tagged.ok()).toBeTruthy();
  note = await tagged.json();
  await page.goto('/');
  await view(page, book.name).click();
  await page.getByLabel('Фильтр по тегу').selectOption(note.tags[0].id);
  await card(page, note.title).click();
  await page.getByLabel('Текст заметки', { exact: true }).fill('Сохранить перед архивом');
  await action(page, note.title, 'В архив');
  await expect(card(page, note.title)).toHaveCount(0);
  await expect(card(page, other.title)).toBeVisible();
  const archived: Note = await (await request.get(`/api/notes/${note.id}`)).json();
  expect(archived).toMatchObject({ archivedAt: expect.any(String), notebookId: book.id, tags: note.tags, isPinned: true });
  expect(archived.content).toBe('Сохранить перед архивом\n- [x] Готово\n- [ ] Позже');
  const filters: Record<string, string>[] = [{ notebookId: book.id }, { query: note.title }, { tagId: note.tags[0].id }];
  for (const params of filters) {
    const active: Note[] = await (await request.get('/api/notes', { params })).json();
    expect(active.some(item => item.id === note.id)).toBe(false);
  }
  expect((await (await request.get('/api/tags')).json()).some((tag: { id: string }) => tag.id === note.tags[0].id)).toBe(false);
  expect((await request.put(`/api/notes/${note.id}`, { data: { version: archived.version, content: 'Не менять' } })).status()).toBe(409);
  expect((await request.patch(`/api/notes/${note.id}/organization`, { data: { version: archived.version, isPinned: false } })).status()).toBe(409);
  expect((await request.post(`/api/notes/${note.id}/unarchive`, { data: { version: note.version } })).status()).toBe(409);
  const repeated = await request.post(`/api/notes/${note.id}/archive`, { data: { version: archived.version } });
  expect(await repeated.json()).toEqual(archived);
  expect((await request.get('/api/notes', { params: { trash: true, archive: true } })).status()).toBe(400);

  await page.reload();
  await view(page, 'Архив').click();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await card(page, note.title).click();
  await expect(page.getByLabel('Заголовок', { exact: true })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Готово' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Позже' })).not.toBeChecked();
  await page.getByRole('button', { name: 'Вернуть из архива', exact: true }).click();
  await expect(card(page, note.title)).toHaveCount(0);
  await view(page, book.name).click();
  await card(page, note.title).click();
  await expect(page.getByRole('button', { name: `Снять тег: ${note.tags[0].name}` })).toBeVisible();
  const restored = await (await request.get(`/api/notes/${note.id}`)).json();
  expect(restored).toEqual({ ...archived, archivedAt: null, version: archived.version + 1, updatedAt: expect.any(String) });
  expect(await (await request.get(`/api/notes/${other.id}`)).json()).toEqual(other);
});

test('US-16–US-18: резервная копия хранит закрепление, архив и даты; прежний формат читается', async ({ request }) => {
  test.skip(process.env.E2E_ALLOW_WORKSPACE_REPLACEMENT !== '1', 'Только отдельная тестовая база.');
  const book = await notebook(request);
  const note = await seed(request, book, `Копия архива ${randomUUID()}`, '- [x] Сохранено');
  const pinned: Note = await (await request.patch(`/api/notes/${note.id}/organization`, {
    data: { version: note.version, isPinned: true },
  })).json();
  expect((await request.post(`/api/notes/${note.id}/archive`, { data: { version: pinned.version } })).status()).toBe(200);
  const backup = await (await request.get('/api/backups')).json();
  const entry = backup.notes.find((item: Note) => item.id === note.id);
  expect(entry).toMatchObject({ isPinned: true, archivedAt: expect.any(String), updatedAt: expect.any(String) });
  const preview = await request.post('/api/backups/preview', { data: backup });
  expect(preview.ok()).toBeTruthy();
  expect((await preview.json()).archivedNotes).toBeGreaterThan(0);
  expect((await request.post('/api/backups/import', { data: backup })).status()).toBe(204);
  expect(await (await request.get('/api/backups')).json()).toEqual(backup);

  const legacy = structuredClone(backup);
  for (const item of legacy.notes) {
    delete item.isPinned;
    delete item.updatedAt;
    delete item.archivedAt;
  }
  try {
    expect((await request.post('/api/backups/import', { data: legacy })).status()).toBe(204);
    expect(await (await request.get(`/api/notes/${note.id}`)).json())
      .toMatchObject({ isPinned: false, archivedAt: null, updatedAt: note.createdAt });
  } finally {
    expect((await request.post('/api/backups/import', { data: backup })).status()).toBe(204);
  }
});
