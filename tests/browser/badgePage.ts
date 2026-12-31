import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { buildCSS } from '../../src/Features/_css';
import { LanguageBadges } from '../../src/Features/languageBadge';
import { DEFAULT_SETTINGS } from '../../src/settings';
import { MarkdownView, notices } from './fakeObsidian';

const longCode = Array.from({ length: 300 }, (_, i) => `line ${i};`).join('\n');
const callout = '> [!note]\n> ```css\n> a\n> ```';
const note = `intro\n\n\`\`\`ts\n${longCode}\n\`\`\`\n\n${callout}\n\n- ~~~python\n  b = 1\n    c\n  ~~~\n\nend`;

document.body.innerHTML = `
    <style id="plugin"></style>
    <style>body { margin: 0 } .cm-editor, #reading { height: 280px; overflow-y: auto } .cm-scroller { overflow-y: auto }</style>
    <div class="markdown-source-view mod-cm6" id="editor"></div>
    <div class="markdown-preview-view" id="reading" style="position: relative"></div>`;

// Live Preview draws callouts itself, in place of their lines
class Callout extends WidgetType { toDOM() { return document.createElement('section'); } }
const calloutAt = note.indexOf(callout);
const drawnCallout = EditorView.decorations.of(Decoration.set(
    Decoration.replace({ widget: new Callout(), block: true }).range(calloutAt, calloutAt + callout.length)));

let pluginExtensions: Extension[] = [];
const slot = new Compartment();
const view = new EditorView({
    parent: document.querySelector('#editor')!,
    state: EditorState.create({ doc: note, extensions: [slot.of([]), drawnCallout] }),
});

const processors: ((el: HTMLElement) => void)[] = [];
const reading = document.querySelector<HTMLElement>('#reading')!;
const renderReading = () => {
    reading.innerHTML = `<p>intro</p><pre><code class="language-ts">${longCode}\n</code><button class="copy-code-button"></button></pre><pre><code>x</code></pre><div style="height: 400px"></div>`;
    processors.forEach(run => run(reading));
};

const unload: (() => void)[] = [];
const badges = new LanguageBadges({
    register: (run: () => void) => unload.push(run),
    registerEditorExtension: (extension: Extension[]) => { pluginExtensions = extension; },
    registerMarkdownPostProcessor: (run: (el: HTMLElement) => void) => processors.push(run),
    app: {
        workspace: {
            onLayoutReady: (run: () => void) => run(),
            updateOptions: () => view.dispatch({ effects: slot.reconfigure([...pluginExtensions]) }),
            iterateAllLeaves: (run: (leaf: unknown) => void) => run({ view: new MarkdownView(document.body, renderReading) }),
        },
    },
} as any);
renderReading();

const copied: string[] = [];
Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { copied.push(text); } } });

Object.assign(window, {
    note, view, copied, notices, longCode,
    update(changes: object) {
        const settings = { ...DEFAULT_SETTINGS, ...changes };
        document.querySelector('#plugin')!.textContent = settings.pluginEnabled ? buildCSS(settings) : '';
        badges.update(settings);
    },
    unload: () => unload.forEach(run => run()),
});
