import type { TFunction } from 'i18next';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

import {
  copyEditedText,
  copyScopeLinks,
  copySessionLinks,
} from '../../../utils/functions/copySessionLinks';
import { buildSession } from '../../fixtures/sessionFixture';
import { tFor } from '../../setup/localeT';

// KAN-713. Copy all links: the link count once something is on the clipboard,
// null when both writes were refused, and never a rejection.

class FakeClipboardItem {
  constructor(readonly items: Record<string, Blob>) {}
}

let t: TFunction;
beforeAll(async () => {
  t = await tFor('en');
});

function stubClipboard(
  write: () => Promise<void>,
  writeText: () => Promise<void>
) {
  const spies = { write: vi.fn(write), writeText: vi.fn(writeText) };
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  vi.stubGlobal('navigator', { clipboard: spies });
  return spies;
}

const refused = () => Promise.reject(new DOMException('no', 'NotAllowedError'));

afterEach(() => vi.unstubAllGlobals());

describe('copySessionLinks (KAN-713)', () => {
  test('both writes refused resolves null and does not reject', async () => {
    const { write, writeText } = stubClipboard(refused, refused);

    await expect(
      copySessionLinks(buildSession(), t, 'en', 'with-headings')
    ).resolves.toBeNull();

    expect(write).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  test('a refused rich write falls back to plain and resolves the count', async () => {
    const { writeText } = stubClipboard(refused, () => Promise.resolve());

    await expect(
      copySessionLinks(buildSession(), t, 'en', 'with-headings')
    ).resolves.toMatchObject({ count: 1, layout: 'with-headings' });

    expect(writeText).toHaveBeenCalledTimes(1);
  });

  test('the rich write landing resolves the count and skips the plain write', async () => {
    const { writeText } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );

    await expect(
      copySessionLinks(buildSession(), t, 'en', 'with-headings')
    ).resolves.toMatchObject({ count: 1, layout: 'with-headings' });

    expect(writeText).not.toHaveBeenCalled();
  });
});

// KAN-783. A window's or a group's copy keeps the same promise.
describe('copyScopeLinks (KAN-783)', () => {
  const scope = {
    heading: 'Hotels',
    tabs: buildSession().windows[0].tabs.concat(buildSession().windows[0].tabs),
  };

  test('puts the scope on the clipboard as rich and plain text and resolves its link count', async () => {
    const { write, writeText } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );

    await expect(
      copyScopeLinks(scope, t, 'with-headings')
    ).resolves.toMatchObject({ count: 2, layout: 'with-headings' });

    const [[[item]]] = write.mock.calls as unknown as [[[FakeClipboardItem]]];
    const plain = await item.items['text/plain'].text();
    const html = await item.items['text/html'].text();
    expect(plain.split('\n').slice(0, 2)).toEqual(['Hotels', '2 Tabs']);
    expect(html.startsWith('<h3>Hotels</h3><p>2 Tabs</p><ul>')).toBe(true);
    expect(writeText).not.toHaveBeenCalled();
  });

  test('a refused rich write falls back to the plain list', async () => {
    const { writeText } = stubClipboard(refused, () => Promise.resolve());

    await expect(
      copyScopeLinks(scope, t, 'with-headings')
    ).resolves.toMatchObject({ count: 2, layout: 'with-headings' });

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(String(writeText.mock.calls[0])).toMatch(/^Hotels\n2 Tabs\n/);
  });

  test('both writes refused resolves null and does not reject', async () => {
    stubClipboard(refused, refused);

    await expect(copyScopeLinks(scope, t, 'with-headings')).resolves.toBeNull();
  });
});

// KAN-859. The caller's stored layout picks what lands on the clipboard.
describe('links only (KAN-859)', () => {
  const written = async (write: ReturnType<typeof vi.fn>) => {
    const [[[item]]] = write.mock.calls as unknown as [[[FakeClipboardItem]]];
    return {
      plain: await item.items['text/plain'].text(),
      html: await item.items['text/html'].text(),
    };
  };

  test('a session copies one line per tab and resolves its link count', async () => {
    const { write } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );

    await expect(
      copySessionLinks(buildSession(), t, 'en', 'links-only')
    ).resolves.toMatchObject({ count: 1, layout: 'links-only' });

    expect(await written(write)).toEqual({
      plain: 'https://example.com/ | Example Domain',
      html: '<a href="https://example.com/">Example Domain</a>',
    });
  });

  test('a scope copies its tabs with no heading and resolves its link count', async () => {
    const { write } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );
    const scope = {
      heading: 'Hotels',
      tabs: buildSession().windows[0].tabs.concat(
        buildSession().windows[0].tabs
      ),
    };

    await expect(copyScopeLinks(scope, t, 'links-only')).resolves.toMatchObject(
      { count: 2, layout: 'links-only' }
    );

    expect(await written(write)).toEqual({
      plain:
        'https://example.com/ | Example Domain\nhttps://example.com/ | Example Domain',
      html: '<a href="https://example.com/">Example Domain</a><br><a href="https://example.com/">Example Domain</a>',
    });
  });

  // A group whose members are apart (an import or a merge) is drawn at its
  // first member, with the rest pulled up to it; Links only pastes that order.
  const apart = () => {
    const [first] = buildSession().windows[0].tabs;
    const tab = (id: string, chromeGroupId?: string) => ({
      ...first,
      tabId: id,
      title: id,
      url: `https://${id}.test/`,
      ...(chromeGroupId ? { chromeGroupId } : {}),
    });
    return {
      tabs: [tab('a', 'g1'), tab('b'), tab('c', 'g1')],
      groups: [{ groupId: 'g1', title: 'Food', color: 'orange' as const }],
    };
  };
  const SHOWN = [
    'https://a.test/ | a',
    'https://c.test/ | c',
    'https://b.test/ | b',
  ];

  test('a session pastes its tabs in the order shown, a group together', async () => {
    const { write } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );
    const { tabs, groups } = apart();
    const session = buildSession();
    session.windows = [
      { ...session.windows[0], tabs, chromeTabGroups: groups },
    ];

    await copySessionLinks(session, t, 'en', 'links-only');

    expect((await written(write)).plain.split('\n')).toEqual(SHOWN);
  });

  test('a scope pastes its tabs in the order shown, a group together', async () => {
    const { write } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );

    await copyScopeLinks({ heading: 'Hotels', ...apart() }, t, 'links-only');

    expect((await written(write)).plain.split('\n')).toEqual(SHOWN);
  });

  test('a refused rich write falls back to the links only text', async () => {
    const { writeText } = stubClipboard(refused, () => Promise.resolve());

    await copySessionLinks(buildSession(), t, 'en', 'links-only');

    expect(writeText).toHaveBeenCalledWith(
      'https://example.com/ | Example Domain'
    );
  });
});

// KAN-1051. A copy resolves the plain text it wrote, for the toast's Edit.
describe('the text a copy wrote (KAN-1051)', () => {
  test('a session copy resolves the plain text it put on the clipboard', async () => {
    const { write } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );

    const copied = await copySessionLinks(
      buildSession(),
      t,
      'en',
      'with-headings'
    );

    const [[[item]]] = write.mock.calls as unknown as [[[FakeClipboardItem]]];
    expect(copied?.plain).toBe(await item.items['text/plain'].text());
  });

  test('on the plain fallback it resolves the text the plain write was given', async () => {
    const { writeText } = stubClipboard(refused, () => Promise.resolve());
    const scope = { heading: 'Hotels', tabs: buildSession().windows[0].tabs };

    const copied = await copyScopeLinks(scope, t, 'links-only');

    expect(copied).toEqual({
      count: 1,
      plain: String((writeText.mock.calls as unknown as [[string]])[0][0]),
      layout: 'links-only',
      icons: {},
    });
  });
});

describe('copyEditedText (KAN-1051)', () => {
  const EDITED =
    'Reading for Friday:\nhttps://a.example | A\nhttps://b.example | B';

  test('writes the read-back html and the text as typed, and resolves its link count', async () => {
    const { write } = stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );

    await expect(copyEditedText(EDITED)).resolves.toBe(2);

    const [[[item]]] = write.mock.calls as unknown as [[[FakeClipboardItem]]];
    expect(await item.items['text/plain'].text()).toBe(EDITED);
    expect(await item.items['text/html'].text()).toBe(
      'Reading for Friday:<br><a href="https://a.example">A</a><br><a href="https://b.example">B</a>'
    );
  });

  test('resolves null when both writes are refused, and does not reject', async () => {
    stubClipboard(refused, refused);

    await expect(copyEditedText(EDITED)).resolves.toBeNull();
  });
});

// KAN-1051 C2. The list editor shows each link's icon: the copy hands them over.
describe('the icons a copy hands over (KAN-1051 C2)', () => {
  const withIcons = () => {
    const session = buildSession();
    session.windows[0].tabs = [
      {
        tabId: 'a',
        favicon: 'https://a.example/a.png',
        title: 'A',
        url: 'https://a.example/',
      },
      { tabId: 'b', favicon: '', title: 'B', url: 'https://b.example/' },
    ];
    return session;
  };

  test('a session copy maps each address to its icon, leaving out tabs with none', async () => {
    stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );
    const copied = await copySessionLinks(withIcons(), t, 'en', 'links-only');
    expect(copied?.icons).toEqual({
      'https://a.example/': 'https://a.example/a.png',
    });
  });

  test('a window or group copy does the same', async () => {
    stubClipboard(
      () => Promise.resolve(),
      () => Promise.resolve()
    );
    const copied = await copyScopeLinks(
      { heading: 'W', tabs: withIcons().windows[0].tabs },
      t,
      'with-headings'
    );
    expect(copied?.icons).toEqual({
      'https://a.example/': 'https://a.example/a.png',
    });
  });
});
