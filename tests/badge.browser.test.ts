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
    await update({ pluginEnabled: false });
    expect(await shown()).toEqual([false, false]);
    await update({ pluginEnabled: true });
    expect(await shown()).toEqual([true, true]);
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
    expect(await labels('.astraea-badge-layer')).toEqual(['ts', 'python', 'go']);
    expect(await labels('#editor .cm-content')).toEqual(['css']);
    expect(await labels('#reading')).toEqual(['ts', 'ts']);
});

it('copies the code when clicked, wherever the block has been scrolled to', async () => {
    await update({ showCodeBlockBadge: true });
    await scroll('.cm-scroller', 1500);
    await page.locator('#editor .astraea-lang-badge').first().click();
    await page.locator('#reading .astraea-lang-badge').first().click();
    await scroll('.cm-scroller', 1e6);
    await page.locator('#editor .astraea-lang-badge', { hasText: 'python' }).click();
    const { copied, longCode } = await page.evaluate(() => ({ copied: (window as any).copied, longCode: (window as any).longCode }));
    expect(copied).toEqual([longCode, longCode, 'b = 1\n  c']);
});

it('stays in sight inside a long callout', async () => {
    await update({ showCodeBlockBadge: true });
    const below = await page.evaluate(() => {
        const reading = document.querySelector('#reading')!;
        const callout = reading.querySelector('.callout')!;
        reading.scrollTop += callout.getBoundingClientRect().top - reading.getBoundingClientRect().top + 1500;
        return callout.querySelector('.astraea-lang-badge')!.getBoundingClientRect().top - reading.getBoundingClientRect().top;
    });
    expect(Math.round(below)).toBe(6);
});

it('moves with the text when the properties above it grow', async () => {
    await update({ showCodeBlockBadge: true });
    const before = await offset('#editor');
    await page.evaluate(() => { document.querySelector<HTMLElement>('#properties')!.style.height = '120px'; });
    expect(await offset('#editor')).toBe(before + 100);
});

it('hides the badges of blocks folded under a heading', async () => {
    await update({ showCodeBlockBadge: true });
    await scroll('.cm-scroller', 1e6);
    await page.evaluate(() => (window as any).fold());
    await scroll('.cm-scroller', 1e6);
    expect(await labels('.astraea-badge-layer')).not.toContain('go');
});

it("replaces Obsidian's own label and copy button only while badges are on", async () => {
    const visible = () => page.evaluate(() => ['.code-block-flair', '.code-block-flair:has(svg)', '#reading .copy-code-button']
        .map(selector => getComputedStyle(document.querySelector(selector)!).display !== 'none'));
    expect(await visible()).toEqual([true, true, true]);
    await update({ showCodeBlockBadge: true });
    expect(await visible()).toEqual([false, true, false]);
});

it('adds and removes the badge of a callout already on screen', async () => {
    await scroll('.cm-scroller', 1e6);
    expect(await page.locator('#editor section').count()).toBe(1);
    await update({ showCodeBlockBadge: true });
    expect(await labels('#editor section')).toEqual(['css']);
    await update({ showCodeBlockBadge: false });
    expect(await labels('#editor section')).toEqual([]);
});

it('updates a callout that was out of the page when badges were switched', async () => {
    const callout = page.locator('#editor section');
    const switchOutOfPage = async (on: boolean) => {
        await scroll('.cm-scroller', 1e6);
        await scroll('.cm-scroller', 0);
        expect(await callout.count()).toBe(0);
        await update({ showCodeBlockBadge: on });
        await scroll('.cm-scroller', 1e6);
        expect(await callout.count()).toBe(1);
    };
    await switchOutOfPage(true);
    expect(await labels('#editor section')).toEqual(['css']);
    await switchOutOfPage(false);
    expect(await labels('#editor section')).toEqual([]);
});

it('leaves no badge behind when badges are switched off again at once', async () => {
    await scroll('.cm-scroller', 1e6);
    await page.evaluate(async () => {
        await (window as any).update({ showCodeBlockBadge: true });
        await (window as any).update({ showCodeBlockBadge: false });
    });
    await settle();
    expect(await page.locator('.astraea-badge-rail, .astraea-badge-layer, .astraea-has-badge').count()).toBe(0);
});

it.each([['focused', true], ['unfocused', false]])('keeps the note and cursor as they were when a callout next to the cursor gets a badge, %s', async (_, focused) => {
    await scroll('.cm-scroller', 1e6);
    for (const side of ['calloutAt', 'calloutEnd']) {
        const at = await page.evaluate(([side, focused]) => {
            const { view, [side as string]: edge } = window as any;
            const at = side === 'calloutAt' ? edge - 1 : edge + 1;
            view.dispatch({ selection: { anchor: at } });
            if (focused) view.focus(); else view.contentDOM.blur();
            return at;
        }, [side, focused]);
        for (const on of [true, false, true]) {
            await update({ showCodeBlockBadge: on });
            expect(await labels('#editor section')).toEqual(on ? ['css'] : []);
            expect(await noteText()).toBe(await originalNote());
            expect(await page.evaluate(() => {
                const { view } = window as any;
                return [view.state.selection.main.head, view.hasFocus];
            })).toEqual([at, focused]);
        }
        await update({ showCodeBlockBadge: false });
    }
});

it('copies the code of a callout that was already on screen', async () => {
    await scroll('.cm-scroller', 1e6);
    await update({ showCodeBlockBadge: true });
    await page.locator('#editor section .astraea-lang-badge').click();
    expect(await page.evaluate(() => (window as any).copied)).toEqual(['a']);
});

/** The height of every code block, on its own and in callouts, and how far apart its first and last characters are. */
const blockSizes = () => page.evaluate(() => [...document.querySelectorAll('#reading code, #editor section code')].map((code) => {
    let block: Element = code;
    while (block.parentElement!.closest('pre')) block = block.parentElement!.closest('pre')!;
    const text = document.createTreeWalker(code, NodeFilter.SHOW_TEXT).nextNode() as Text;
    const top = (at: number) => {
        const range = document.createRange();
        range.setStart(text, at);
        range.setEnd(text, at + 1);
        return range.getBoundingClientRect().top;
    };
    return { height: block.getBoundingClientRect().height, lines: top(text.data.trimEnd().length - 1) - top(0) };
}));

// At 1.3 the block's lines and the code's own are about equally tall, and neither alone sets the spacing
it.each(['', '1', '1.3', '1.4', '2', '30px'])('keeps the height and line spacing of code blocks with a line height of "%s"', async (lineHeight) => {
    await update({ lineHeight });
    for (let i = 0; i < 3; i++) await scroll('.cm-scroller', 1e6); // Taller lines are only measured once in sight
    const before = await blockSizes();
    expect(await page.locator('#editor section').count()).toBe(1);
    await update({ showCodeBlockBadge: true });
    expect(await labels('#editor section')).toEqual(['css']);
    expect(await blockSizes()).toEqual(before);
    await update({ showCodeBlockBadge: false });
    expect(await blockSizes()).toEqual(before);
});

it.each(['pre', 'pre-wrap'])('wraps or scrolls long lines as it would without the badge, with white-space: %s', async (whiteSpace) => {
    const look = () => page.evaluate((whiteSpace) => {
        const code = document.querySelector<HTMLElement>('#reading code')!;
        code.style.whiteSpace = whiteSpace;
        if (!code.textContent!.startsWith('wide')) code.prepend('wide '.repeat(100) + '\n');
        const reading = document.querySelector('#reading')!;
        const scrolls = (el: Element | null): boolean => !!el && el !== reading && (el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'auto' || scrolls(el.parentElement));
        return { scrolls: scrolls(code), pageScrolls: reading.scrollWidth > reading.clientWidth, height: reading.querySelector('pre')!.getBoundingClientRect().height };
    }, whiteSpace);
    const before = await look();
    expect(before).toMatchObject({ scrolls: whiteSpace === 'pre', pageScrolls: false });
    await update({ showCodeBlockBadge: true });
    expect(await look()).toEqual(before);
});

it('leaves the styling of inline code off code blocks', async () => {
    await update({ showCodeBlockBadge: true, backtickBg: '#ff0000' });
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#reading code')!).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});

it('leaves blocks alone that another plugin draws as something else', async () => {
    await page.evaluate(() => (window as any).addDiagramPlugin());
    await update({ showCodeBlockBadge: true });
    expect(await page.locator('#reading figure').count()).toBe(2);
    expect(await page.locator('#reading .astraea-has-badge').count()).toBe(0);
});

it('keeps the language class that the highlighter puts on a block after it was given a badge', async () => {
    await update({ showCodeBlockBadge: true });
    // Prism, which Obsidian loads late, marks the pre around the code it has highlighted
    await page.evaluate(() => document.querySelector('#reading code')!.parentElement!.classList.add('language-ts'));
    await settle();
    expect(await page.locator('#reading > pre').first().getAttribute('class')).toContain('language-ts');
});
