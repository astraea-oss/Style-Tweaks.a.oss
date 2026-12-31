import { afterAll, expect, it } from 'vitest';
import { closeBrowser, openPage } from './browser/openPage';

afterAll(closeBrowser);

it('never changes the text of a note open in the editor', async () => {
    const page = await openPage('badgePage.ts');
    const [before, after] = await page.evaluate(async () => {
        const w = window as any;
        for (let i = 0; i < 3; i++) {
            w.addLangBadges();
            await new Promise(r => setTimeout(r, 100));
        }
        return [w.note, w.view.state.doc.toString()];
    });
    expect(after).toBe(before);
});
