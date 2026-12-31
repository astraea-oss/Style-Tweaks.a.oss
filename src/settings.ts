export interface AstraeaSettings {
    // Plugin control
    pluginEnabled: boolean;

    // App styling
    generalFontSize: string;
    generalFontColor: string;
    generalFont: string;
    backgroundPrimary: string;
    backgroundSecondary: string;
    borderColor: string;
    highlightColor: string;
    indentText: boolean;

    // Editor & Reader - Headers & Titles
    headerTitleColor: string;
    headerTitleFont: string;
    headerFontSize: string;
    enableHeaderSizing: boolean;
    headerTitleSize: string;
    headerFontWeight: string;

    // Links
    internalLinkColor: string;
    externalLinkColor: string;
    linkUnderline: boolean;

    // Back-tick formatting
    codeBlockBgColor: string;
    backtickFont: string;
    backtickBg: string;

    // Code block cosmetics
    showCodeBlockBadge: boolean;

    // Typography
    lineHeight: string;
}

export const DEFAULT_SETTINGS: AstraeaSettings = {
    // Plugin control
    pluginEnabled: true,

    // App styling
    generalFontSize: '',
    generalFontColor: '',
    generalFont: '',
    backgroundPrimary: '',
    backgroundSecondary: '',
    borderColor: '',
    highlightColor: '',
    indentText: false,

    // Editor & Reader - Headers & Titles
    headerTitleColor: '',
    headerTitleFont: '',
    headerFontSize: '',
    enableHeaderSizing: false,
    headerTitleSize: '1',
    headerFontWeight: 'bold',

    // Links
    internalLinkColor: '',
    externalLinkColor: '',
    linkUnderline: true,

    // Back-tick formatting
    codeBlockBgColor: '',
    backtickFont: '',
    backtickBg: '',

    // Code block cosmetics
    showCodeBlockBadge: false,

    // Typography
    lineHeight: '',
};

export type SettingKey = keyof AstraeaSettings;
type KeysOf<T> = { [K in SettingKey]: AstraeaSettings[K] extends T ? K : never }[SettingKey];
export type TextKey = KeysOf<string>;
export type ToggleKey = KeysOf<boolean>;

const COLOR_KEYS = [
    'generalFontColor', 'backgroundPrimary', 'backgroundSecondary', 'borderColor', 'highlightColor',
    'headerTitleColor', 'internalLinkColor', 'externalLinkColor', 'codeBlockBgColor', 'backtickFont', 'backtickBg',
] as const;
export type ColorKey = typeof COLOR_KEYS[number];

/** What each setting is called in the settings tab and in messages. */
export const SETTING_NAMES: Record<SettingKey, string> = {
    pluginEnabled: 'Enable plugin',
    generalFontSize: 'General font size',
    generalFontColor: 'General font color',
    generalFont: 'General font',
    backgroundPrimary: 'Background primary',
    backgroundSecondary: 'Background secondary',
    borderColor: 'Border color',
    highlightColor: 'Highlight color',
    indentText: 'Indent paragraphs',
    headerTitleColor: 'Header & title color',
    headerTitleFont: 'Header & title font',
    headerFontSize: 'Header font size',
    enableHeaderSizing: 'Enable header sizing',
    headerTitleSize: 'Header size multiplier',
    headerFontWeight: 'Header font weight',
    internalLinkColor: 'Internal link color',
    externalLinkColor: 'External link color',
    linkUnderline: 'Link underline',
    codeBlockBgColor: 'Code block background color',
    backtickFont: 'Inline backtick text color',
    backtickBg: 'Inline backtick background',
    showCodeBlockBadge: 'Show language badge',
    lineHeight: 'Line height',
};

export interface ParsedSettings {
    /** Always complete and safe to place in CSS. */
    settings: AstraeaSettings;
    /** Settings whose value could not be used and was replaced by its default. */
    rejected: SettingKey[];
    /** Whether the data looks like Style Tweaks settings at all. */
    recognised: boolean;
}

// These are deliberately stricter than CSS. One unclosed bracket, quote or
// comment in a value would disable every rule after it.
const NUMBER = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const FONT_WORD = '-?[a-z_\\u0080-\\uffff][\\w\\u0080-\\uffff-]*';
const VARIABLE = 'var\\(--[\\w-]+\\)';
const FONT_FAMILY = `(?:"[\\w\\u0080-\\uffff .&+-]+"|'[\\w\\u0080-\\uffff .&+-]+'|var\\(--[\\w-]+(?:, *${FONT_WORD}(?: +${FONT_WORD})*)?\\)|${FONT_WORD}(?: +${FONT_WORD})*)`;

const matches = (pattern: string) => {
    const regex = new RegExp(`^(?:${pattern})$`, 'i');
    return (value: string) => regex.test(value);
};
const isColor = matches('#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})');
const isFont = matches(`${FONT_FAMILY}(?: *, *${FONT_FAMILY})*`);
const isWeight = matches('normal|bold|[1-9]00');
const isNumber = matches(NUMBER);
const isLength = matches(`${NUMBER}(?:px|pt|em|rem|vw|vh|%)`);
// Simple sums only: no nested brackets, and no slash next to a star, which could open a comment
const isComputed = matches(`${VARIABLE}|calc\\((?:[\\w.%+ -]|[*/](?![*/]))+\\)`);
const isSizeName = matches('(?:x{1,2}-)?small|medium|(?:x{1,3}-)?large');
const isMultiplier = (value: string) => isNumber(value) && Number(value) > 0;
const isSize = (value: string) =>
    (isLength(value) && parseFloat(value) > 0) || isComputed(value) || isSizeName(value);

const isColorKey = (key: TextKey): key is ColorKey => (COLOR_KEYS as readonly TextKey[]).includes(key);
const TEXT_RULES: Record<Exclude<TextKey, ColorKey>, (value: string) => boolean> = {
    // Views nest, so em and % would multiply. By themselves they are converted, but not inside a sum
    generalFontSize: value => isSize(value) && !/^calc.*[\d.](?:em|%)/i.test(value),
    generalFont: isFont,
    headerTitleFont: isFont,
    headerFontSize: isSize,
    headerTitleSize: isMultiplier,
    headerFontWeight: isWeight,
    lineHeight: value => value === 'normal' || isMultiplier(value) || (isSize(value) && !isSizeName(value)),
};

/** Tidies a text value, or returns null if it cannot be used. An empty value means unset. */
export function parseTextValue(key: TextKey, raw: unknown): string | null {
    if (typeof raw !== 'string' && typeof raw !== 'number') return null;
    const value = String(raw).trim();
    const isUsable = isColorKey(key) ? isColor : TEXT_RULES[key];
    return value === '' || isUsable(value) ? value : null;
}

/** Turns any data, such as a saved or imported file, into usable settings. */
export function parseSettings(raw: unknown): ParsedSettings {
    const settings: AstraeaSettings = { ...DEFAULT_SETTINGS };
    const rejected: SettingKey[] = [];
    let recognised = false;

    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
        const data = raw as Record<string, unknown>;
        for (const key of Object.keys(DEFAULT_SETTINGS) as SettingKey[]) {
            if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
            recognised = true;

            const isToggle = typeof DEFAULT_SETTINGS[key] === 'boolean';
            const value = isToggle
                ? (typeof data[key] === 'boolean' ? data[key] : null)
                : parseTextValue(key as TextKey, data[key]);

            if (value === null) rejected.push(key);
            else Object.assign(settings, { [key]: value });
        }
    }

    return { settings, rejected, recognised };
}

/** A sentence naming the settings that were put back to their defaults. */
export function describeRejected(rejected: SettingKey[]): string {
    const names = rejected.map(key => SETTING_NAMES[key]).join(', ');
    return `These had values that can't be used, so they were reset to their defaults: ${names}.`;
}
