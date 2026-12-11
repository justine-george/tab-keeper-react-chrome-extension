import { describe, expect, it, test } from 'vitest';

import { SettingsCategory } from '../../../redux/slices/settingsCategoryStateSlice';
import { WHATS_NEW, WhatsNewRelease } from '../../../utils/constants/whatsNew';
import {
  parseVersion,
  releasesToShow,
  settingsPageOf,
  anyHoldsReviewAsk,
} from '../../../utils/functions/whatsNew';

const entry = (key: string) => ({
  titleKey: `${key}Title`,
  bodyKey: `${key}Body`,
  holdsReviewAsk: false,
});

const A: WhatsNewRelease = { version: '2.3.0', entries: [entry('A')] };
const B: WhatsNewRelease = {
  version: '2.2.0',
  fixesOnly: true,
  entries: [entry('B')],
};
const C: WhatsNewRelease = { version: '2.1.0', entries: [entry('C')] };
const D: WhatsNewRelease = {
  version: '2.0.2',
  fixesOnly: true,
  entries: [entry('D')],
};

const versions = (
  since: unknown,
  installed: string,
  list: readonly WhatsNewRelease[]
) => releasesToShow(since, installed, list).map((r) => r.version);

describe('releasesToShow', () => {
  test('since 2.0.1, installed 2.1.0: shows 2.1.0', () => {
    expect(versions('2.0.1', '2.1.0', [C])).toEqual(['2.1.0']);
  });

  const next: WhatsNewRelease = {
    version: 'next',
    ships: '2.1.0',
    entries: [entry('N')],
  };

  test("'next' reads as the installed version", () => {
    expect(versions('2.0.1', '2.0.9', [next])).toEqual(['2.0.9']);
    expect(versions('2.0.1', '2.1.0', [next])).toEqual(['2.1.0']);
  });

  // Review: a release cut without renaming 'next' must not show it again on the next update.
  test("a 'next' left unrenamed reads no later than the version it ships as", () => {
    expect(versions('2.0.1', '2.1.1', [next])).toEqual(['2.1.0']);
    expect(versions('2.1.0', '2.1.1', [next])).toEqual([]);
  });

  test('a fixes-only release alone shows nothing', () => {
    expect(versions('2.1.0', '2.2.0', [B, C])).toEqual([]);
  });

  test('a fixes-only release between two main ones is grouped', () => {
    const shown = releasesToShow('2.0.1', '2.3.0', [A, B, C]);
    expect(shown.map((r) => r.version)).toEqual(['2.3.0', '2.2.0', '2.1.0']);
    expect(shown.map((r) => r.fixesOnly)).toEqual([false, true, false]);
  });

  test('fixes-only releases at either end show once one opens it', () => {
    expect(versions('2.0.1', '2.3.0', [A, B, C, D])).toEqual([
      '2.3.0',
      '2.2.0',
      '2.1.0',
      '2.0.2',
    ]);
    expect(versions('2.0.1', '2.2.0', [B, C])).toEqual(['2.2.0', '2.1.0']);
  });

  test('nothing newer than the installed version', () => {
    expect(versions('2.0.1', '2.2.0', [A, B, C])).toEqual(['2.2.0', '2.1.0']);
  });

  test('the same version shows nothing', () => {
    expect(versions('2.1.0', '2.1.0', [C])).toEqual([]);
  });

  test('a downgrade shows nothing', () => {
    expect(versions('2.3.0', '2.1.0', [A, B, C])).toEqual([]);
  });

  it.each([
    undefined,
    null,
    2,
    '',
    'abc',
    '2.x.0',
    '2.0.1-beta',
    '1.2.3.4.5',
    '70000.0.0',
  ])('a since of %j shows nothing', (since) => {
    expect(versions(since, '2.3.0', [A, B, C])).toEqual([]);
  });

  test("an installed version of 'abc' shows nothing", () => {
    expect(versions('2.0.1', 'abc', [A, B, C])).toEqual([]);
  });

  test("Chrome's short form '1.9' reads as 1.9.0", () => {
    expect(versions('1.9', '2.1.0', [C])).toEqual(['2.1.0']);
    expect(parseVersion('2.0.1')).toEqual([2, 0, 1]);
    expect(parseVersion('1.9')).toEqual([1, 9]);
  });
});

describe('anyHoldsReviewAsk', () => {
  test('true when any entry in any release holds it', () => {
    const changing: WhatsNewRelease = {
      version: '2.1.0',
      entries: [entry('C'), { ...entry('X'), holdsReviewAsk: true }],
    };
    expect(
      anyHoldsReviewAsk(releasesToShow('2.0.1', '2.3.0', [A, changing]))
    ).toBe(true);
  });

  test('false otherwise', () => {
    expect(anyHoldsReviewAsk(releasesToShow('2.0.1', '2.3.0', [A, B, C]))).toBe(
      false
    );
  });
});

describe('settingsPageOf', () => {
  test('the first settingsPage in list order', () => {
    const a: WhatsNewRelease = {
      version: '2.3.0',
      entries: [{ ...entry('A'), settingsPage: SettingsCategory.DISPLAY }],
    };
    const c: WhatsNewRelease = {
      version: '2.1.0',
      entries: [{ ...entry('C'), settingsPage: SettingsCategory.SESSIONS }],
    };
    expect(settingsPageOf(releasesToShow('2.0.1', '2.3.0', [a, c]))).toBe(
      SettingsCategory.DISPLAY
    );
  });

  test('null with no settingsPage', () => {
    expect(settingsPageOf(releasesToShow('2.0.1', '2.3.0', [A, C]))).toBeNull();
  });
});

// The released history; 'next' reads as whatever is installed, so the shipped checks leave it out.
const SHIPPED = WHATS_NEW.filter((r) => r.version !== 'next');

// KAN-1108. The full view's key moved; the entry holds the ask and shows only to those still on the new key.
describe('2.7.1', () => {
  test('is the full view key, holding the review ask', () => {
    expect(SHIPPED[0]).toEqual({
      version: '2.7.1',
      entries: [
        {
          titleKey: 'WhatsNewFullViewKeyTitle',
          bodyKey: 'WhatsNewFullViewKeyBody',
          holdsReviewAsk: true,
          fullViewKeyMoved: true,
        },
      ],
    });
  });

  test('from 2.7.0 it shows alone; from 2.6.0 only 2.7.0 shows', () => {
    const shown = (since: string) =>
      releasesToShow(since, '2.7.1', SHIPPED).map((r) => r.version);
    expect(shown('2.7.0')).toEqual(['2.7.1']);
    expect(shown('2.6.0')).toEqual(['2.7.0']);
  });
});

// KAN-1025. The toolbar action's key is gone and each view has one.
describe('2.7.0', () => {
  // KAN-1101. Keys, live sort, copy-drag, then the guide; none holds the review ask.
  test('is the view keys, live sort, copy-drag and the guide, with Quick access behind Open Settings', () => {
    expect(SHIPPED[1]).toEqual({
      version: '2.7.0',
      entries: [
        {
          titleKey: 'WhatsNewViewKeysTitle',
          bodyKey: 'WhatsNewViewKeysBody',
          settingsPage: SettingsCategory.QUICK_ACCESS,
          holdsReviewAsk: false,
          ifViewKeyUnset: {
            titleKey: 'WhatsNewViewKeysUnsetTitle',
            bodyKey: 'WhatsNewViewKeysUnsetBody',
          },
        },
        {
          titleKey: 'WhatsNewLiveSortTitle',
          bodyKey: 'WhatsNewLiveSortBody',
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewCopyDragTitle',
          bodyKey: 'WhatsNewCopyDragBody',
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewShortcutsTitle',
          bodyKey: 'WhatsNewShortcutsBody',
          settingsPage: SettingsCategory.SHORTCUTS,
          holdsReviewAsk: false,
        },
      ],
    });
  });

  // KAN-1066. The dialog's one button still opens Quick access, the first entry's page.
  test('its Open in Settings button still goes to Quick access', () => {
    expect(settingsPageOf(releasesToShow('2.6.0', '2.7.0'))).toBe(
      SettingsCategory.QUICK_ACCESS
    );
  });

  test('from 2.5.0 it shows alone: 2.6.0 had no entry', () => {
    expect(releasesToShow('2.5.0', '2.7.0').map((r) => r.version)).toEqual([
      '2.7.0',
    ]);
  });

  test('answering it holds no review ask', () => {
    expect(anyHoldsReviewAsk(releasesToShow('2.6.0', '2.7.0'))).toBe(false);
  });

  test('an update from 2.6.0 to 2.7.0 shows it', () => {
    expect(releasesToShow('2.6.0', '2.7.0').map((r) => r.version)).toEqual([
      '2.7.0',
    ]);
  });
});

describe('the shipped list', () => {
  test("at most one 'next', and only at index 0", () => {
    const nexts = WHATS_NEW.flatMap((r, i) =>
      r.version === 'next' ? [i] : []
    );
    expect(nexts.length).toBeLessThanOrEqual(1);
    if (nexts.length === 1) expect(nexts[0]).toBe(0);
  });

  test('every other version is x.y.z and strictly below the one before it', () => {
    const numbered = WHATS_NEW.filter((r) => r.version !== 'next');
    for (const r of numbered) expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
    for (let i = 1; i < numbered.length; i++) {
      const [prev, cur] = [numbered[i - 1], numbered[i]].map(
        (r) => parseVersion(r.version) as number[]
      );
      const below = cur.findIndex((n, j) => n !== prev[j]);
      expect(below).not.toBe(-1);
      expect(cur[below]).toBeLessThan(prev[below]);
    }
  });

  test('2.2.1 has no entry: 2.1.0 still gets 2.2.0, and 2.2.0 gets nothing', () => {
    const shipped = (since: string) =>
      releasesToShow(since, '2.2.1', SHIPPED).map((r) => r.version);
    expect(shipped('2.1.0')).toEqual(['2.2.0']);
    expect(shipped('2.2.0')).toEqual([]);
  });

  test('2.3.0 reaches 2.2.0 and 2.2.1 alone, and 2.1.0 with 2.2.0', () => {
    const shipped = (since: string) =>
      releasesToShow(since, '2.3.0', SHIPPED).map((r) => r.version);
    expect(shipped('2.2.1')).toEqual(['2.3.0']);
    expect(shipped('2.2.0')).toEqual(['2.3.0']);
    expect(shipped('2.1.0')).toEqual(['2.3.0', '2.2.0']);
  });

  test('only an update from before 2.2.0 hears of a default change', () => {
    const changes = (since: string) =>
      anyHoldsReviewAsk(releasesToShow(since, '2.3.0', SHIPPED));
    expect(changes('2.2.1')).toBe(false);
    expect(changes('2.2.0')).toBe(false);
    expect(changes('2.1.0')).toBe(true);
  });

  test('2.4.0 reaches 2.3.0 alone, and 2.2.1 with 2.3.0', () => {
    const shipped = (since: string) =>
      releasesToShow(since, '2.4.0', SHIPPED).map((r) => r.version);
    expect(shipped('2.3.0')).toEqual(['2.4.0']);
    expect(shipped('2.2.1')).toEqual(['2.4.0', '2.3.0']);
    expect(shipped('2.4.0')).toEqual([]);
  });

  test('from 2.3.0 there is no Open Settings; from 2.2.1 it opens Display', () => {
    const page = (since: string) =>
      settingsPageOf(releasesToShow(since, '2.4.0', SHIPPED));
    expect(page('2.3.0')).toBeNull();
    expect(page('2.2.1')).toBe(SettingsCategory.DISPLAY);
  });

  test('no update from 2.2.0 on hears of a default change', () => {
    const changes = (since: string) =>
      anyHoldsReviewAsk(releasesToShow(since, '2.4.0', SHIPPED));
    expect(changes('2.3.0')).toBe(false);
    expect(changes('2.2.0')).toBe(false);
    expect(changes('2.1.0')).toBe(true);
  });

  test('2.5.0 reaches 2.4.0 alone, and 2.3.0 with 2.4.0', () => {
    const shipped = (since: string) =>
      releasesToShow(since, '2.5.0', SHIPPED).map((r) => r.version);
    expect(shipped('2.4.0')).toEqual(['2.5.0']);
    expect(shipped('2.3.0')).toEqual(['2.5.0', '2.4.0']);
    expect(shipped('2.5.0')).toEqual([]);
  });

  test('Open Settings opens Import, the newest release with a page, from 2.4.0 and from 2.2.1', () => {
    const page = (since: string) =>
      settingsPageOf(releasesToShow(since, '2.5.0', SHIPPED));
    expect(page('2.4.0')).toBe(SettingsCategory.IMPORT);
    expect(page('2.2.1')).toBe(SettingsCategory.IMPORT);
  });

  test('2.6.0 has no entry: from 2.5.0 nothing, from 2.4.0 only 2.5.0', () => {
    const shipped = (since: string) =>
      releasesToShow(since, '2.6.0', SHIPPED).map((r) => r.version);
    expect(shipped('2.5.0')).toEqual([]);
    expect(shipped('2.4.0')).toEqual(['2.5.0']);
  });

  test('2.5.0 is import from bookmarks, then fold a tab group', () => {
    expect(SHIPPED[2]).toEqual({
      version: '2.5.0',
      entries: [
        {
          titleKey: 'WhatsNewImportBookmarksTitle',
          bodyKey: 'WhatsNewImportBookmarksBody',
          settingsPage: SettingsCategory.IMPORT,
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewFoldGroupTitle',
          bodyKey: 'WhatsNewFoldGroupBody',
          holdsReviewAsk: false,
        },
      ],
    });
  });

  test('2.4.0 is split views, live new window, then undo a drop', () => {
    expect(SHIPPED[3]).toEqual({
      version: '2.4.0',
      entries: [
        {
          titleKey: 'WhatsNewSplitViewTitle',
          bodyKey: 'WhatsNewSplitViewBody',
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewLiveNewWindowTitle',
          bodyKey: 'WhatsNewLiveNewWindowBody',
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewUndoDropTitle',
          bodyKey: 'WhatsNewUndoDropBody',
          holdsReviewAsk: false,
        },
      ],
    });
  });

  test('2.3.0 is toolbar icon, group color, then open in new window', () => {
    expect(SHIPPED[4]).toEqual({
      version: '2.3.0',
      entries: [
        {
          titleKey: 'WhatsNewToolbarIconTitle',
          bodyKey: 'WhatsNewToolbarIconBody',
          settingsPage: SettingsCategory.DISPLAY,
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewGroupColorTitle',
          bodyKey: 'WhatsNewGroupColorBody',
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewOpenNewWindowTitle',
          bodyKey: 'WhatsNewOpenNewWindowBody',
          holdsReviewAsk: false,
        },
      ],
    });
  });

  test('2.2.0 is open in this window, skip tabs, then switch to an open tab', () => {
    expect(SHIPPED[5]).toEqual({
      version: '2.2.0',
      entries: [
        {
          titleKey: 'WhatsNewOpenInThisWindowTitle',
          bodyKey: 'WhatsNewOpenInThisWindowBody',
          settingsPage: SettingsCategory.SESSIONS,
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewSkipTabsTitle',
          bodyKey: 'WhatsNewSkipTabsBody',
          settingsPage: SettingsCategory.SESSIONS,
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewSwitchToOpenTabTitle',
          bodyKey: 'WhatsNewSwitchToOpenTabBody',
          holdsReviewAsk: true,
        },
      ],
    });
  });

  test('2.1.0 is Copy links, Replace a saved window, then live duplicates', () => {
    expect(SHIPPED[6]).toEqual({
      version: '2.1.0',
      entries: [
        {
          titleKey: 'WhatsNewCopyLinksTitle',
          bodyKey: 'WhatsNewCopyLinksBody',
          settingsPage: SettingsCategory.SESSIONS,
          holdsReviewAsk: true,
        },
        {
          titleKey: 'WhatsNewReplaceWindowTitle',
          bodyKey: 'WhatsNewReplaceWindowBody',
          holdsReviewAsk: false,
        },
        {
          titleKey: 'WhatsNewOpenDuplicatesTitle',
          bodyKey: 'WhatsNewOpenDuplicatesBody',
          holdsReviewAsk: false,
        },
      ],
    });
  });
});
