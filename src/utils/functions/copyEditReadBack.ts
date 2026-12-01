import { escapeHtml } from './local';
import { linkHtmlFor } from './sessionExportHtml';

// KAN-1051. The text in Edit copied links, read back on Copy: each line is a link or text.
export type ReadBackLine =
  | { kind: 'link'; url: string; title: string; indent: string }
  | { kind: 'text'; text: string };

// An address: a scheme, "://", no spaces. What it counts is not what it links: linkHtmlFor
// links http(s) only, so a `javascript://` line pastes as text (KAN-1051).
const URL = String.raw`[a-z][a-z0-9+.-]*:\/\/\S+`;
// Links only: "URL | Title", split at the first " | "; a title cleared to nothing leaves "URL |".
const ADDRESS_AND_TITLE = new RegExp(
  String.raw`^\s*(${URL}) \|(?: (.*))?$`,
  'i'
);
// Either layout: a bare address, or With headings' "- URL" for a tab with no title.
const ADDRESS_ALONE = new RegExp(String.raw`^\s*(?:- )?(${URL})$`, 'i');
// With headings: "- Title", then the address indented on the next line.
const TITLE_LINE = /^\s*- (.+)$/;
const INDENTED_ADDRESS = new RegExp(String.raw`^\s+(${URL})$`, 'i');

// `line` is where the link starts: its leading spaces are kept, as a text line's are (KAN-1052).
const link = (url: string, title: string, line: string): ReadBackLine => ({
  kind: 'link',
  url,
  title: title.trim() ? title : url,
  indent: /^ */.exec(line)?.[0] ?? '',
});

/** Every line of `text`, in order, as a link or as text; blank lines are text. */
export function readBack(text: string): ReadBackLine[] {
  const lines = text.split(/\r?\n/).map((line) => line.trimEnd());
  const out: ReadBackLine[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const pair = ADDRESS_AND_TITLE.exec(line);
    if (pair) {
      out.push(link(pair[1], pair[2] ?? '', line));
      continue;
    }
    const title = TITLE_LINE.exec(line);
    const under = title && INDENTED_ADDRESS.exec(lines[i + 1] ?? '');
    if (title && under) {
      out.push(link(under[1], title[1], line));
      i += 1;
      continue;
    }
    const alone = ADDRESS_ALONE.exec(line);
    out.push(alone ? link(alone[1], '', line) : { kind: 'text', text: line });
  }
  return out;
}

export function countLinks(lines: readonly ReadBackLine[]): number {
  return lines.filter((line) => line.kind === 'link').length;
}

/** The rich copy: each link as the copy writes it, text escaped with its indent kept, `<br>` between. */
export function readBackHtml(lines: readonly ReadBackLine[]): string {
  return lines
    .map((line) =>
      line.kind === 'link'
        ? '&nbsp;'.repeat(line.indent.length) +
          linkHtmlFor(line.url, line.title)
        : escapeHtml(line.text).replace(/^ +/, (spaces) =>
            '&nbsp;'.repeat(spaces.length)
          )
    )
    .join('<br>');
}
