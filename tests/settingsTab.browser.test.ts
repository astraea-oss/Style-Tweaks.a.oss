import { afterAll, beforeEach, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openPage } from './browser/openPage';

let page: Page;
beforeEach(async () => { page = await openPage('settingsTabPage.ts'); });
afterAll(closeBrowser);

const row = (name: string) => page.locator(`[data-name="${name}"]`);
const state = () => page.evaluate(() => {
    const { plugin, saved, notices } = window as any;
    return { settings: plugin.settings, saves: saved.length, notices };
});
async function importFile(contents: string) {
    const chooser = page.waitForEvent('filechooser');
    await page.getByText('Import', { exact: true }).click();
    await (await chooser).setFiles({ name: 's.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
    await page.waitForFunction(() => (window as any).notices.length > 0);
}

it('saves once when typing pauses', async () => {
    await row('Line height').locator('input').pressSequentially('1.65', { delay: 20 });
    expect((await state()).saves).toBe(0);
    await page.waitForTimeout(600);
    expect(await state()).toMatchObject({ saves: 1, settings: { lineHeight: '1.65' } });
});

it('keeps the last valid value and says so while a value is unusable', async () => {
    const input = row('Line height').locator('input');
    await input.fill('1.5');
    await page.waitForTimeout(600);
    await input.fill('1.5x');
    await page.waitForTimeout(600);
    expect((await state()).settings.lineHeight).toBe('1.5');
    expect(await input.getAttribute('aria-invalid')).toBe('true');
    expect(await row('Line height').textContent()).toContain('Still using 1.5');
});

it('saves a waiting edit when the tab closes', async () => {
    await row('General font').locator('input').fill('Inter');
    await page.evaluate(() => (window as any).tab.hide());
    expect(await state()).toMatchObject({ saves: 1, settings: { generalFont: 'Inter' } });
});

it('shows that a color is not set until one is chosen', async () => {
    const label = row('Border color').getByText('Not set');
    expect(await label.isVisible()).toBe(true);
    await row('Border color').locator('input').fill('#112233');
    expect(await label.isVisible()).toBe(false);
});

it.each(['null', '["a"]', '{"theme":"dark"}', 'not json'])('refuses to import %s', async (contents) => {
    await importFile(contents);
    const { saves, notices } = await state();
    expect(saves).toBe(0);
    expect(notices[0]).toContain('Nothing was changed');
});

it('resets everything once confirmed', async () => {
    await importFile('{"lineHeight":"1.6"}');
    await page.getByText('Reset to defaults', { exact: true }).click();
    expect((await state()).settings.lineHeight).toBe('1.6');
    await page.getByText('Reset', { exact: true }).click();
    expect((await state()).settings.lineHeight).toBe('');
});

it('imports what it can and names what it could not', async () => {
    await importFile('{"lineHeight":"tall","borderColor":"#112233"}');
    const { settings, notices } = await state();
    expect(settings).toMatchObject({ lineHeight: '', borderColor: '#112233' });
    expect(notices[0]).toContain('Line height');
});

it('replaces every setting when importing, also those the file leaves out', async () => {
    await row('Border color').locator('input').fill('#112233');
    await importFile('{"lineHeight":"1.6"}');
    expect((await state()).settings).toMatchObject({ lineHeight: '1.6', borderColor: '' });
});

it('says that a setting is still unset when the first value typed is unusable', async () => {
    await row('Line height').locator('input').fill('1.5x');
    expect(await row('Line height').textContent()).toContain('This setting is still unset.');
});
