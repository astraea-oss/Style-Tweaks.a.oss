import { expect, it } from 'vitest';
import { findCodeBlocks, stripPrefix } from '../src/Features/codeFences';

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
    ['a quote that ends early', '> ```ts\n> a\nout\n```js\n```', [['ts', 1, 2, false], ['js', 4, 5, true]]],
    ['a quoted fence shown inside a block', '```md\n> ```\n    ```\n```\n```ts\n```', [['md', 1, 4, true], ['ts', 5, 6, true]]],
    ['indented code that looks like a fence', 'text\n\n    ```ts\n    ```', []],
    ['deeper in a list', '- a\n    - b\n\n      ```ts\n      ```', [['ts', 4, 5, true]]],
    ['a task', '- [ ] ```ts\n  a\n  ```', [['ts', 1, 3, true]]],
    ['inline code', '```not a fence```', []],
])('finds blocks: %s', (_, text, expected) => {
    expect(find(text)).toEqual(expected);
});

it.each([
    ['  a', '', '  a'],
    ['    a', '  ', '  a'],
    ['>   a', '> ', '  a'],
    ['> > a', '> > ', 'a'],
    ['    a', '- ', '  a'],
])('strips %j placed after %j', (line, prefix, expected) => {
    expect(stripPrefix(line, prefix)).toBe(expected);
});
