import { expect, it } from 'vitest';
import { findCodeBlocks, readCode } from '../src/Features/codeFences';

const find = (text: string) => findCodeBlocks(text.split('\n'))
    .map(b => [b.language, b.firstLine, b.lastLine, b.closed]);

it.each([
    ['plain', '```ts\na\n```', [['ts', 1, 3, true]]],
    ['info after the language', '```ts {1,2}\n```\n```js{3}\n```', [['ts', 1, 2, true], ['js', 3, 4, true]]],
    ['tildes and spaces', '~~~ rust\n```\n~~~', [['rust', 1, 3, true]]],
    ['longer fences', '````md\n```ts\n```\n````', [['md', 1, 4, true]]],
    ['indented in a list', '- ```ts\n  a\n  ```', [['ts', 1, 3, true]]],
    ['no language', '```\na\n```', [['', 1, 3, true]]],
    ['never closed', '```ts\na\nb', [['ts', 1, 3, false]]],
    // Like Obsidian, which counts a line that lost its quote mark or indentation as part of the block,
    // unless it follows an empty line or starts something new
    ['a quote that ends early', '> ```ts\n> a\nout\n```js\n```', [['ts', 1, 3, false], ['js', 4, 5, true]]],
    ['a quote ended by an empty line', '> ```ts\n> a\n\n> b', [['ts', 1, 2, false]]],
    ['an inner quote that ends', '> > ```ts\n> > a\n>\n> ```js\n> b\n> ```', [['ts', 1, 2, false], ['js', 4, 6, true]]],
    ['an inner quote ended by a fence', '> > ```ts\n> > a\n> ```js\n> b\n> ```', [['ts', 1, 2, false], ['js', 3, 5, true]]],
    ['a quote ended by indented code', '> ```ts\n> a\n    b\nc', [['ts', 1, 2, false]]],
    ['a list that ends', '- ```ts\n  a\nout\n\n```js\nb\n```', [['ts', 1, 3, false], ['js', 5, 7, true]]],
    ['a list item followed by another', '- ```ts\n  a\n- ```js\n  b\n  ```', [['ts', 1, 2, false], ['js', 3, 5, true]]],
    ['an inner list item that ends', '- a\n  - ```ts\n    b\n\n  text\n\n  ```js\n  c\n  ```', [['ts', 2, 3, false], ['js', 7, 9, true]]],
    ['a list item ended by a heading', '- ```ts\n  a\n# b\nc', [['ts', 1, 2, false]]],
    ['a list in a quote that ends', '> - ```ts\n>   a\n>\n> ```js\n> b\n> ```', [['ts', 1, 2, false], ['js', 4, 6, true]]],
    ['a block under a list item that ends', '- a\n\n  ```ts\n  b\n\nc\n\n```js\n```', [['ts', 3, 4, false], ['js', 8, 9, true]]],
    // The Editor shows these as one block
    ['a list with too little indentation', '1. ```ts\n  a\n\n  b\n  ```\n```js\n```', [['ts', 1, 5, true], ['js', 6, 7, true]]],
    ['a list closed at the margin', '- ```ts\n  a\n```\n```js\n```', [['ts', 1, 3, true], ['js', 4, 5, true]]],
    ['a quoted fence shown inside a block', '```md\n> ```\n    ```\n```\n```ts\n```', [['md', 1, 4, true], ['ts', 5, 6, true]]],
    ['indented code that looks like a fence', 'text\n\n    ```ts\n    ```', []],
    ['deeper in a list', '- a\n    - b\n\n      ```ts\n      ```', [['ts', 4, 5, true]]],
    ['a task', '- [ ] ```ts\n  a\n  ```', [['ts', 1, 3, true]]],
    ['inline code', '```not a fence```', []],
])('finds blocks: %s', (_, text, expected) => {
    expect(find(text)).toEqual(expected);
});

it.each([
    ['outside lists and quotes', '```ts\n  a\n```', '  a'],
    ['in a quote', '> ```ts\n>   a\n> ```', '  a'],
    ['in an inner quote', '> > ```ts\n> > a\n> > ```', 'a'],
    ['in a list', '- ```ts\n    a\n  ```', '  a'],
    ['in a tab-indented list', '- ```py\n\ta:\n\t\tb\n\t```', 'a:\n\tb'],
    ['in a tab-indented inner list', '- a\n\t- ```py\n\t\ta:\n\t\t\tb\n\t\t```', 'a:\n\tb'],
    ['with an empty line in a tab-indented list', '- ```py\n\ta:\n\n\t\tb\n\t```', 'a:\n\n\tb'],
    ['after a marker followed by a tab', '-\t```py\n\ta:\n\t\tb\n\t```', 'a:\n\tb'],
    ['where a tab is only partly list indentation', '- ```py\n  a:\n\tb\n  ```', 'a:\n  b'],
    ['where only the closing fence shows that a tab is partly code', '- ```make\n\ta\n  ```', '  a'],
    ['of a block that was never closed', '- ```ts\n  a\nb\n\nc', 'a\nb'],
])('reads the code %s', (_, text, expected) => {
    const lines = text.split('\n');
    expect(readCode(findCodeBlocks(lines)[0], n => lines[n - 1])).toBe(expected);
});
