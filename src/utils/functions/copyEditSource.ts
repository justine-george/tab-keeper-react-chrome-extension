import type { TFunction } from 'i18next';

import type { tabData } from '../../redux/slices/tabContainerDataStateSlice';
import { formatGroupCounts, formatTabCount } from './local';
import { windowHeading } from './sessionExportHtml';
import { partitionTabsIntoRuns } from './tabGroups';
import {
  inShownOrder,
  type CopyLinksLayout,
  type CopySource,
} from './copySessionLinks';

// KAN-1051 H1. Edit copied links edits what was copied: a tab is named by its
// place in that copy, window then tab, so a rename or a removal survives any
// re-render of the copy.
export const tabKey = (windowIndex: number, tabIndex: number): string =>
  `${windowIndex}:${tabIndex}`;

export interface CopyEdits {
  removed: readonly string[];
  titles: Readonly<Record<string, string>>;
}

/**
 * The copy with `edits` applied. Each tab kept carries its key as its tabId;
 * a window left with no tabs is dropped, so the copy counts only what it
 * still holds.
 */
export function applyEdits(source: CopySource, edits: CopyEdits): CopySource {
  const removed = new Set(edits.removed);
  const edit = (tabs: readonly tabData[], windowIndex: number): tabData[] =>
    tabs.flatMap((tab, tabIndex) => {
      const key = tabKey(windowIndex, tabIndex);
      if (removed.has(key)) return [];
      const title = edits.titles[key];
      return [{ ...tab, tabId: key, title: title ?? tab.title }];
    });
  if (source.kind === 'scope') {
    return {
      kind: 'scope',
      scope: { ...source.scope, tabs: edit(source.scope.tabs, 0) },
    };
  }
  const windows = source.session.windows
    .map((window, index) => {
      const tabs = edit(window.tabs, index);
      return { ...window, tabs, tabCount: tabs.length };
    })
    .filter((window) => window.tabs.length > 0);
  return {
    kind: 'session',
    session: {
      ...source.session,
      windows,
      windowCount: windows.length,
      tabCount: windows.reduce((sum, window) => sum + window.tabs.length, 0),
    },
  };
}

// One line of the list: the copy's own headings, and its tabs. A heading's
// key is the same on every render, so a removal above it moves it rather than
// drawing it anew (KAN-1057): a window's id, a group's id within its window.
export type OutlineItem =
  | { kind: 'title'; text: string }
  | { kind: 'counts'; text: string }
  | { kind: 'window'; key: string; name: string; count: string }
  | { kind: 'group'; key: string; name: string; count: string }
  | { kind: 'tab'; key: string; tab: tabData; inGroup: boolean };

/**
 * What the list draws for an edited copy in `layout`: With headings, every
 * heading the copy writes, its counts taken from the tabs still there; Links
 * only, the tabs alone in the order the copy writes them.
 */
export function outlineOf(
  edited: CopySource,
  layout: CopyLinksLayout,
  t: TFunction,
  language: string
): OutlineItem[] {
  const tabItem = (tab: tabData, inGroup: boolean): OutlineItem => ({
    kind: 'tab',
    key: tab.tabId,
    tab,
    inGroup,
  });
  const runs = (
    tabs: readonly tabData[],
    groups: Parameters<typeof partitionTabsIntoRuns>[1],
    windowKey: string
  ): OutlineItem[] =>
    partitionTabsIntoRuns(tabs, groups).flatMap((run) =>
      run.kind === 'ungrouped'
        ? run.tabs.map((tab) => tabItem(tab, false))
        : [
            {
              kind: 'group' as const,
              key: `${windowKey}/${run.group.groupId}`,
              name: run.group.title.trim(),
              count: formatTabCount(run.tabs.length, t),
            },
            ...run.tabs.map((tab) => tabItem(tab, true)),
          ]
    );

  // No tab left, nothing to show: the copy writes no headings over nothing.
  const left =
    edited.kind === 'scope'
      ? edited.scope.tabs.length
      : edited.session.windows.reduce((sum, w) => sum + w.tabs.length, 0);
  if (left === 0) return [];
  if (edited.kind === 'scope') {
    const { scope } = edited;
    if (layout === 'links-only')
      return inShownOrder(scope.tabs, scope.groups).map((tab) =>
        tabItem(tab, false)
      );
    return [
      { kind: 'title', text: scope.heading },
      { kind: 'counts', text: formatTabCount(scope.tabs.length, t) },
      ...runs(scope.tabs, scope.groups, 'scope'),
    ];
  }
  const { session } = edited;
  if (layout === 'links-only')
    return session.windows.flatMap((window) =>
      inShownOrder(window.tabs, window.chromeTabGroups).map((tab) =>
        tabItem(tab, false)
      )
    );
  const tabs = session.windows.reduce((sum, w) => sum + w.tabs.length, 0);
  return [
    { kind: 'title', text: session.title },
    {
      kind: 'counts',
      text: formatGroupCounts(session.windows.length, tabs, false, t),
    },
    ...session.windows.flatMap((window, index) => [
      {
        kind: 'window' as const,
        key: window.windowId,
        name: windowHeading(
          t('WindowNumbered', { number: index + 1 }).toLocaleUpperCase(
            language
          ),
          window.title
        ),
        count: formatTabCount(window.tabs.length, t),
      },
      ...runs(window.tabs, window.chromeTabGroups, window.windowId),
    ]),
  ];
}
