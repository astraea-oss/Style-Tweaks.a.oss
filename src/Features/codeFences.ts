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

// Quote marks, indentation and list markers, then perhaps a task's checkbox, then the fence
const OPENING = /^([\s>]*(?:(?:[-*+]|\d+[.)])\s+)*)(?:\[.\]\s+)?(`{3,}|~{3,})(.*)$/;
const CLOSING = /^ {0,3}(`{3,}|~{3,})\s*$/;
const LIST_ITEM = /^[\s>]*(?:[-*+]|\d+[.)])\s/;
const INDENTED_CODE = /^(?: {4}| {0,3}\t)/;

/** The language in a fence's info string: `ts` for both `ts {1,2}` and `ts{1,2}`. */
export function parseLanguage(info: string): string {
    return info.trim().match(/^[^\s{`]+/)?.[0] ?? '';
}

export function findCodeBlocks(lines: Iterable<string>): CodeBlock[] {
    const blocks: CodeBlock[] = [];
    let open: { block: CodeBlock; fence: string } | null = null;
    let number = 0;
    let inList = false;

    for (const line of lines) {
        number++;

        if (open) {
            // A block inside a quote ends where the quote does
            const leftQuote = open.block.prefix.includes('>') && !/^\s*>/.test(line);
            if (!leftQuote) {
                open.block.lastLine = number;
                const closing = stripPrefix(line, open.block.prefix).match(CLOSING)?.[1];
                if (closing && closing[0] === open.fence[0] && closing.length >= open.fence.length) {
                    open.block.closed = true;
                    open = null;
                }
                continue;
            }
            open = null;
        }

        if (LIST_ITEM.test(line)) inList = true;
        else if (/^\S/.test(line)) inList = false;
        // Deep indentation means plain code, unless it continues a list item
        if (!inList && INDENTED_CODE.test(line)) continue;

        const opening = line.match(OPENING);
        if (!opening) continue;
        const [, prefix, fence, info] = opening;
        if (fence[0] === '`' && info.includes('`')) continue; // Inline code, not a fence

        const block = { language: parseLanguage(info), firstLine: number, lastLine: number, closed: false, prefix };
        blocks.push(block);
        open = { block, fence };
    }

    return blocks;
}

/** Removes the indentation and quote marks a line of code has only because of where its block sits. */
export function stripPrefix(line: string, prefix: string): string {
    const quotes = prefix.split('>').length - 1;
    let indent = prefix.slice(prefix.lastIndexOf('>') + 1).length;

    for (let i = 0; i < quotes; i++) line = line.replace(/^\s*>/, '');
    if (quotes > 0) {
        line = line.replace(/^ /, '');
        indent = Math.max(0, indent - 1);
    }
    return line.replace(new RegExp(`^\\s{0,${indent}}`), '');
}
