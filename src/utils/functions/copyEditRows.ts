import type { CopyLinksLayout } from './copySessionLinks';
import { readBack } from './copyEditReadBack';

// KAN-1051 C2. A row of the list editor: a link (its title editable), or a note (any other line).
// `indent` keeps a With headings group's tabs under their heading.
export type EditRow =
  | { id: number; kind: 'link'; url: string; title: string; indent: string }
  | { id: number; kind: 'note'; text: string };

/** The copied text as rows, one per read-back line; trailing blank lines are dropped. */
export function rowsFromText(text: string): EditRow[] {
  const rows: EditRow[] = readBack(text).map((line, id) =>
    line.kind === 'link'
      ? {
          id,
          kind: 'link',
          url: line.url,
          title: line.title,
          indent: line.indent,
        }
      : { id, kind: 'note', text: line.text }
  );
  while (rows.length > 0) {
    const last = rows[rows.length - 1];
    if (last.kind !== 'note' || last.text.trim() !== '') break;
    rows.pop();
  }
  return rows;
}

/**
 * The rows as the copy's plain text, each link written the way its layout
 * writes one; a title cleared to nothing (or the address itself) writes the
 * address alone, as the copy does for a tab with no title.
 */
export function rowsToText(
  rows: readonly EditRow[],
  layout: CopyLinksLayout
): string {
  return rows
    .map((row) => {
      if (row.kind === 'note') return row.text;
      const bare = row.title.trim() === '' || row.title === row.url;
      const at = row.indent;
      if (layout === 'links-only') {
        return bare ? `${at}${row.url}` : `${at}${row.url} | ${row.title}`;
      }
      return bare
        ? `${at}- ${row.url}`
        : `${at}- ${row.title}\n${at}  ${row.url}`;
    })
    .join('\n');
}

/** `rows` with the row at `from` moved to `to`, clamped into the list. */
export function moveRow(
  rows: readonly EditRow[],
  from: number,
  to: number
): EditRow[] {
  const next = [...rows];
  const [row] = next.splice(from, 1);
  if (row === undefined) return next;
  next.splice(Math.max(0, Math.min(next.length, to)), 0, row);
  return next;
}
