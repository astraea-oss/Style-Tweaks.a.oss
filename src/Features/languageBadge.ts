import type { Extension } from '@codemirror/state';
import { BlockType, EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { MarkdownView, Notice, Plugin } from 'obsidian';
import type { AstraeaSettings } from '../settings';
import { CodeBlock, findCodeBlocks, parseLanguage, readCode } from './codeFences';

/**
 * Shows the language badge on code blocks in every view. Create it once while
 * the plugin loads, then call `update` whenever settings may have changed.
 *
 * In the editor, badges must never go among the lines in CodeMirror's content
 * element. It reads elements added there as typing and writes their text into the
 * note. It ignores changes inside blocks Live Preview has drawn, such as callouts.
 */
export class LanguageBadges {
    private shown = false;
    /** Obsidian keeps this array, so changing it in place turns the editor badges on and off. */
    private readonly editorExtensions: Extension[] = [];

    constructor(private readonly plugin: Plugin) {
        plugin.registerEditorExtension(this.editorExtensions);
        // Last, so that plugins that replace a code block with something else find it as Obsidian made it
        plugin.registerMarkdownPostProcessor((el) => {
            if (this.shown) addRenderedBadges(el);
        }, 10000);
        plugin.register(() => this.show(false));
    }

    update(settings: AstraeaSettings): void {
        this.show(settings.pluginEnabled && settings.showCodeBlockBadge);
    }

    private show(shown: boolean): void {
        if (shown === this.shown) return;
        this.shown = shown;
        this.editorExtensions.splice(0, this.editorExtensions.length, ...(shown ? [editorBadges] : []));

        const { workspace } = this.plugin.app;
        workspace.onLayoutReady(() => {
            workspace.updateOptions();
            if (!this.shown) removeRenderedBadges();
            workspace.iterateAllLeaves(({ view }) => {
                if (view instanceof MarkdownView) view.previewMode.rerender(true);
            });
        });
    }
}

/** A rail covers its code block, so that the badge can stay in sight while the block scrolls by. */
function createRail(doc: Document, readCode: () => string): { rail: HTMLElement; badge: HTMLElement } {
    const rail = doc.createElement('div');
    rail.className = 'astraea-badge-rail';

    const badge = doc.createElement('button');
    badge.className = 'astraea-lang-badge';
    badge.setAttribute('aria-label', 'Copy code');
    badge.addEventListener('mousedown', event => event.preventDefault()); // Keep the cursor in the note
    badge.addEventListener('click', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        try {
            // Looked up now, because the note may have moved to another window
            await (badge.ownerDocument.defaultView ?? window).navigator.clipboard.writeText(readCode());
            new Notice('Copied to your clipboard');
        } catch (err) {
            console.error('Failed to copy code:', err);
            new Notice('The code could not be copied.');
        }
    });

    rail.appendChild(badge);
    return { rail, badge };
}

// Reading View, callouts in Live Preview, and rendered notes inside other views

/** Diagrams, queries and HTML in Live Preview. Obsidian doesn't offer these to post processors. */
const DRAWN_WITHOUT_POST_PROCESSORS = '.cm-preview-code-block, .cm-html-embed';

/** Every block given a badge. Searching the page would miss callouts that are scrolled out of it. */
const badgedBlocks = new Set<WeakRef<HTMLElement>>();

function addRenderedBadges(el: HTMLElement): void {
    el.querySelectorAll<HTMLElement>('pre > code[class*="language-"]').forEach((code) => {
        const pre = code.parentElement as HTMLElement;
        if (pre.isContentEditable) return; // Would become part of the note
        const language = parseLanguage(code.className.match(/language-(\S+)/)?.[1] ?? '');
        if (!language || pre.closest(`.astraea-has-badge, ${DRAWN_WITHOUT_POST_PROCESSORS}`)) return;

        const { rail, badge } = createRail(pre.ownerDocument, () => (code.textContent ?? '').replace(/\n$/, ''));
        badge.textContent = language;
        // Sideways scrolling moves from the block to this scroller, so that the badge can follow
        // the page. The code can't scroll by itself: as a box of its own it would lose the block's
        // line spacing. A pre, so that styles for `pre > code` and `:not(pre) > code` still fit.
        const scroller = pre.ownerDocument.createElement('pre');
        scroller.className = 'astraea-code-scroller';
        code.replaceWith(scroller);
        scroller.appendChild(code);
        // Another plugin may take the scroller for the block and empty it. Obsidian's hidden copy
        // button must go with the code then, as it does without a badge
        const copyButton = pre.querySelector(':scope > .copy-code-button');
        if (copyButton) scroller.appendChild(copyButton);
        pre.classList.add('astraea-has-badge');
        pre.appendChild(rail);
        const observer = new MutationObserver(() => {
            // Obsidian may highlight the code after this, and marks the pre around it with the language
            pre.classList.add(...Array.from(scroller.classList).filter(name => name.startsWith('language-')));
            if (scroller.parentElement === pre && code.parentElement === scroller) return;
            observer.disconnect();
            // Badges were turned off, or another plugin has replaced the code
            const replacedBlock = scroller.parentElement !== pre && rail.parentElement === pre;
            removeRenderedBadge(pre);
            // It took the scroller for the block around the code, so what it did to that is meant for the block
            if (replacedBlock) pre.replaceWith(...Array.from(pre.childNodes));
        });
        observer.observe(scroller, { attributeFilter: ['class'], childList: true });
        observer.observe(pre, { childList: true });
        badgedBlocks.add(new WeakRef(pre));
    });
}

function removeRenderedBadges(): void {
    badgedBlocks.forEach((block) => {
        const pre = block.deref();
        if (pre) removeRenderedBadge(pre);
    });
    badgedBlocks.clear();
}

function removeRenderedBadge(pre: HTMLElement): void {
    pre.classList.remove('astraea-has-badge');
    pre.querySelector(':scope > .astraea-badge-rail')?.remove();
    const scroller = pre.querySelector(':scope > .astraea-code-scroller');
    scroller?.replaceWith(...Array.from(scroller.childNodes));
}

// Source Mode and Live Preview

interface Placement { block: CodeBlock; top: number; left: number; width: number; height: number }

class EditorBadges {
    private readonly layer: HTMLElement;
    private destroyed = false;
    private blocks: CodeBlock[];
    private rails: { rail: HTMLElement; badge: HTMLElement; block: CodeBlock }[] = [];

    constructor(private readonly view: EditorView) {
        this.layer = view.dom.ownerDocument.createElement('div');
        this.layer.className = 'astraea-badge-layer';
        this.blocks = this.findBlocks();
        this.place();
        this.badgeRenderedBlocks();
    }

    update(update: ViewUpdate): void {
        if (update.docChanged) this.blocks = this.findBlocks();
        if (update.docChanged || update.viewportChanged || update.geometryChanged) this.place();
        this.badgeRenderedBlocks();
    }

    destroy(): void {
        this.destroyed = true; // CodeMirror still runs measurements requested before this
        this.layer.remove();
    }

    private findBlocks(): CodeBlock[] {
        return findCodeBlocks(this.view.state.doc.iterLines()).filter(block => block.language);
    }

    /**
     * Live Preview draws a callout once and keeps that element, even while it is out of
     * the page, so one drawn while badges were off can turn up after any update.
     */
    private badgeRenderedBlocks(): void {
        this.view.requestMeasure({
            key: this.layer,
            read: () => undefined,
            write: () => { if (!this.destroyed) addRenderedBadges(this.view.contentDOM); },
        });
    }

    private place(): void {
        this.view.requestMeasure({
            key: this,
            read: () => this.destroyed ? [] : this.measure(),
            write: placements => this.draw(placements),
        });
    }

    private measure(): Placement[] {
        const { view } = this;
        const { doc } = view.state;

        // Beside the content element, never inside it. Staying next to it means badges
        // move with the text when the title or properties above change height. Obsidian
        // moves the content element after creating the editor, so check each time.
        const container = view.contentDOM.parentElement;
        if (container && this.layer.parentElement !== container) container.appendChild(this.layer);

        const layer = this.layer.getBoundingClientRect();
        const content = view.contentDOM.getBoundingClientRect();
        const documentTop = view.documentTop - layer.top;
        const left = content.left - layer.left;

        const placements: Placement[] = [];
        for (const block of this.blocks) {
            if (block.lastLine > doc.lines) continue;
            const from = doc.line(block.firstLine).from;
            const to = doc.line(block.lastLine).from;
            if (to < view.viewport.from || from > view.viewport.to) continue;

            const first = view.lineBlockAt(from);
            // Live Preview shows something else here, such as a callout or a diagram
            if (typeof first.type === 'number' && first.type !== BlockType.Text) continue;
            // Folded away under a heading or list item
            if (first.from < from) continue;

            const { top } = first;
            const height = view.lineBlockAt(to).bottom - top;
            placements.push({ block, top: documentTop + top, left, width: content.width, height });
        }
        return placements;
    }

    private draw(placements: Placement[]): void {
        while (this.rails.length > placements.length) this.rails.pop()?.rail.remove();

        placements.forEach(({ block, top, left, width, height }, i) => {
            if (!this.rails[i]) {
                const created = createRail(this.layer.ownerDocument, () => {
                    const { doc } = this.view.state;
                    return readCode(this.rails[i].block, n => doc.line(n).text);
                });
                created.badge.tabIndex = -1;
                this.layer.appendChild(created.rail);
                this.rails[i] = { ...created, block };
            }
            const { rail, badge } = this.rails[i];
            this.rails[i].block = block;
            if (badge.textContent !== block.language) badge.textContent = block.language;
            Object.assign(rail.style, {
                top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px`,
            });
        });
    }
}

const editorBadges = ViewPlugin.fromClass(EditorBadges);
