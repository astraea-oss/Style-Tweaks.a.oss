import { build } from 'esbuild';
import { resolve } from 'path';
import { chromium, type Browser, type Page } from 'playwright';

let browser: Browser | undefined;

/** Opens a blank page in headless Chromium and runs a bundled script in it. */
export async function openPage(entry: string): Promise<Page> {
    browser ??= await chromium.launch();
    const bundle = await build({
        entryPoints: [resolve('tests/browser', entry)],
        bundle: true,
        write: false,
        format: 'iife',
        alias: { obsidian: resolve('tests/browser/fakeObsidian.ts') },
    });
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.setContent('<!doctype html><body></body>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    return page;
}

export async function closeBrowser(): Promise<void> {
    await browser?.close();
    browser = undefined;
}
