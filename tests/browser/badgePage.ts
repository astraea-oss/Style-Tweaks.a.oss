import { EditorView, Decoration } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { addLangBadges } from '../../src/Features/codeBlockBadge';

const note = 'intro\n\n```ts\nlet a = 1;\n```\n\nend';
const root = document.body.appendChild(document.createElement('div'));
root.className = 'markdown-source-view mod-cm6';

const fence = Decoration.line({ class: 'HyperMD-codeblock HyperMD-codeblock-begin' });
const view = new EditorView({
    parent: root,
    state: EditorState.create({
        doc: note,
        extensions: EditorView.decorations.of(Decoration.set(fence.range(note.indexOf('```ts')))),
    }),
});

Object.assign(window, { note, view, addLangBadges });
