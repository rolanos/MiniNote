import { test, expect } from '@playwright/test';
import type { Note, OrganizationChange, Tag } from '../src/api/notes';

test.beforeEach(async ({ page }) => {
  const tags: Tag[] = [{ id: 'work', name: 'Работа' }, { id: 'important', name: 'Важное' }];
  let note: Note = {
    id: 'tag-test-note', title: 'Заметка с тегом', content: 'Текст заметки',
    notebookId: 'personal', notebookName: 'Личное', createdAt: '2026-01-01T12:00:00Z', updatedAt: '2026-01-01T12:00:00Z',
    sortPosition: null, version: 1, deletedAt: null, archivedAt: null, isPinned: false, tags: [tags[0]],
  };

  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/notebooks') {
      await route.fulfill({ json: [{ id: note.notebookId, name: note.notebookName }] });
    } else if (path === '/api/tags') {
      await route.fulfill({ json: tags });
    } else if (path === '/api/notes') {
      await route.fulfill({ json: [{ ...note, preview: note.content }] });
    } else if (path === `/api/notes/${note.id}`) {
      await route.fulfill({ json: note });
    } else if (path === `/api/notes/${note.id}/organization` && request.method() === 'PATCH') {
      const { tagName } = request.postDataJSON() as OrganizationChange;
      const tag = tags.find(item => item.name.toUpperCase() === tagName?.toUpperCase())
        ?? { id: `tag-${tags.length}`, name: tagName! };
      if (!tags.includes(tag)) tags.push(tag);
      note = { ...note, version: note.version + 1, tags: [...note.tags, tag] };
      await route.fulfill({ json: note });
    } else {
      await route.abort();
    }
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Открыть заметку: Заметка с тегом', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Снять тег: Работа' })).toBeVisible();
});

test('Пустое поле тега отключает добавление без курсора загрузки', async ({ page }) => {
  const addButton = page.getByRole('button', { name: 'Добавить тег', exact: true });
  await expect(addButton).toBeDisabled();
  await addButton.hover();
  await expect(addButton).toHaveCSS('cursor', 'default');
  await expect(addButton).toHaveCSS('color', 'rgb(153, 163, 165)');
  await page.getByLabel('Добавить тег', { exact: true }).fill('   ');
  await expect(addButton).toBeDisabled();
  await expect(addButton).toHaveCSS('cursor', 'default');
});

for (const submit of ['кнопкой', 'Enter'] as const) {
  test(`Повторный тег ${submit}: сообщение, сохранённый ввод и отсутствие запроса`, async ({ page }) => {
    const changes: string[] = [];
    page.on('request', request => {
      if (request.method() === 'PATCH') changes.push(request.url());
    });
    const input = page.getByLabel('Добавить тег', { exact: true });
    await input.fill('  рАбОтА  ');
    if (submit === 'кнопкой') {
      await page.getByRole('button', { name: 'Добавить тег', exact: true }).click();
    } else {
      await input.press('Enter');
    }
    await expect(page.getByRole('alert')).toHaveText('Тег с таким названием уже добавлен к заметке.');
    await expect(input).toHaveValue('  рАбОтА  ');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription('Тег с таким названием уже добавлен к заметке.');
    await expect(page.locator('.tag-chip')).toHaveCount(1);
    expect(changes).toEqual([]);

    await input.fill('Новый тег');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(input).not.toHaveAttribute('aria-invalid');
  });
}

test('Существующий тег из каталога и новый тег добавляются к заметке', async ({ page }) => {
  const input = page.getByLabel('Добавить тег', { exact: true });
  for (const name of ['Важное', 'Новый тег']) {
    await input.fill(`  ${name.toUpperCase()}  `);
    await input.press('Enter');
    await expect(page.getByRole('button', { name: `Снять тег: ${name === 'Важное' ? name : name.toUpperCase()}` })).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  await expect(page.locator('.tag-chip')).toHaveCount(3);
});
