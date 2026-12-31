import { afterAll, beforeEach, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openPage } from './browser/openPage';

let page: Page;
beforeEach(async () => { page = await openPage('badgePage.ts'); });
afterAll(closeBrowser);

const settle = () => page.waitForTimeout(150);
const update = async (changes: object) => {
    await page.evaluate(changes => (window as any).update(changes), changes);
    await settle();
};
const labels = (where: string) => page.locator(`${where} .astraea-lang-badge`).allTextContents();
const noteText = () => page.evaluate(() => (window as any).view.state.doc.toString());
const originalNote = () => page.evaluate(() => (window as any).note);
const scroll = async (selector: string, top: number) => {
    await page.evaluate(([selector, top]) => { document.querySelector(selector as string)!.scrollTop = top as number; }, [selector, top]);
    await settle();
};
/** How far the badge sits below the top of its scrolling view. */
const offset = async (view: string) => {
    const badge = await page.locator(`${view} .astraea-lang-badge`).first().boundingBox();
    const box = await page.locator(view).boundingBox();
    return Math.round(badge!.y - box!.y);
};

it('never changes the text of a note, however often badges are toggled, scrolled or edited around', async () => {
    for (const on of [true, false, true]) {
        await update({ showCodeBlockBadge: on });
        await scroll('.cm-scroller', on ? 2000 : 0);
    }
    expect(await noteText()).toBe(await originalNote());

    await page.evaluate(() => (window as any).view.dispatch({ changes: { from: 0, insert: 'X' } }));
    await settle();
    expect(await noteText()).toBe('X' + await originalNote());
});

it('follows settings, including the plugin switch, and cleans up on unload', async () => {
    const shown = async () => [(await labels('#editor')).length > 0, (await labels('#reading')).length > 0];
    expect(await shown()).toEqual([false, false]);
    await update({ showCodeBlockBadge: true });
    expect(await shown()).toEqual([true, true]);
    await update({ showCodeBlockBadge: true, pluginEnabled: false });
    expect(await shown()).toEqual([false, false]);
    await update({ showCodeBlockBadge: true });
    await page.evaluate(() => (window as any).unload());
    await settle();
    expect(await shown()).toEqual([false, false]);
    expect(await page.locator('.astraea-badge-layer, .astraea-has-badge').count()).toBe(0);
});

it.each([['#editor', '.cm-scroller'], ['#reading', '#reading']])('stays in sight while a long block scrolls in %s', async (view, scroller) => {
    await update({ showCodeBlockBadge: true });
    for (const top of [400, 1500]) {
        await scroll(scroller, top);
        expect(await offset(view)).toBe(6);
    }
});

it('labels each block with a language, except those Live Preview draws itself', async () => {
    await update({ showCodeBlockBadge: true });
    await scroll('.cm-scroller', 1e6);
    expect(await labels('#editor')).toEqual(['ts', 'python']);
    expect(await labels('#reading')).toEqual(['ts']);
});

it('copies the code when clicked, wherever the block has been scrolled to', async () => {
    await update({ showCodeBlockBadge: true });
    await scroll('.cm-scroller', 1500);
    await page.locator('#editor .astraea-lang-badge').click();
    await page.locator('#reading .astraea-lang-badge').click();
    await scroll('.cm-scroller', 1e6);
    await page.locator('#editor .astraea-lang-badge', { hasText: 'python' }).click();
    const { copied, longCode } = await page.evaluate(() => ({ copied: (window as any).copied, longCode: (window as any).longCode }));
    expect(copied).toEqual([longCode, longCode, 'b = 1\n  c']);
});
