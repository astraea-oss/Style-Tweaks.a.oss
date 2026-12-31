/** A fenced code block in a note's text. Line numbers start at 1. */
export interface CodeBlock {
    /** As typed in the fence, or empty if none was given. */
    language: string;
    /** The line with the opening fence. */
    firstLine: number;
    /** The closing fence, or the last line of code if the block was never closed. */
    lastLine: number;
    closed: boolean;
    /** What comes before the opening fence: indentation, quote marks or a list marker. */
    prefix: string;
}

const TAB_SIZE = 4;

// Quote marks, indentation and list markers, then perhaps a task's checkbox, then the fence
const OPENING = /^([\s>]*(?:(?:[-*+]|\d+[.)])\s+)*)(?:\[.\]\s+)?(`{3,}|~{3,})(.*)$/;
const CLOSING = /^ {0,3}(`{3,}|~{3,})\s*$/;
const LIST_MARKERS = /^\s*(?:(?:[-*+]|\d+[.)])(?:\s+|$))+/;
const INDENTED_CODE = /^(?: {4}| {0,3}\t)/;

// What ends a list item or quote, even without an empty line before it. As in Obsidian's own
// parser: a fence, a heading, a rule, a comment, and for quotes also a list, HTML or indented code.
const ENDS_LIST = /^\s*(?:```|~~~|#{1,6}(?:\s|$)|([-*_])(?: *\1){2,} *$|%%[^%]*$|(?:[-*+]|\d+[.)])(?:\s|$))/;
const ENDS_QUOTE = /^\s*(?:```|~~~|#{1,6}(?:\s|$)|([-*_])(?: *\1){2,} *$|%%[^%]*$|(?:[-*+]|1[.)])(?:\s|$)|<[a-z/!?])|^(?: {4}| {0,3}\t)\s*\S/i;

/** The language in a fence's info string: `ts` for both `ts {1,2}` and `ts{1,2}`. */
export function parseLanguage(info: string): string {
    return info.trim().match(/^[^\s{`]+/)?.[0] ?? '';
}

/** A block whose closing fence hasn't been found yet. */
interface OpenBlock {
    block: CodeBlock;
    fence: string;
    quotes: number;
    /** Where the text of the list item around the block starts, or 0 outside lists. */
    itemColumn: number;
    /** The last line that has text. */
    lastText: number;
    /** The list item ended before the block was closed. */
    leftList: boolean;
}

export function findCodeBlocks(lines: Iterable<string>): CodeBlock[] {
    const blocks: CodeBlock[] = [];
    let open: OpenBlock | null = null;
    let lineNumber = 0;
    let quotes = 0;
    /** Where the text of each list item around the current line starts, outermost first. */
    let itemColumns: number[] = [];

    const endEarly = ({ block, lastText }: OpenBlock) => { block.lastLine = lastText; };

    for (const line of lines) {
        lineNumber++;

        if (open) {
            const { found, text } = stripQuotes(line, open.quotes);
            const blank = !text.trim();
            if (found < open.quotes && (blank || ENDS_QUOTE.test(text))) {
                endEarly(open);
                open = null;
            } else {
                const closing = stripColumns(text, columnsOf(open.block.prefix)).text.match(CLOSING)?.[1];
                if (closing && closing[0] === open.fence[0] && closing.length >= open.fence.length) {
                    open.block.lastLine = lineNumber;
                    open.block.closed = true;
                    open = null;
                    continue;
                }
                if (!open.leftList && !blank && indentOf(text) < open.itemColumn) {
                    open.leftList = open.lastText < lineNumber - 1 || ENDS_LIST.test(text);
                }
                if (!open.leftList) {
                    open.block.lastLine = lineNumber;
                    if (!blank) open.lastText = lineNumber;
                    continue;
                }
                // The Editor shows the lines after the list item as code too, up to a closing fence.
                // Go along with that, unless another block starts first
            }
        }

        const { found, text } = stripQuotes(line, Infinity);
        if (found !== quotes) itemColumns = [];
        quotes = found;

        const markers = text.match(LIST_MARKERS)?.[0];
        if (markers) {
            const start = indentOf(markers);
            itemColumns = itemColumns.filter(column => column <= start);
            itemColumns.push(columnsOf(markers));
        } else if (/^\S/.test(text)) itemColumns = [];
        // Deep indentation means plain code, unless it continues a list item
        if (itemColumns.length === 0 && INDENTED_CODE.test(text)) continue;

        const opening = line.match(OPENING);
        if (!opening) continue;
        const [, prefix, fence, info] = opening;
        if (fence[0] === '`' && info.includes('`')) continue; // Inline code, not a fence

        if (open) endEarly(open);
        const block = { language: parseLanguage(info), firstLine: lineNumber, lastLine: lineNumber, closed: false, prefix };
        blocks.push(block);
        const column = columnsOf(prefix);
        open = {
            block, fence,
            quotes: prefix.split('>').length - 1,
            itemColumn: Math.max(0, ...itemColumns.filter(item => item <= column)),
            lastText: lineNumber,
            leftList: false,
        };
    }

    if (open?.leftList) endEarly(open);
    return blocks;
}

/** The code in a block, without the indentation and quote marks it has only because of where the block sits. */
export function readCode({ firstLine, lastLine, closed, prefix }: CodeBlock, readLine: (lineNumber: number) => string): string {
    const lines: string[] = [];
    for (let n = firstLine + 1; n <= lastLine; n++) {
        lines.push(stripQuotes(readLine(n), prefix.split('>').length - 1).text);
    }
    const column = columnsOf(prefix);
    const stripped = lines.map(line => stripColumns(line, column));
    // The item's text may start in the middle of a tab. If all lines have that tab, the closing
    // fence too, it is how the list was indented. If not, the rest of it sets a line of code apart.
    const listTabs = stripped.every(({ text, tabRest }) => tabRest > 0 || !text.trim());
    return stripped.slice(0, closed ? -1 : undefined)
        .map(({ text, tabRest }) => listTabs ? text : ' '.repeat(tabRest) + text)
        .join('\n');
}

/** Removes up to `count` quote marks, each with the space after it. */
function stripQuotes(line: string, count: number): { found: number; text: string } {
    let found = 0;
    for (; found < count; found++) {
        const mark = line.match(/^\s*> ?/);
        if (!mark) break;
        line = line.slice(mark[0].length);
    }
    return { found, text: line };
}

/** Removes indentation up to a column. `tabRest` is how far a tab reached past it. */
function stripColumns(text: string, column: number): { text: string; tabRest: number } {
    let at = 0;
    let i = 0;
    for (; at < column && (text[i] === ' ' || text[i] === '\t'); i++) {
        at += text[i] === '\t' ? TAB_SIZE - at % TAB_SIZE : 1;
    }
    return { text: text.slice(i), tabRest: Math.max(0, at - column) };
}

/** How many columns wide a text is, after its last quote mark. */
function columnsOf(prefix: string): number {
    const quote = prefix.lastIndexOf('>');
    const text = quote < 0 ? prefix : prefix.slice(quote + 1).replace(/^ /, '');
    let column = 0;
    for (const char of text) column += char === '\t' ? TAB_SIZE - column % TAB_SIZE : 1;
    return column;
}

function indentOf(text: string): number {
    return columnsOf(text.match(/^\s*/)?.[0] ?? '');
}
