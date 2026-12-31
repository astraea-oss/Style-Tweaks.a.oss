import { Compartment, EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import StyleTweaks from '../../src/main';
import { MarkdownView, notices, Plugin } from './fakeObsidian';

const longCode = Array.from({ length: 300 }, (_, i) => `line ${i};`).join('\n');
const callout = '> [!note]\n> ```css\n> a\n> ```';
const query = '```query\ntag\n```';
const note = `intro\n\n\`\`\`ts\n${longCode}\n\`\`\`\n\n${callout}\n\n- ~~~python\n  b = 1\n    c\n  ~~~\n\n> ~~~ruby\n> d\n>   e\n> ~~~\n\n# Heading\n\`\`\`go\n\`\`\`\n\nend\n\n${query}\n`;

document.body.innerHTML = `
    <style>
        body { margin: 0 } #reading { height: 280px; overflow-y: auto; position: relative }
        .cm-editor { height: 280px } .cm-scroller { overflow-y: auto }
        .cm-sizer, .cm-contentContainer { display: flex; align-items: stretch } .cm-sizer { flex-direction: column; width: 100% }
        .cm-content { flex: 1 } .callout { overflow: hidden } .callout-content { overflow-x: auto }
        .markdown-rendered pre { overflow-x: auto } .copy-code-button { display: block; position: absolute }
        /* Obsidian's own values: the code is smaller than the block around it, so lines are spaced by the block */
        .markdown-rendered { font: 16px/1.5 sans-serif }
        .markdown-rendered pre { padding: 12px 16px; min-height: 38px; background: #eee; white-space: pre-wrap }
        .markdown-rendered pre code { font-size: 0.875em; font-family: monospace }
        code[class*=language-] { line-height: 1.5; white-space: pre-wrap; word-wrap: break-word }
    </style>
    <div class="markdown-source-view mod-cm6" id="editor"></div>
    <div class="markdown-preview-view markdown-rendered" id="reading"></div>`;

const app: any = { postProcessors: [], editorExtensions: [] };
// Like Obsidian, runs lower sort orders first
const process = (el: HTMLElement) => [...app.postProcessors]
    .sort((a: any, b: any) => a.sortOrder - b.sortOrder)
    .forEach(({ run }: any) => run(el));

// Live Preview draws callouts itself, in place of their lines, and hides folded lines.
// Like Obsidian 1.16.2, it draws each callout once and reuses that element until its text
// changes, also after it scrolled out of the page.
class Callout extends WidgetType {
    private el?: HTMLElement;
    toDOM() {
        if (this.el) return this.el;
        this.el = document.createElement('section');
        this.el.className = 'markdown-rendered';
        this.el.innerHTML = '<pre><code class="language-css">a</code><button class="copy-code-button"></button></pre>';
        process(this.el);
        return this.el;
    }
}
const drawnCallout = new Callout();
// Blocks such as queries and diagrams are drawn without post processors
class Query extends WidgetType {
    toDOM() {
        const el = document.createElement('div');
        el.className = 'cm-preview-code-block';
        el.innerHTML = '<pre><code class="language-query">tag</code></pre>';
        return el;
    }
}
const calloutAt = note.indexOf(callout);
const setFolded = StateEffect.define<{ fold: boolean }>();
const queryAt = note.indexOf(query);
const drawn = (fold: boolean): DecorationSet => Decoration.set([
    Decoration.replace({ widget: drawnCallout, block: true }).range(calloutAt, calloutAt + callout.length),
    fold ? Decoration.replace({}).range(note.indexOf('# Heading') + 9, note.length)
        : Decoration.replace({ widget: new Query(), block: true }).range(queryAt, queryAt + query.length),
]);
const drawnField = StateField.define<DecorationSet>({
    create: () => drawn(false),
    update: (value, tr) => {
        const effect = tr.effects.find(e => e.is(setFolded));
        return effect ? drawn(effect.value.fold) : value.map(tr.changes);
    },
    provide: field => EditorView.decorations.from(field),
});

const slot = new Compartment();
const view = new EditorView({
    parent: document.querySelector('#editor')!,
    state: EditorState.create({ doc: note, extensions: [slot.of([]), drawnField] }),
});

// Obsidian wraps the content like this after creating the editor
const sizer = document.createElement('div');
sizer.className = 'cm-sizer';
sizer.innerHTML = '<div id="properties" style="height: 20px"></div><div class="cm-contentContainer"></div>';
view.scrollDOM.append(sizer);
sizer.querySelector('.cm-contentContainer')!.append(view.contentDOM);
sizer.insertAdjacentHTML('beforeend', '<span class="code-block-flair">ts</span><span class="code-block-flair"><svg></svg></span>');

const reading = document.querySelector<HTMLElement>('#reading')!;
const renderReading = () => {
    const block = `<pre><code class="language-ts">${longCode}\n</code><button class="copy-code-button"></button></pre>`;
    reading.innerHTML = `<p>intro</p>${block}<pre><code>x</code></pre>
        <div class="callout"><div class="callout-content">${block}</div></div><div style="height: 400px"></div>`;
    process(reading);
};
renderReading();

app.workspace = {
    onLayoutReady: (run: () => void) => run(),
    updateOptions: () => view.dispatch({ effects: slot.reconfigure([...app.editorExtensions] as Extension[]) }),
    iterateAllLeaves: (run: (leaf: unknown) => void) => run({ view: new MarkdownView(document.body, renderReading) }),
};

const copied: string[] = [];
/** The class of each code block that another plugin was given. */
const foundBlocks: string[] = [];
Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { if ((window as any).refuseCopy) throw new Error('refused'); copied.push(text); } } });

let plugin = new (StyleTweaks as any)(app, null);
const loaded = plugin.onload();

Object.assign(window, {
    note, view, copied, notices, longCode, foundBlocks,
    fold: () => view.dispatch({ effects: setFolded.of({ fold: true }) }),
    async update(changes: object) {
        await loaded;
        Object.assign(plugin.settings, changes);
        await plugin.saveSettings();
    },
    calloutAt, calloutEnd: calloutAt + callout.length,
    unload: () => plugin.unload(),
    /** Starts Obsidian again with other saved settings. */
    async restart(data: unknown) {
        await loaded;
        plugin.unload();
        plugin = new (StyleTweaks as any)(app, data);
        await plugin.onload();
    },
    /** Shows more rendered Markdown at the end of Reading View. */
    render(html: string) {
        const el = document.createElement('div');
        el.id = 'rendered';
        el.innerHTML = html;
        reading.append(el);
        process(el);
    },
    /** Another plugin, loaded later, that draws `ts` blocks as something else, perhaps after a delay. */
    addDiagramPlugin(delay?: number) {
        new Plugin(app, null).registerMarkdownPostProcessor((el) => {
            el.querySelectorAll('code.language-ts').forEach((code) => {
                foundBlocks.push(code.parentElement!.className);
                const draw = () => code.parentElement!.replaceWith(document.createElement('figure'));
                if (delay === undefined) draw();
                else setTimeout(draw, delay);
            });
        });
    },
});
