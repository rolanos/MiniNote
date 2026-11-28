import { expect, test, type APIRequestContext, type Download } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Note, Notebook } from '../src/api/notes';

async function seed(request: APIRequestContext, title: string, content = '', notebookId?: string): Promise<Note> {
  const response = await request.post('/api/notes', { data: { title, content, notebookId } });
  expect(response.status()).toBe(201);
  return response.json();
}

async function readDownload(download: Download) {
  expect(await download.failure()).toBeNull();
  return readFile(await download.path());
}

test('US-15: экспорт Markdown сохраняет черновик, импорт открывает копию с чек-листом', async ({ page, request }) => {
  const title = `План ${randomUUID()}`;
  const content = 'Текст заметки\n\n- [ ] Завтра\n- [x] Сегодня';
  const original = await seed(request, title, content);
  const destination: Notebook = await (await request.post('/api/notebooks', { data: { name: `Импорт ${randomUUID()}` } })).json();
  await page.goto('/');
  await page.getByRole('button', { name: `Открыть заметку: ${title}`, exact: true }).click();
  await page.getByRole('textbox', { name: 'Заголовок', exact: true }).fill(`${title} обновлён`);
  await page.getByRole('button', { name: `Действия заметки: ${title}` }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать Markdown' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`${title} обновлён.md`);
  const bytes = await readDownload(file);
  expect(bytes.toString('utf8')).toBe(`# ${title} обновлён\n\n${content}\n`);

  await page.getByRole('button', { name: destination.name, exact: true }).click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Импорт заметки', exact: true }).click();
  await (await picker).setFiles({ name: file.suggestedFilename(), mimeType: 'text/markdown', buffer: bytes });
  await expect(page.getByRole('textbox', { name: 'Заголовок', exact: true })).toHaveValue(`${title} обновлён`);
  await expect(page.getByRole('checkbox', { name: 'Сегодня' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Завтра' })).not.toBeChecked();
  await expect(page.getByRole('button', { name: `Открыть заметку: ${title} обновлён`, exact: true })).toBeVisible();
  const notes = await (await request.get('/api/notes', { params: { notebookId: destination.id } })).json();
  expect(notes).toHaveLength(1);
  expect(notes[0].id).not.toBe(original.id);
  expect((await (await request.get(`/api/notes/${notes[0].id}`)).json()).content).toBe(`${content}\n`);
});

test('US-15: повтор импорта использует исходный файл и сохраняет следующий ввод', async ({ page, request }) => {
  const title = `Файл ${randomUUID()}`;
  const created: string[] = [];
  let first = true;
  await page.route('**/api/notes', async route => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    const response = await route.fetch();
    created.push((await response.json()).id);
    if (first) { first = false; await route.abort('failed'); }
    else await route.fulfill({ response });
  });
  await page.goto('/');
  await page.getByLabel('Файл заметки Markdown').setInputFiles({
    name: `${title}.md`, mimeType: 'text/markdown', buffer: Buffer.from('Исходный текст\r\n'),
  });
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить создание');
  await expect(page.getByRole('textbox', { name: 'Заголовок', exact: true })).toHaveValue(title);
  await page.getByRole('textbox', { name: 'Текст заметки' }).fill('Правка после импорта');
  await page.getByRole('button', { name: 'Повторить сохранение' }).click();
  await expect(page.getByText('Сохранено', { exact: true })).toBeVisible();
  expect(created).toEqual([created[0], created[0]]);
  const saved: Note = await (await request.get(`/api/notes/${created[0]}`)).json();
  expect(saved).toMatchObject({ title, content: 'Правка после импорта', notebookName: 'Личное' });
});

test('US-11–US-14: копия, проверка файла, отмена и подтверждённая замена данных', async ({ page, request }) => {
  test.skip(process.env.E2E_ALLOW_WORKSPACE_REPLACEMENT !== '1', 'Восстановление выполняется только на отдельной тестовой базе.');
  const marker = randomUUID();
  const notebook: Notebook = await (await request.post('/api/notebooks', { data: { name: `Копия ${marker}` } })).json();
  const creation = {
    headers: { 'Idempotency-Key': randomUUID() },
    data: { title: `Первая ${marker}`, content: '- [ ] Черновик', notebookId: notebook.id },
  };
  const created = await request.post('/api/notes', creation);
  expect(created.status()).toBe(201);
  const first: Note = await created.json();
  const edited = await request.put(`/api/notes/${first.id}`, {
    data: { version: first.version, title: first.title, content: '- [x] Выполнено' },
  });
  expect(edited.ok()).toBeTruthy();
  const second = await seed(request, `Корзина ${marker}`, '- [ ] Открыто', notebook.id);
  const third = await seed(request, `Третья ${marker}`, '', notebook.id);
  const tagged: Note = await (await request.patch(`/api/notes/${second.id}/organization`, {
    data: { version: second.version, tagName: `Тег ${marker}` },
  })).json();
  expect((await request.post(`/api/notes/${second.id}/trash`, { data: { version: tagged.version } })).ok()).toBeTruthy();
  expect((await request.patch(`/api/notes/${first.id}/position`, {
    data: { targetId: third.id, before: true },
  })).status()).toBe(204);

  const snapshot = async () => {
    const response = await request.get('/api/backups');
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  await page.goto('/');
  const openBackups = () => page.getByRole('button', { name: 'Резервные копии' }).click();
  const file = page.getByLabel('Файл резервной копии');
  await openBackups();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать JSON' }).click();
  const exported = await readDownload(await download);
  const backup = JSON.parse(exported.toString('utf8'));
  expect(backup).toMatchObject({ format: 'mininote', version: 1 });
  expect(backup.notes).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: first.id, content: '- [x] Выполнено', sortPosition: expect.any(Number) }),
    expect.objectContaining({ id: second.id, deletedAt: expect.any(String), tagIds: [tagged.tags[0].id] }),
  ]));

  const extra = await seed(request, `После экспорта ${marker}`);
  const changed = await snapshot();
  const invalid = { ...backup, notes: [...backup.notes, { ...backup.notes[0], id: randomUUID(), notebookId: randomUUID() }] };
  await file.setInputFiles({ name: 'повреждено.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) });
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('неизвестный блокнот');
  expect((await request.post('/api/backups/import', { data: invalid })).status()).toBe(400);
  expect(await snapshot()).toEqual(changed);

  const input = { name: 'mininote.json', mimeType: 'application/json', buffer: exported };
  await file.setInputFiles(input);
  await expect(page.getByRole('dialog', { name: 'Предпросмотр импорта' })).toBeVisible();
  const safetyCopy = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать текущую копию' }).click();
  expect(JSON.parse((await readDownload(await safetyCopy)).toString('utf8'))).toEqual(changed);
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page.getByRole('button', { name: 'Отмена' }).click();
  expect(await snapshot()).toEqual(changed);

  await openBackups();
  await file.setInputFiles(input);
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page.getByRole('button', { name: 'Заменить данные' }).click();
  await expect(page.getByRole('dialog', { name: 'Копия восстановлена' })).toBeVisible();
  await page.getByRole('button', { name: 'Открыть заметки' }).click();
  await expect(page.getByRole('button', { name: notebook.name, exact: true })).toBeVisible();
  expect(await snapshot()).toEqual(backup);
  expect((await request.get(`/api/notes/${extra.id}`)).status()).toBe(404);
  expect((await request.put(`/api/notes/${first.id}`, {
    data: { version: first.version, title: first.title, content: 'Устаревший черновик' },
  })).status()).toBe(409);

  const replay = await request.post('/api/notes', creation);
  expect(replay.status()).toBe(200);
  expect(await replay.json()).toMatchObject({ id: first.id, content: '- [x] Выполнено' });
  expect(await snapshot()).toEqual(backup);

  const legacy = structuredClone(backup);
  for (const entry of legacy.notes) delete entry.creationFingerprint;
  expect((await request.post('/api/backups/import', { data: legacy })).status()).toBe(204);
  expect(await snapshot()).toEqual(legacy);
});
