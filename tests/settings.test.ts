import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, describeRejected, parseSettings } from '../src/settings';

describe('parseSettings', () => {
    it.each([null, undefined, 5, 'hey', ['a'], {}, { theme: 'dark' }])('does not recognise %j as settings', (raw) => {
        expect(parseSettings(raw)).toEqual({ settings: DEFAULT_SETTINGS, rejected: [], recognised: false });
    });

    it('accepts everything it exports', () => {
        const settings = {
            ...DEFAULT_SETTINGS, generalFont: 'Inter, "Fira Code", sans-serif', generalFontSize: '1.2em',
            borderColor: '#a1b2c3', headerTitleSize: '1.1', lineHeight: '1.6', showCodeBlockBadge: true,
        };
        expect(parseSettings(JSON.parse(JSON.stringify(settings)))).toEqual({ settings, rejected: [], recognised: true });
    });

    it('keeps usable values, resets rejected ones and drops unknown keys', () => {
        const { settings, rejected } = parseSettings({
            borderColor: '#123456', lineHeight: 'tall', linkUnderline: 'false', extra: 1,
        });
        expect(settings).toEqual({ ...DEFAULT_SETTINGS, borderColor: '#123456' });
        expect(rejected).toEqual(['linkUnderline', 'lineHeight']);
        expect(describeRejected(rejected)).toContain('Link underline, Line height');
    });

    it('tidies spaces and numbers', () => {
        expect(parseSettings({ lineHeight: 1.6, generalFont: ' Inter ' }).settings)
            .toMatchObject({ lineHeight: '1.6', generalFont: 'Inter' });
    });

    it.each([
        ['generalFontSize', 'large'], ['generalFontSize', 'calc(1rem + 2px)'], ['generalFontSize', '1.2vw'],
        ['headerFontSize', 'calc(1em + 2px)'], ['lineHeight', 'calc(100% + 2px)'],
        ['headerFontSize', 'var(--h3-size)'], ['lineHeight', 'normal'], ['generalFont', 'var(--x, Inter)'],
    ])('keeps a saved %s of %s', (key, value) => {
        expect(parseSettings({ [key]: value })).toMatchObject({ settings: { [key]: value }, rejected: [] });
    });

    it('returns a fresh object each time', () => {
        expect(parseSettings(null).settings).not.toBe(DEFAULT_SETTINGS);
    });

    it.each([
        // Views nest, so these would multiply
        ['generalFontSize', 'calc(1.2em)'], ['generalFontSize', 'calc(1px + 1.EM)'], ['generalFontSize', 'calc(120%)'],
        ['generalFontSize', '16'], ['generalFontSize', '0px'], ['generalFontSize', 'calc(16px'], ['generalFontSize', 'calc(1px /* )'],
        ['headerTitleSize', '110%'], ['headerTitleSize', '0'], ['lineHeight', '1.'], ['lineHeight', '-1'],
        ['generalFont', '"Inter'], ['generalFont', 'Inter;'], ['generalFont', 'Inter }'], ['generalFont', 'a /*'],
        ['borderColor', 'rgb(1,2,3'], ['borderColor', '#12345'], ['headerFontWeight', 'heavy'],
    ])('rejects %s: %s', (key, value) => {
        expect(parseSettings({ [key]: value }).rejected).toEqual([key]);
    });
});
