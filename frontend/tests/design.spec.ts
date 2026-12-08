import { expect, test, type Locator } from '@playwright/test';

const note = {
  id: 'note-preview',
  title: 'Длинный заголовок заметки для проверки переноса слов и кнопок на узком экране',
  preview: 'Описание и список дел',
  content: 'Описание\n\n- [x] Готово\n- [ ] В работе',
  notebookId: 'book-preview',
  notebookName: 'Длинное название блокнота для проверки верхней панели редактора и боковой навигации',
  createdAt: '2026-11-19T10:00:00Z',
  deletedAt: null,
  sortPosition: null,
  version: 0,
  tags: [{ id: 'tag-preview', name: 'Оченьдлинноеназваниетегабезпробелов'.repeat(2) }],
};

async function box(locator: Locator) {
  await expect(locator).toBeVisible();
  const bounds = await locator.boundingBox();
  if (!bounds) throw new Error('Элемент отсутствует в раскладке.');
  return bounds;
}

async function contrast(locator: Locator, pseudo: '::placeholder' | null = null) {
  const [foreground, background] = await locator.evaluate((element, pseudo) => {
    const style = getComputedStyle(element, pseudo);
    if (style.opacity && style.opacity !== '1') throw new Error('Текст полупрозрачный.');
    for (let layer: Element | null = element; layer; layer = layer.parentElement) {
      const color = getComputedStyle(layer).backgroundColor;
      if (color !== 'rgba(0, 0, 0, 0)') return [style.color, color];
    }
    throw new Error('Фон текста не задан.');
  }, pseudo, { timeout: 5000 });
  const luminance = (color: string) => {
    const channels = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/)?.slice(1);
    if (!channels) throw new Error(`Ожидался непрозрачный цвет RGB, получен ${color}.`);
    const [r, g, b] = channels.map(channel => {
      const value = Number(channel) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const values = [luminance(foreground), luminance(background)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

for (const width of [320, 768, 1440]) {
  test(`Дизайн: карточка, редактор и импорт при ширине ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/notebooks', route => route.fulfill({ json: [{ id: note.notebookId, name: note.notebookName }] }));
    await page.route('**/api/tags', route => route.fulfill({ json: note.tags }));
    await page.route('**/api/notes', route => route.fulfill({ json: [note] }));
    await page.route(`**/api/notes/${note.id}`, route => route.fulfill({ json: note }));
    await page.route('**/api/backups/preview', route => route.fulfill({
      json: { version: 1, notebooks: 12, tags: 21, activeNotes: 1000, trashedNotes: 99 },
    }));
    await page.goto('/');
    const importer = await box(page.getByRole('button', { name: 'Импорт заметки', exact: true }));
    const create = await box(page.getByRole('button', { name: 'Новая заметка', exact: true }));
    expect(importer.x + importer.width).toBeLessThanOrEqual(create.x);
    expect(create.x + create.width).toBeLessThanOrEqual(width);
    const templateTrigger = page.getByRole('button', { name: 'Создать из шаблона', exact: true });
    const template = await box(templateTrigger);
    expect(create.x + create.width).toBeLessThanOrEqual(template.x);
    expect(template.x + template.width).toBeLessThanOrEqual(width);
    await templateTrigger.click();
    const templates = await box(page.getByRole('group', { name: 'Шаблоны заметок' }));
    expect(templates.x).toBeGreaterThanOrEqual(0);
    expect(templates.x + templates.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(templateTrigger).toBeFocused();

    const card = page.getByRole('button', { name: `Открыть заметку: ${note.title}`, exact: true });
    await card.click();
    await expect(page.getByRole('checkbox', { name: 'Готово' })).toBeChecked();
    const trash = await box(page.getByRole('button', { name: 'В корзину', exact: true }));
    const notebook = await box(page.locator('.notebook-pill'));
    expect(notebook.x + notebook.width).toBeLessThanOrEqual(trash.x);
    expect(trash.x + trash.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const selector of ['.editor-mode', '.editor-footer time', '.note-card p', '.note-card time', '.notes-footer']) {
      expect(await contrast(page.locator(selector)), selector).toBeGreaterThanOrEqual(4.5);
    }

    const menu = page.getByRole('button', { name: `Действия заметки: ${note.title}`, exact: true });
    await menu.focus();
    await page.keyboard.press('Enter');
    const markdown = page.getByRole('button', { name: 'Скачать Markdown', exact: true });
    await expect(markdown).toBeFocused();
    const option = await box(markdown);
    expect(option.x).toBeGreaterThanOrEqual(0);
    expect(option.x + option.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await expect(markdown).toHaveCount(0);
    await testInfo.attach('editor', { body: await page.screenshot(), contentType: 'image/png' });

    const backups = page.getByRole('button', { name: 'Резервные копии' });
    await backups.click();
    const input = page.getByLabel('Файл резервной копии');
    await input.setInputFiles({ name: `${'длинноеимя'.repeat(14)}.json`, mimeType: 'application/json', buffer: Buffer.from('{}') });
    const preview = page.getByRole('dialog', { name: 'Предпросмотр импорта' });
    const dialog = await box(preview);
    expect(dialog.x).toBeGreaterThanOrEqual(0);
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(width);
    const continueButton = await box(preview.getByRole('button', { name: 'Продолжить' }));
    expect(continueButton.x + continueButton.width).toBeLessThanOrEqual(dialog.x + dialog.width);
    expect(await preview.evaluate(element => element.scrollWidth <= element.clientWidth)).toBeTruthy();
    await testInfo.attach('backup-preview', { body: await preview.screenshot(), contentType: 'image/png' });
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    await expect(backups).toBeFocused();

    await page.route('**/api/notes', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 503 })
      : route.fallback());
    await page.getByRole('button', { name: 'Новая заметка', exact: true }).click();
    const title = page.getByPlaceholder('Без названия', { exact: true });
    const body = page.getByPlaceholder('Начните писать здесь…', { exact: true });
    for (const field of [title, body]) {
      await expect(field).toHaveValue('');
      expect(await contrast(field, '::placeholder')).toBeGreaterThanOrEqual(4.5);
    }
  });
}
