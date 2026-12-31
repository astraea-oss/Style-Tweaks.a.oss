import type { Extension } from '@codemirror/state';
import { BlockType, EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { MarkdownView, Notice, Plugin } from 'obsidian';
import type { AstraeaSettings } from '../settings';
import { CodeBlock, findCodeBlocks, parseLanguage, stripPrefix } from './codeFences';

/**
 * Shows the language badge on code blocks in every view. Create it once while
 * the plugin loads, then call `update` whenever settings may have changed.
 *
 * In the editor, badges must never go inside CodeMirror's content element. It
 * reads added elements as typing and writes their text into the note.
 */
export class LanguageBadges {
    private shown = false;
    /** Obsidian keeps this array, so changing it in place turns the editor badges on and off. */
    private readonly editorExtensions: Extension[] = [];

    constructor(private readonly plugin: Plugin) {
        plugin.registerEditorExtension(this.editorExtensions);
        plugin.registerMarkdownPostProcessor((el) => {
            if (this.shown) addReadingBadges(el);
        });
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
            workspace.iterateAllLeaves(({ view }) => {
                if (!this.shown) removeReadingBadges(view.containerEl);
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
            await (doc.defaultView ?? window).navigator.clipboard.writeText(readCode());
            new Notice('Copied to your clipboard');
        } catch (err) {
            console.error('Failed to copy code:', err);
            new Notice('The code could not be copied.');
        }
    });

    rail.appendChild(badge);
    return { rail, badge };
}

// Reading View, and rendered notes inside other views

function addReadingBadges(el: HTMLElement): void {
    el.querySelectorAll<HTMLElement>('pre > code[class*="language-"]').forEach((code) => {
        const pre = code.parentElement as HTMLElement;
        const language = parseLanguage(code.className.match(/language-(\S+)/)?.[1] ?? '');
        if (!language || pre.querySelector('.astraea-badge-rail')) return;

        const { rail, badge } = createRail(pre.ownerDocument, () => (code.textContent ?? '').replace(/\n$/, ''));
        badge.textContent = language;
        pre.classList.add('astraea-has-badge');
        pre.appendChild(rail);
    });
}

function removeReadingBadges(el: HTMLElement): void {
    el.querySelectorAll('.astraea-has-badge').forEach((pre) => {
        pre.classList.remove('astraea-has-badge');
        pre.querySelector('.astraea-badge-rail')?.remove();
    });
}

// Source Mode and Live Preview

interface Placement { block: CodeBlock; top: number; left: number; width: number; height: number }

class EditorBadges {
    private readonly layer: HTMLElement;
    private blocks: CodeBlock[];
    private rails: { rail: HTMLElement; badge: HTMLElement; block: CodeBlock }[] = [];

    constructor(private readonly view: EditorView) {
        this.layer = view.dom.ownerDocument.createElement('div');
        this.layer.className = 'astraea-badge-layer';
        view.scrollDOM.appendChild(this.layer); // Beside the content element, not inside it
        this.blocks = this.findBlocks();
        this.place();
    }

    update(update: ViewUpdate): void {
        if (update.docChanged) this.blocks = this.findBlocks();
        if (update.docChanged || update.viewportChanged || update.geometryChanged) this.place();
    }

    destroy(): void {
        this.layer.remove();
    }

    private findBlocks(): CodeBlock[] {
        return findCodeBlocks(this.view.state.doc.iterLines()).filter(block => block.language);
    }

    private place(): void {
        this.view.requestMeasure({
            key: this,
            read: () => this.measure(),
            write: placements => this.draw(placements),
        });
    }

    private measure(): Placement[] {
        const { view } = this;
        const { doc } = view.state;
        const scroller = view.scrollDOM.getBoundingClientRect();
        const content = view.contentDOM.getBoundingClientRect();
        const documentTop = view.documentTop - scroller.top + view.scrollDOM.scrollTop;
        const left = content.left - scroller.left + view.scrollDOM.scrollLeft;

        const placements: Placement[] = [];
        for (const block of this.blocks) {
            if (block.lastLine > doc.lines) continue;
            const from = doc.line(block.firstLine).from;
            const to = doc.line(block.lastLine).from;
            if (to < view.viewport.from || from > view.viewport.to) continue;

            const first = view.lineBlockAt(from);
            // Live Preview shows something else here, such as a callout or a diagram
            if (typeof first.type === 'number' && first.type !== BlockType.Text) continue;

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
                const created = createRail(this.layer.ownerDocument, () => this.readCode(this.rails[i].block));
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

    private readCode({ firstLine, lastLine, closed, prefix }: CodeBlock): string {
        const { doc } = this.view.state;
        const lines: string[] = [];
        for (let n = firstLine + 1; n <= (closed ? lastLine - 1 : lastLine); n++) {
            lines.push(stripPrefix(doc.line(n).text, prefix));
        }
        return lines.join('\n');
    }
}

const editorBadges = ViewPlugin.fromClass(EditorBadges);
