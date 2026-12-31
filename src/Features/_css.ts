import { AstraeaSettings } from '../settings';

/** Where Obsidian puts a heading of each level, and its size relative to body text. */
const HEADINGS = [2, 1.5, 1.25, 1.1, 1, 0.9].map((size, index) => {
    const level = index + 1;
    return {
        size,
        // Reading View, including embedded notes
        reading: `.markdown-preview-view h${level}`,
        // Source Mode and Live Preview: the whole line, and the text inside it
        line: `.markdown-source-view .HyperMD-header-${level}`,
        text: `.markdown-source-view .cm-header-${level}`,
        // The text of a heading in a list or quote, where the line isn't marked as one
        looseText: `.markdown-source-view .cm-line:not(.HyperMD-header) .cm-header-${level}`,
    };
});
const FILE_TITLE = '.inline-title';
const HEADING_SELECTORS = HEADINGS.flatMap(h => [h.reading, h.line, h.text]);
/** Only the places that need a size of their own. Other heading text has the size of its line. */
const sizedSelectors = (h: typeof HEADINGS[number]) => [h.reading, h.line, h.looseText];

export function buildCSS(settings: AstraeaSettings): string {
    const css: string[] = [];

    // App Styling
    if (settings.generalFontSize) {
        // These elements nest, so a size relative to the parent would multiply. Make it
        // relative to Obsidian's own font size instead. That is also the root font size,
        // except in pop-out windows, where rem would multiply too.
        const relative = settings.generalFontSize.match(/^([\d.]+)(r?em|%)$/i);
        const size = relative
            ? `calc(var(--font-text-size, 1rem) * ${Number(relative[1]) / (relative[2] === '%' ? 100 : 1)})`
            : settings.generalFontSize;
        css.push(`
.markdown-preview-view,
.markdown-source-view,
.markdown-reading-view,
.cm-content,
body {
    font-size: ${size} !important;
}
        `);
    }

    if (settings.generalFontColor) {
        css.push(`
/* General text color for all views */
.markdown-preview-view,
.markdown-source-view .cm-line,
.markdown-reading-view,
.cm-content,
body {
    color: ${settings.generalFontColor} !important;
}
        `);
    }

    if (settings.generalFont) {
        css.push(`
body {
    --font-text: ${settings.generalFont} !important;
    --font-interface: ${settings.generalFont} !important;
}
        `);
    }

    if (settings.backgroundPrimary) {
        css.push(`
.theme-light, .theme-dark {
    --background-primary: ${settings.backgroundPrimary} !important;
}
        `);
    }

    if (settings.backgroundSecondary) {
        css.push(`
.theme-light, .theme-dark {
    --background-secondary: ${settings.backgroundSecondary} !important;
}
        `);
    }

    if (settings.borderColor) {
        css.push(`
.theme-light, .theme-dark {
    --background-modifier-border: ${settings.borderColor} !important;
}
        `);
    }

    if (settings.highlightColor) {
        css.push(`
::selection {
    background: ${settings.highlightColor} !important;
}
        `);
    }

    if (settings.indentText) {
        css.push(`
/* Indent regular paragraphs, exclude headers and code blocks */
.markdown-source-view.mod-cm6 .cm-line:not(.HyperMD-header):not(.HyperMD-codeblock) {
    padding-left: 1ch;
}

.markdown-preview-view p:not(.HyperMD-header) {
    padding-left: 1ch;
}

.markdown-reading-view p {
    padding-left: 1ch;
}
        `);
    }

    // Headers & Titles
    const everyHeading = [...HEADING_SELECTORS, FILE_TITLE].join(',\n');

    if (settings.headerTitleColor) {
        css.push(`${everyHeading} {
    color: ${settings.headerTitleColor} !important;
}`);
    }

    if (settings.headerTitleFont) {
        css.push(`${everyHeading} {
    font-family: ${settings.headerTitleFont} !important;
}`);
    }

    if (settings.headerFontWeight) {
        css.push(`${everyHeading} {
    font-weight: ${settings.headerFontWeight} !important;
}`);
    }

    // Sizes are relative, so sizing both a line and the text inside it would multiply them
    css.push(`.markdown-source-view .HyperMD-header .cm-header {
    font-size: inherit !important;
}`);

    if (!settings.enableHeaderSizing) {
        // Every heading, and the file title, gets one size
        const size = settings.headerFontSize || '1em';
        css.push(`${HEADINGS.flatMap(sizedSelectors).join(',\n')} {
    font-size: ${size} !important;
}
${HEADING_SELECTORS.join(',\n')} {
    line-height: inherit !important;
}
${HEADINGS.map(h => h.reading).join(',\n')} {
    margin-top: 0 !important;
    margin-bottom: 0 !important;
}
${FILE_TITLE} {
    font-size: ${size} !important;
}`);
    } else if (settings.headerTitleSize) {
        for (const h of HEADINGS) {
            css.push(`${sizedSelectors(h).join(',\n')} {
    font-size: calc(${h.size}em * ${settings.headerTitleSize}) !important;
}`);
        }
    }

    // Links
    if (settings.internalLinkColor) {
        css.push(`
/* Internal links - Reading View */
.markdown-preview-view .internal-link {
    color: ${settings.internalLinkColor} !important;
}

/* Internal links - Source Mode */
.markdown-source-view .cm-hmd-internal-link {
    color: ${settings.internalLinkColor} !important;
}

/* Internal links - Live Preview (span and anchor inside) */
.markdown-source-view.is-live-preview .cm-hmd-internal-link,
.markdown-source-view.is-live-preview .cm-hmd-internal-link a.cm-underline {
    color: ${settings.internalLinkColor} !important;
}
        `);
    }

    if (settings.externalLinkColor) {
        css.push(`
/* External links - Reading View */
.markdown-preview-view a.external-link {
    color: ${settings.externalLinkColor} !important;
}

/* External links - Source Mode (editing raw markdown) */
.markdown-source-view:not(.is-live-preview) .cm-link,
.markdown-source-view:not(.is-live-preview) .cm-url {
    color: ${settings.externalLinkColor} !important;
}

/* External links - Live Preview */
/* Target the span wrapper (but NOT internal links) */
.markdown-source-view.is-live-preview .cm-link:not(.cm-hmd-internal-link) {
    color: ${settings.externalLinkColor} !important;
}

/* Target the actual anchor tag inside (but NOT internal links) */
.markdown-source-view.is-live-preview .cm-link:not(.cm-hmd-internal-link) a.cm-underline {
    color: ${settings.externalLinkColor} !important;
}

/* Also target the URL part in parentheses */
.markdown-source-view.is-live-preview .cm-url {
    color: ${settings.externalLinkColor} !important;
}
        `);
    }

    if (!settings.linkUnderline) {
        css.push(`
.markdown-preview-view a,
.markdown-source-view .cm-url,
.markdown-source-view .cm-hmd-internal-link {
    text-decoration: none !important;
}
        `);
    }

    // Code formatting - split inline vs fenced
    if (settings.codeBlockBgColor) {
        css.push(`
/* Fenced code blocks background - Reading View */
.markdown-preview-view pre {
    background: ${settings.codeBlockBgColor} !important;
}

/* Fenced code blocks background - Source Mode */
.markdown-source-view .HyperMD-codeblock-bg {
    background: ${settings.codeBlockBgColor} !important;
}

/* Fenced code blocks background - Live Preview */
.cm-s-obsidian pre.HyperMD-codeblock,
.HyperMD-codeblock-begin,
.HyperMD-codeblock-end,
.HyperMD-codeblock {
    background: ${settings.codeBlockBgColor} !important;
}
        `);
    }

    if (settings.backtickFont || settings.backtickBg) {
        css.push(`
/* Inline backticks only - Reading View */
.markdown-preview-view :not(pre) > code {
    ${settings.backtickFont ? `color: ${settings.backtickFont} !important;` : ''}
    ${settings.backtickBg ? `background: ${settings.backtickBg} !important;` : ''}
}

/* Inline backticks only - Source Mode */
.markdown-source-view .cm-inline-code {
    ${settings.backtickFont ? `color: ${settings.backtickFont} !important;` : ''}
    ${settings.backtickBg ? `background: ${settings.backtickBg} !important;` : ''}
}

/* Inline backticks only - Live Preview */
.cm-s-obsidian span.cm-inline-code {
    ${settings.backtickFont ? `color: ${settings.backtickFont} !important;` : ''}
    ${settings.backtickBg ? `background: ${settings.backtickBg} !important;` : ''}
}
        `);
    }

    // Language badge. The elements come from languageBadge.ts
    if (settings.showCodeBlockBadge) {
        css.push(`
/* No top or left, so it stays where its container starts */
.astraea-badge-layer {
    position: absolute;
    z-index: 1;
}

.astraea-badge-rail {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: flex-end;
    align-items: flex-start;
    box-sizing: border-box;
    padding: 6px;
    pointer-events: none;
}

.astraea-badge-rail .astraea-lang-badge {
    --badge-tint: 25%;
    position: sticky;
    top: 6px;
    height: auto;
    padding: 3px 10px;
    border: 0;
    border-radius: 4px;
    box-shadow: none;
    background: var(--background-modifier-border);
    color: var(--text-normal);
    font-family: var(--font-monospace);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
    cursor: pointer;
    pointer-events: auto;
}

@supports (background: color-mix(in srgb, red, blue)) {
    .astraea-badge-rail .astraea-lang-badge {
        background: color-mix(in srgb, var(--interactive-accent) var(--badge-tint), var(--code-background, var(--background-primary)));
    }
}

.astraea-badge-rail .astraea-lang-badge:hover {
    --badge-tint: 40%;
}

/* A scrolling block would stop the badge from following the page, so its scroller scrolls instead */
.astraea-has-badge {
    position: relative;
    overflow: visible !important;
}

/* Looks like nothing is there: styles meant for a block must not apply to it a second time */
.astraea-has-badge > .astraea-code-scroller {
    all: unset !important;
    display: block !important;
    overflow: auto hidden !important;
}

/* A callout that hides overflow would also stop the badge from following the page.
   One with a table must keep scrolling sideways */
.callout:has(.astraea-has-badge):not(:has(table)),
.callout:has(.astraea-has-badge):not(:has(table)) > .callout-content {
    overflow: clip;
}

/* The badge replaces Obsidian's own language label and copy button */
.markdown-source-view .code-block-flair:not(:has(svg)),
.astraea-has-badge > .astraea-code-scroller > .copy-code-button {
    display: none !important;
}

@media print {
    .astraea-badge-rail {
        display: none;
    }
}
        `);
    }

    // Horizontal rules. Not in the editor: CodeMirror doesn't support margins on
    // lines, and with them clicks land on the wrong line.
    css.push(`
.markdown-preview-view hr {
    margin-top: 1.5em !important;
    margin-bottom: 1.5em !important;
}
    `);

    // Typography
    if (settings.lineHeight) {
        css.push(`
/* Apply line height to all text content */
.markdown-preview-view,
.markdown-preview-view p,
.markdown-source-view .cm-line,
.markdown-reading-view,
body {
    line-height: ${settings.lineHeight} !important;
}
        `);
    }

    return css.join('\n');
}