import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openPage } from './browser/openPage';

let page: Page;
beforeAll(async () => { page = await openPage('cssPage.ts'); });
afterAll(closeBrowser);

it('never lets an accepted value disturb another rule', async () => {
    const result = await page.evaluate(() => {
        const { buildCSS, parseSettings, DEFAULT_SETTINGS } = window as any;
        const style = document.head.appendChild(document.createElement('style'));
        const selectors = (settings: unknown) => {
            style.textContent = buildCSS(settings);
            return [...style.sheet!.cssRules].map(rule => (rule as CSSStyleRule).selectorText).join('|');
        };
        const parts = ['1', '.5', 'px', 'em', '%', 'Inter', 'Fira Code', '"', "'", ',', ' ', '{', '}', '(', ')', ';',
            '/*', '*/', '\\', '#', 'abc', '#a1b2c3', '-', 'var(--x)', 'calc(', '1px', '/', '*', 'large', '\n', '<', '!', ':', 'é'];
        const keys = ['generalFont', 'generalFontSize', 'generalFontColor', 'headerTitleFont', 'headerFontSize', 'headerTitleSize', 'lineHeight'];
        const samples: Record<string, string> = {
            generalFont: 'Inter', generalFontSize: '16px', generalFontColor: '#000000', headerTitleFont: 'Inter',
            headerFontSize: '16px', headerTitleSize: '1', lineHeight: '1',
        };
        let seed = 7, accepted = 0;
        const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
        const broken: string[] = [];
        for (let i = 0; i < 40000; i++) {
            const key = keys[next(keys.length)];
            const value = Array.from({ length: 1 + next(5) }, () => parts[next(parts.length)]).join('');
            const parsed = parseSettings({ [key]: value });
            if (parsed.rejected.length > 0 || parsed.settings[key] === '') continue;
            accepted++;
            const base = { ...DEFAULT_SETTINGS, enableHeaderSizing: key === 'headerTitleSize' };
            if (selectors({ ...base, [key]: parsed.settings[key] }) !== selectors({ ...base, [key]: samples[key] })) broken.push(`${key}: ${value}`);
        }
        return { accepted, broken };
    });
    expect(result.broken).toEqual([]);
    expect(result.accepted).toBeGreaterThan(500);
});

it.each(['20px', '1.25em', '125%', '1.25rem'])('applies a general font size of %s once, however deeply views nest', async (generalFontSize) => {
    const size = await page.evaluate((generalFontSize) => {
        const { buildCSS, DEFAULT_SETTINGS } = window as any;
        document.body.innerHTML = `<style>${buildCSS({ ...DEFAULT_SETTINGS, generalFontSize })}</style>
            <div class="markdown-source-view"><div class="cm-content"><div class="markdown-preview-view"><p>text</p></div></div></div>`;
        return getComputedStyle(document.querySelector('p')!).fontSize;
    }, generalFontSize);
    expect(size).toBe('20px');
});

it.each([
    [{ enableHeaderSizing: true, headerTitleSize: '1.5' }, 48],
    [{ headerFontSize: '1.25em' }, 20],
    [{}, 16],
])('sizes an H1 the same in every view with %j', async (changes, expected) => {
    const sizes = await page.evaluate((changes) => {
        const { buildCSS, DEFAULT_SETTINGS } = window as any;
        const text = '<span class="cm-header cm-header-1">Title</span>';
        document.body.innerHTML = `<style>${buildCSS({ ...DEFAULT_SETTINGS, ...changes })}</style>
            <div class="markdown-preview-view"><h1 class="probe">Title</h1></div>
            <div class="markdown-source-view">
                <div class="cm-line HyperMD-header HyperMD-header-1">${text}</div>
                <div class="cm-line HyperMD-quote">${text}</div>
            </div>`;
        return [...document.querySelectorAll('.probe, .cm-header')].map(el => parseFloat(getComputedStyle(el).fontSize));
    }, changes);
    expect(sizes).toEqual([expected, expected, expected]);
});

it('puts no margins on editor lines, which would make clicks land on the wrong line', async () => {
    const margins = await page.evaluate(() => {
        const { buildCSS, DEFAULT_SETTINGS } = window as any;
        document.body.innerHTML = `<style>${buildCSS(DEFAULT_SETTINGS)}</style>
            <div class="markdown-source-view is-live-preview"><div class="cm-editor">
                <div class="cm-line HyperMD-hr"><span class="cm-hr">---</span></div>
            </div></div>`;
        return getComputedStyle(document.querySelector('.cm-line')!).marginTop;
    });
    expect(margins).toBe('0px');
});

it.each([
    [{ enableHeaderSizing: true, headerTitleSize: '1.5' }, [48, 36, 30, 26.4, 24, 21.6]],
    [{ headerFontSize: '20px' }, [20, 20, 20, 20, 20, 20]],
])('sizes H1 to H6 with %j', async (changes, expected) => {
    const sizes = await page.evaluate((changes) => {
        const { buildCSS, DEFAULT_SETTINGS } = window as any;
        const levels = [1, 2, 3, 4, 5, 6];
        document.body.innerHTML = `<style>${buildCSS({ ...DEFAULT_SETTINGS, ...changes })}</style>
            <div class="markdown-preview-view">${levels.map(n => `<h${n}>Title</h${n}>`).join('')}</div>
            <div class="markdown-source-view">${levels.map(n => `<div class="cm-line HyperMD-header HyperMD-header-${n}"><span class="cm-header cm-header-${n}">Title</span></div>`).join('')}</div>`;
        const size = (el: Element) => Math.round(parseFloat(getComputedStyle(el).fontSize) * 100) / 100;
        return [':is(h1, h2, h3, h4, h5, h6)', '.cm-header'].map(selector => [...document.querySelectorAll(selector)].map(size));
    }, changes);
    expect(sizes).toEqual([expected, expected]);
});

it('gives the text of a heading the size of its line, also when a theme sizes both', async () => {
    const size = await page.evaluate(() => {
        const { buildCSS, DEFAULT_SETTINGS } = window as any;
        document.body.innerHTML = `<style>.markdown-source-view .cm-header-1 { font-size: 2em }</style>
            <style>${buildCSS({ ...DEFAULT_SETTINGS, enableHeaderSizing: true })}</style>
            <div class="markdown-source-view"><div class="cm-line HyperMD-header HyperMD-header-1"><span class="cm-header cm-header-1">Title</span></div></div>`;
        return getComputedStyle(document.querySelector('.cm-header')!).fontSize;
    });
    expect(size).toBe('32px');
});

it('makes headings flat and bold on a fresh install', async () => {
    const looks = await page.evaluate(() => {
        const { buildCSS, parseSettings } = window as any;
        document.body.innerHTML = `<style>h1, h3, .cm-line { font-weight: 400 }</style><style>${buildCSS(parseSettings(null).settings)}</style>
            <div class="markdown-preview-view"><h1>Title</h1><h3>Title</h3></div>
            <div class="markdown-source-view"><div class="cm-line HyperMD-header HyperMD-header-1">Title</div></div>`;
        return [...document.querySelectorAll('h1, h3, .cm-line')].map(el => [getComputedStyle(el).fontWeight, getComputedStyle(el).fontSize]);
    });
    expect(looks).toEqual([['700', '16px'], ['700', '16px'], ['700', '16px']]);
});
