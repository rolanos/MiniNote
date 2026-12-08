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
