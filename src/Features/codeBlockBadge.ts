/**
 * Adds language badges to code blocks in Reading View.
 *
 * Never insert elements into the editor's content: CodeMirror reads them as
 * typing and writes the badge's text into the note.
 */

export function addLangBadges(): void {
    // Reading View - pre > code blocks
    document.querySelectorAll('.markdown-preview-view pre').forEach((pre) => {
        if (pre.querySelector('.astraea-lang-badge')) return; // Already has badge

        const codeEl = pre.querySelector('code');
        if (!codeEl) return;

        // Extract language from class (e.g., "language-typescript")
        const langMatch = codeEl.className.match(/language-(\S+)/);
        if (!langMatch) return;

        const lang = langMatch[1];
        const badge = createBadge(lang);
        pre.appendChild(badge);
    });
}

export function removeLangBadges(): void {
    document.querySelectorAll('.astraea-lang-badge').forEach(badge => {
        badge.remove();
    });
}

function createBadge(language: string): HTMLElement {
    const badge = document.createElement('div');
    badge.className = 'astraea-lang-badge';
    badge.textContent = language;
    return badge;
}
