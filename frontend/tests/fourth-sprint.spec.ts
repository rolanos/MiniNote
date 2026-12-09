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

test('US-19: дубликат сохраняет черновик, получает свободное имя и изменяется независимо', async ({ page, request }) => {
  const book = await notebook(request);
  const original = await seed(request, book, 'Оригинал', 'До копирования\n- [x] Выполнено\n- [ ] Сделать');
  await seed(request, book, 'Оригинал (2)');
  const tagged: Note = await (await request.patch(`/api/notes/${original.id}/organization`, {
    data: { version: original.version, tagName: `Тег копии ${randomUUID()}` },
  })).json();
  await page.goto('/');
  await view(page, book.name).click();
  await card(page, original.title).click();
  await page.getByLabel('Текст заметки', { exact: true }).fill('Сохранить перед копированием');
  await action(page, original.title, 'Дублировать');
  await expect(page.getByLabel('Заголовок', { exact: true })).toHaveValue('Оригинал (3)');
  await expect(page.getByRole('checkbox', { name: 'Выполнено' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Сделать', exact: true })).not.toBeChecked();
  await expect(page.getByRole('button', { name: `Снять тег: ${tagged.tags[0].name}` })).toBeVisible();
  const source: Note = await (await request.get(`/api/notes/${original.id}`)).json();
  expect(source.content).toBe('Сохранить перед копированием\n- [x] Выполнено\n- [ ] Сделать');
  await page.getByLabel('Текст заметки', { exact: true }).fill('Правка копии');
  await page.getByRole('checkbox', { name: 'Выполнено' }).uncheck();
  await page.getByRole('button', { name: `Снять тег: ${tagged.tags[0].name}` }).click();
  await expect(page.getByRole('button', { name: `Снять тег: ${tagged.tags[0].name}` })).toHaveCount(0);
  expect(await (await request.get(`/api/notes/${original.id}`)).json()).toEqual(source);
  await page.reload();
  await view(page, book.name).click();
  await card(page, 'Оригинал (3)').click();
  await expect(page.getByLabel('Текст заметки', { exact: true })).toHaveValue('Правка копии');
  await expect(page.getByRole('checkbox', { name: 'Выполнено' })).not.toBeChecked();
  await card(page, original.title).click();
  await expect(page.getByRole('checkbox', { name: 'Выполнено' })).toBeChecked();
});

test('US-19: потеря ответа дублирования позволяет повтор без второй копии', async ({ page, request }) => {
  const book = await notebook(request);
  const note = await seed(request, book, 'Повтор копии', '- [x] Сохранено');
  const copies: string[] = [];
  await page.route('**/duplicate', async route => {
    const response = await route.fetch();
    expect(response.ok()).toBeTruthy();
    copies.push((await response.json()).id);
    if (copies.length === 1) await route.abort('failed');
    else await route.fulfill({ response });
  });
  await page.goto('/');
  await view(page, book.name).click();
  await card(page, note.title).click();
  await action(page, note.title, 'Дублировать');
  await expect(page.getByRole('alert')).toBeVisible();
  await action(page, note.title, 'Дублировать');
  await expect(page.getByLabel('Заголовок', { exact: true })).toHaveValue('Повтор копии (2)');
  expect(copies).toEqual([copies[0], copies[0]]);
  expect(await (await request.get('/api/notes', { params: { notebookId: book.id } })).json()).toHaveLength(2);
});

test('US-19: параллельные копии получают уникальные заголовки и проверяют ключ запроса', async ({ request }) => {
  const book = await notebook(request);
  const source = await seed(request, book, 'Я'.repeat(198) + '📝', '- [x] Копия');
  const headers = { 'Idempotency-Key': randomUUID() };
  const data = { version: source.version };
  const url = `/api/notes/${source.id}/duplicate`;
  const responses = await Promise.all([
    request.post(url, { data, headers }), request.post(url, { data, headers }),
    request.post(url, { data }), request.post(url, { data }),
  ]);
  expect(responses.map(response => response.status()).sort()).toEqual([200, 201, 201, 201]);
  const copies: Note[] = await Promise.all(responses.map(response => response.json()));
  expect(copies[0].id).toBe(copies[1].id);
  const distinct = [...new Map(copies.map(note => [note.id, note])).values()];
  expect(new Set(distinct.map(note => note.title)).size).toBe(3);
  for (const copy of distinct) {
    expect(copy.title.length).toBeLessThanOrEqual(200);
    expect(copy.title).not.toContain('\uFFFD');
    expect(copy).toMatchObject({ notebookId: book.id, content: source.content, version: 0 });
  }
  expect((await request.post(url, { data: {} })).status()).toBe(400);
  expect((await request.post(url, { data, headers: { 'Idempotency-Key': 'invalid' } })).status()).toBe(400);
  expect((await request.post(`/api/notes/${randomUUID()}/duplicate`, { data })).status()).toBe(404);
  expect((await request.post(`/api/notes/${distinct[0].id}/duplicate`, { data, headers })).status()).toBe(409);
  expect(await (await request.get(`/api/notes/${source.id}`)).json()).toEqual(source);
});

test('US-20: три шаблона создают редактируемые заметки и остаются неизменными', async ({ page, request }) => {
  const book = await notebook(request);
  await page.goto('/');
  await view(page, book.name).click();
  const picker = page.getByRole('button', { name: 'Создать из шаблона', exact: true });
  await picker.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'План дня', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker).toBeFocused();
  await expect(page.getByRole('group', { name: 'Шаблоны заметок' })).toHaveCount(0);

  for (const title of ['План дня', 'Встреча', 'Покупки']) {
    const choose = async (): Promise<Note> => {
      await picker.click();
      await expect(page.getByRole('group', { name: 'Шаблоны заметок' })
        .getByRole('button', { name: /^(План дня|Встреча|Покупки)$/ }))
        .toHaveText(['План дня', 'Встреча', 'Покупки']);
      const created = page.waitForResponse(response => response.url().endsWith('/api/notes')
        && response.request().method() === 'POST' && response.status() === 201);
      await page.getByRole('button', { name: title, exact: true }).click();
      return (await created).json();
    };
    const initial = await choose();
    expect(initial).toMatchObject({ title, notebookId: book.id });
    expect(initial.content.length).toBeGreaterThan(10);
    await expect(page.getByLabel('Заголовок', { exact: true })).toHaveValue(title);
    const checks = page.getByRole('checkbox');
    expect(await checks.count()).toBeGreaterThan(0);
    await checks.first().check();
    await page.getByLabel('Заголовок', { exact: true }).fill(`Мой ${title}`);
    const next = await choose();
    expect(next.id).not.toBe(initial.id);
    expect(next.content).toBe(initial.content);
    expect(next.notebookId).toBe(book.id);
    await expect(checks.first()).not.toBeChecked();
    const edited: Note = await (await request.get(`/api/notes/${initial.id}`)).json();
    expect(edited.title).toBe(`Мой ${title}`);
    expect(edited.content).toContain('- [x]');
  }
  await page.reload();
  await picker.click();
  const created = page.waitForResponse(response => response.url().endsWith('/api/notes')
    && response.request().method() === 'POST' && response.ok());
  await page.getByRole('button', { name: 'План дня', exact: true }).click();
  expect(await (await created).json()).toMatchObject({ notebookName: 'Личное' });
  await expect(page.getByLabel('Заголовок', { exact: true })).toBeEditable();
});

test('US-20: заметку можно сохранить в шаблоны, использовать и удалить шаблон', async ({ page, request }) => {
  const book = await notebook(request);
  const source = await seed(request, book, 'Чек-лист ' + randomUUID(), 'Подготовка');
  const content = 'План\n- [x] Согласовать\n\n~~~text\n- [x] Пример\n~~~';
  const picker = page.getByRole('button', { name: 'Создать из шаблона', exact: true });
  const choice = page.getByRole('group', { name: 'Шаблоны заметок' })
    .getByRole('button', { name: source.title, exact: true });

  try {
    await page.goto('/');
    await view(page, book.name).click();
    await card(page, source.title).click();
    await page.getByLabel('Текст заметки', { exact: true }).fill(content);
    await action(page, source.title, 'Сохранить как шаблон');
    await expect(page.getByText('Шаблон «' + source.title + '» сохранён.')).toBeVisible();
    await page.reload();
    await view(page, book.name).click();
    await picker.click();
    const created = page.waitForResponse(response => response.url().endsWith('/api/notes')
      && response.request().method() === 'POST' && response.status() === 201);
    await choice.click();
    const fromTemplate: Note = await (await created).json();
    expect(fromTemplate).toMatchObject({
      notebookId: book.id,
      content: content.replace('[x] Согласовать', '[ ] Согласовать'),
    });

    await picker.click();
    await page.getByRole('button', { name: 'Удалить шаблон: ' + source.title, exact: true }).click();
    await expect(choice).toHaveCount(0);
    await page.reload();
    await picker.click();
    await expect(page.getByRole('button', { name: 'Встреча', exact: true })).toBeVisible();
    await expect(choice).toHaveCount(0);
    expect(await (await request.get('/api/notes/' + source.id)).json()).toMatchObject({ content });
    expect((await request.get('/api/notes/' + fromTemplate.id)).ok()).toBe(true);
  } finally {
    await request.delete('/api/templates/' + source.id);
  }
});
