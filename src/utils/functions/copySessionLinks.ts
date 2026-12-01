import type {
  tabContainerData,
  tabData,
} from '../../redux/slices/tabContainerDataStateSlice';
import type { TFunction } from 'i18next';

import { formatGroupCounts, formatTabCount } from './local';
import {
  linksOnlyHtml,
  linksOnlyList,
  scopeToLinkHtml,
  scopeToLinkList,
  sessionToLinkHtml,
  sessionToLinkList,
  type LinkListStrings,
  type LinkScope,
} from './sessionExportHtml';
import { partitionTabsIntoRuns, type chromeTabGroupData } from './tabGroups';
import { countLinks, readBack, readBackHtml } from './copyEditReadBack';

// KAN-859. What every Copy links button pastes; Settings › Sessions picks it.
export type CopyLinksLayout = 'links-only' | 'with-headings';

// KAN-1051. What a copy was made from: a session, or one window's or group's scope.
export type CopySource =
  | { kind: 'session'; session: tabContainerData }
  | { kind: 'scope'; scope: LinkScope };

// What a copy put on the clipboard: its link count, its plain text, and what
// it was made from in which layout, for the toast's Edit (KAN-1051).
export interface CopiedLinks {
  count: number;
  plain: string;
  layout: CopyLinksLayout;
  source: CopySource;
}

// KAN-859. The order the panes draw: a group at its first member, the rest pulled up to it.
export function inShownOrder(
  tabs: readonly tabData[],
  groups: readonly chromeTabGroupData[] | undefined
): tabData[] {
  return partitionTabsIntoRuns(tabs, groups).flatMap((run) => run.tabs);
}

/**
 * Puts a session's links on the clipboard: a rich list for editors that read
 * HTML, and a plain layout for everything else. The app pasted into picks one.
 *
 * ONE definition, because there are two places to copy from (KAN-209): the
 * export page's toolbar and the session's own menu in the popup. Those are the
 * same promise made twice, and two implementations of it would drift -- the
 * label a window gets, the counts line, which failures fall back to plain text.
 * Whatever this does, both places do.
 *
 * Copies `session` VERBATIM. It does not tidy, and the caller must hand over
 * the session it actually wants on the clipboard.
 *
 * That is a deliberate refusal, not an omission (KAN-210). Tidying here would
 * be safe for the menu and wrong for the export page: `applyExportEdits`
 * renames tab titles, so a second tidy pass would run dropNotificationCount
 * over the user's OWN words -- rename a tab to "(3) Meeting notes" and Copy
 * would quietly strip the prefix while the saved file kept it, which is the
 * same disagreement between two outputs that this ticket exists to remove.
 *
 * So each caller prepares its session and the difference between them is
 * visible at the call site:
 *
 *   the export page  applyExportEdits(tidySessionForExport(s), edits)
 *   the session menu tidySessionForExport(s)
 *
 * Both are tidied. Only the export page applies edits, because only it has a
 * preview to respect. KAN-210 was this function shipping while the menu passed
 * a raw session, so the shortcut gave the worse of two answers.
 *
 * `t` and `language` are passed in because nothing outside the component tree
 * has a `t` to call -- the same division of labour the toast messages keep.
 * `layout` comes from the caller's store the same way (KAN-859).
 *
 * Resolves with the number of links copied (KAN-401), and the plain text
 * written (KAN-1051), once something is on the clipboard. A refused rich write is not a failure the user needs to hear
 * about: the plain list is a complete answer, and it is what most targets
 * would have taken anyway.
 *
 * Resolves null when both the rich and the plain write were refused, and never
 * rejects (KAN-713), as copyTabLink does.
 */
export async function copySessionLinks(
  session: tabContainerData,
  t: TFunction,
  language: string,
  layout: CopyLinksLayout
): Promise<CopiedLinks | null> {
  const source: CopySource = { kind: 'session', session };
  const { html, plain, count } = linkTexts(source, layout, t, language);
  return (await writeLinks(html, plain))
    ? { count, plain, layout, source }
    : null;
}

/**
 * KAN-1051. A copy's rich and plain text and its link count, in `layout`:
 * what Copy all links writes, and what Edit copied links writes for the same
 * source, so the two agree by construction.
 */
export function linkTexts(
  source: CopySource,
  layout: CopyLinksLayout,
  t: TFunction,
  language: string
): { html: string; plain: string; count: number } {
  const tabCountLabel = (count: number) => formatTabCount(count, t);
  if (source.kind === 'scope') {
    const { scope } = source;
    const count = scope.tabs.length;
    if (layout === 'links-only') {
      const shown = inShownOrder(scope.tabs, scope.groups);
      return { html: linksOnlyHtml(shown), plain: linksOnlyList(shown), count };
    }
    const strings = { tabCountLabel };
    return {
      html: scopeToLinkHtml(scope, strings),
      plain: scopeToLinkList(scope, strings),
      count,
    };
  }
  const { session } = source;
  const count = session.windows.reduce(
    (sum, window) => sum + window.tabs.length,
    0
  );
  if (layout === 'links-only') {
    const tabs = session.windows.flatMap((window) =>
      inShownOrder(window.tabs, window.chromeTabGroups)
    );
    return { html: linksOnlyHtml(tabs), plain: linksOnlyList(tabs), count };
  }
  const strings: LinkListStrings = {
    windowNumbered: (number: number) => t('WindowNumbered', { number }),
    tabCountLabel,
    // DERIVED from the session being copied, not read off its stored
    // windowCount/tabCount (KAN-210). The line describes this copy, so it is
    // counted from this copy.
    //
    // It also makes the two callers agree by construction. applyExportEdits
    // recomputes both fields as it walks, so the export page's session always
    // carried derived counts; tidySessionForExport does not, so the menu's
    // carried whatever was stored. They matched only while the stored numbers
    // were accurate, and a session whose counts had drifted would have printed
    // an honest line from one button and a false one from the other.
    countsLabel: formatGroupCounts(session.windows.length, count, false, t),
    locale: language,
  };
  return {
    html: sessionToLinkHtml(session, strings),
    plain: sessionToLinkList(session, strings),
    count,
  };
}

/**
 * One window's or one group's links (KAN-783), with copySessionLinks's
 * promise: the link count and plain text once something is on the clipboard, null when both
 * writes were refused, never a rejection. Copies `scope` as given; the scope
 * builders tidy it. `layout` comes from the caller's store (KAN-859).
 */
export async function copyScopeLinks(
  scope: LinkScope,
  t: TFunction,
  layout: CopyLinksLayout
): Promise<CopiedLinks | null> {
  const source: CopySource = { kind: 'scope', scope };
  // A scope's text names no window and counts no windows: no locale is read.
  const { html, plain, count } = linkTexts(source, layout, t, '');
  return (await writeLinks(html, plain))
    ? { count, plain, layout, source }
    : null;
}

/**
 * KAN-1051. The text from Edit copied links: its links rich again, the rest as
 * text, and the plain text exactly as typed. Resolves its link count, or null
 * when both writes were refused; never rejects.
 */
export async function copyEditedText(text: string): Promise<number | null> {
  const lines = readBack(text);
  return (await writeLinks(readBackHtml(lines), text))
    ? countLinks(lines)
    : null;
}

// The rich list, else the plain one; false only when both were refused.
export async function writeLinks(
  html: string,
  plain: string
): Promise<boolean> {
  if (await writeRich(html, plain)) return true;
  // KAN-713. A refused plain write is the one failure left; report it, don't throw.
  try {
    await navigator.clipboard.writeText(plain);
    return true;
  } catch {
    return false;
  }
}

/**
 * The rich write, and whether it landed.
 *
 * False rather than throwing, for both of the ways it can fail: a browser with
 * no `ClipboardItem` at all, and a `write` the page is not allowed to make.
 * The caller answers both the same way -- copy the plain text -- so telling
 * them apart would buy nothing.
 *
 * The one thing that must never happen here is a silent return: the clipboard
 * gives no feedback of its own, so a caught exception with no fallback copies
 * nothing and looks exactly like success.
 */
async function writeRich(html: string, plain: string): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined') return false;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}
