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
    expect(await labels('.astraea-badge-layer')).toEqual(['ts', 'python', 'ruby', 'go']);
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
    await page.locator('#editor .astraea-lang-badge', { hasText: 'ruby' }).click();
    const { copied, longCode } = await page.evaluate(() => ({ copied: (window as any).copied, longCode: (window as any).longCode }));
    expect(copied).toEqual([longCode, longCode, 'b = 1\n  c', 'd\n  e']);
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
    expect(await page.evaluate(() => (window as any).foundBlocks)).toEqual(['', '']); // As Obsidian made them
    expect(await page.locator('#reading figure').count()).toBe(2);
    expect(await page.locator('#reading .astraea-has-badge, #reading pre figure').count()).toBe(0);
});

it.each([1, 200])('removes the badge of a block that another plugin replaces %d ms later', async (delay) => {
    await page.evaluate(delay => (window as any).addDiagramPlugin(delay), delay);
    for (const on of [true, false, true]) await update({ showCodeBlockBadge: on });
    await page.waitForTimeout(300);
    expect(await page.locator('#reading figure').count()).toBe(2);
    expect(await page.locator('#reading .astraea-has-badge, #reading .astraea-lang-badge, #reading pre figure').count()).toBe(0);
});

it('removes the badge of a block that another plugin fills with something else later', async () => {
    await update({ showCodeBlockBadge: true });
    await page.evaluate(() => { document.querySelector('#reading pre')!.innerHTML = '<figure></figure>'; });
    await settle();
    expect(await page.locator('#reading pre').first().evaluate(pre => [pre.innerHTML, pre.className])).toEqual(['<figure></figure>', '']);
});

/** Lets another plugin change the block around the code, found only now, and returns what is left of the block. */
const changeBlock = async (where: string, change: 'empties the block' | 'replaces the code') => {
    await page.evaluate(([where, change]) => {
        const code = document.querySelector(`${where} code`)!;
        const block = code.parentElement!;
        const replaced = document.createElement('div');
        if (change === 'replaces the code') return code.replaceWith(replaced);
        block.innerHTML = '';
        block.append(replaced);
    }, [where, change]);
    await settle();
    return page.locator(`${where} pre`).first().evaluate(pre => pre.outerHTML);
};

it.each([
    ['#reading', 'empties the block', '<div></div>'],
    ['#reading', 'replaces the code', '<div></div><button class="copy-code-button"></button>'],
    ['#editor section', 'empties the block', '<div></div>'],
    ['#editor section', 'replaces the code', '<div></div><button class="copy-code-button"></button>'],
] as const)('leaves a block in %s as it would be without badges when another plugin %s later', async (where, change, left) => {
    await scroll('.cm-scroller', 1e6);
    for (const on of [true, false, true]) await update({ showCodeBlockBadge: on });
    expect(await labels(where)).not.toEqual([]);
    expect(await changeBlock(where, change)).toBe(`<pre class="">${left}</pre>`);
    if (where === '#reading') return; // Drawn again when badges are switched
    await update({ showCodeBlockBadge: false });
    expect(await page.locator(`${where} pre`).evaluate(pre => pre.innerHTML)).toBe(left);
});

it('keeps one working badge on a callout however often badges are switched', async () => {
    await scroll('.cm-scroller', 1e6);
    await page.evaluate(async () => {
        for (const on of [true, false, true, false, true]) await (window as any).update({ showCodeBlockBadge: on });
    });
    await settle();
    expect(await labels('#editor section')).toEqual(['css']);
    await page.locator('#editor section .astraea-lang-badge').click();
    expect(await page.evaluate(() => (window as any).copied)).toEqual(['a']);
});

it.each(['.astraea-badge-layer', '#editor section'])('keeps the cursor in the note when a badge in %s is clicked', async (where) => {
    await update({ showCodeBlockBadge: true });
    await scroll('.cm-scroller', 1e6);
    const cursor = () => page.evaluate(() => {
        const { view } = window as any;
        return [view.hasFocus, view.state.selection.main.head];
    });
    await page.evaluate(() => {
        const { view, calloutAt } = window as any;
        view.focus();
        view.dispatch({ selection: { anchor: calloutAt - 1 } });
    });
    const before = await cursor();
    expect(before[0]).toBe(true);
    await page.locator(`${where} .astraea-lang-badge`).last().click();
    expect(await cursor()).toEqual(before);
});

it('says whether the code was copied', async () => {
    await update({ showCodeBlockBadge: true });
    const badge = page.locator('#reading .astraea-lang-badge').first();
    await badge.click();
    await page.evaluate(() => { (window as any).refuseCopy = true; });
    await badge.click();
    expect(await page.evaluate(() => (window as any).notices)).toEqual(['Copied to your clipboard', 'The code could not be copied.']);
});

it('copies with the clipboard of the window the note was moved to', async () => {
    await update({ showCodeBlockBadge: true });
    const copied = await page.evaluate(async () => {
        const popout = document.body.appendChild(document.createElement('iframe')).contentWindow as any;
        const there: string[] = [];
        Object.defineProperty(popout.navigator, 'clipboard', { value: { writeText: async (text: string) => { there.push(text); } } });
        popout.document.body.append(document.querySelector('#reading')!);
        popout.document.querySelector('.astraea-lang-badge').click();
        await new Promise(done => setTimeout(done));
        return { there, here: (window as any).copied, longCode: (window as any).longCode };
    });
    expect(copied).toMatchObject({ there: [copied.longCode], here: [] });
});

it("is tinted with the theme's accent color", async () => {
    await update({ showCodeBlockBadge: true });
    const tint = (accent: string) => page.evaluate((accent) => {
        document.body.style.setProperty('--interactive-accent', accent);
        document.body.style.setProperty('--code-background', '#000000');
        const color = getComputedStyle(document.querySelector('#reading .astraea-lang-badge')!).backgroundColor;
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        return [...canvas.getImageData(0, 0, 1, 1).data].map(channel => channel > 0);
    }, accent);
    expect(await tint('#0000ff')).toEqual([false, false, true, true]);
    expect(await tint('#00ff00')).toEqual([false, true, false, true]);
});

it('leaves badges out of print and PDF exports', async () => {
    await update({ showCodeBlockBadge: true });
    const badge = page.locator('#reading .astraea-lang-badge').first();
    expect(await badge.isVisible()).toBe(true);
    await page.emulateMedia({ media: 'print' });
    expect(await badge.isVisible()).toBe(false);
});

it('lets a callout with a wide table keep scrolling sideways', async () => {
    await update({ showCodeBlockBadge: true });
    const scrolled = await page.evaluate(() => {
        (window as any).render(`<div class="callout"><div class="callout-content">
            <pre><code class="language-ts">a</code></pre><table style="width: 3000px"><tr><td>b</td></tr></table></div></div>`);
        const content = document.querySelector('#rendered .callout-content')!;
        content.scrollLeft = 100;
        return content.scrollLeft;
    });
    expect(await labels('#rendered')).toEqual(['ts']);
    expect(scrolled).toBe(100);
});

it('puts no badge in content that can be edited, where it would become part of the note', async () => {
    await update({ showCodeBlockBadge: true });
    await page.evaluate(() => (window as any).render('<div contenteditable="true"><pre><code class="language-ts">a</code></pre></div>'));
    expect(await page.locator('#rendered [contenteditable]').innerHTML()).toBe('<pre><code class="language-ts">a</code></pre>');
});

it('checks saved settings when Obsidian starts, and names the ones it reset', async () => {
    const { notices, color } = await page.evaluate(async () => {
        // Placed in the styles as it is, the unclosed bracket would disable the color after it
        await (window as any).restart({ generalFontSize: 'calc(16px', generalFontColor: '#112233' });
        return { notices: (window as any).notices, color: getComputedStyle(document.body).color };
    });
    expect(color).toBe('rgb(17, 34, 51)');
    expect(notices).toEqual([expect.stringContaining('General font size')]);
});

it('keeps the language class that the highlighter puts on a block after it was given a badge', async () => {
    await update({ showCodeBlockBadge: true });
    // Prism, which Obsidian loads late, marks the pre around the code it has highlighted
    await page.evaluate(() => document.querySelector('#reading code')!.parentElement!.classList.add('language-ts'));
    await settle();
    expect(await page.locator('#reading > pre').first().getAttribute('class')).toContain('language-ts');
});
