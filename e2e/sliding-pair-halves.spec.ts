import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { openPage, POPUP, FULL_VIEW_PATH } from './fixtures/onboarding';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1080 (his pick 12-06). A two-way switch's halves are the same width, so
// neither choice reads as the bigger one; the knob's words lie over the buttons.

const CATEGORIES = [
  'Display',
  'Language',
  'Quick access',
  'Sync & backup',
  'Import',
  'Sessions',
  'Recently deleted',
  'Shortcuts & gestures',
  'Tour & setup',
  'About',
];

interface Pair {
  name: string;
  halves: number[];
  // How far each knob copy sits off its button, left and width, at worst.
  offKnob: number;
}

// Every switch on screen now.
const pairs = (page: Page): Promise<Pair[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role="group"]')]
      .filter((g) => g.querySelector(':scope > [data-sliding-knob]'))
      .filter((g) => g.getBoundingClientRect().width > 0)
      .map((g) => {
        const buttons = [...g.querySelectorAll(':scope > button')].map((b) =>
          b.getBoundingClientRect()
        );
        const copies = [
          ...g.querySelectorAll(':scope > [data-sliding-knob] > span'),
        ].map((s) => s.getBoundingClientRect());
        return {
          name: g.getAttribute('aria-label') ?? '',
          halves: buttons.map((b) => b.width),
          offKnob: Math.max(
            ...buttons.map((b, i) =>
              Math.max(
                Math.abs(b.left - copies[i].left),
                Math.abs(b.width - copies[i].width)
              )
            )
          ),
        };
      })
  );

async function settingsPairs(
  page: Page,
  categories: readonly string[]
): Promise<Pair[]> {
  const found: Pair[] = [];
  for (const category of categories) {
    await page.locator(`button[aria-label="${category}"]`).first().click();
    await page.waitForTimeout(50);
    found.push(...(await pairs(page)));
  }
  return found;
}

function expectEven(found: Pair[]) {
  for (const pair of found) {
    expect(
      Math.abs(pair.halves[0] - pair.halves[1]),
      `${pair.name}: ${pair.halves.join(' vs ')}`
    ).toBeLessThanOrEqual(0.5);
    expect(pair.offKnob, `${pair.name}: knob off its words`).toBeLessThan(0.5);
  }
}

test('popup: every switch in Settings has two halves of one width', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, { theme: 'Chalk' });
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await page.locator('[aria-label="Settings"]').first().click();
  const found = await settingsPairs(page, CATEGORIES);
  // PREMISE: the uneven pairs are among them.
  expect(found.map((p) => p.name)).toEqual(
    expect.arrayContaining(['Open saved windows', 'Ways for', 'Time format'])
  );
  expectEven(found);
});

test('full view: the Ways for switch has two halves of one width', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, { theme: 'Chalk' });
  const page = await openPage(context, extensionId, FULL_VIEW_PATH, {
    width: 1300,
    height: 860,
  });
  await page.locator('[aria-label="Settings"]').first().click();
  const found = await settingsPairs(page, ['Shortcuts & gestures']);
  expect(found.map((p) => p.name)).toEqual(['Ways for']);
  expectEven(found);
});

test('German: the long word sets both halves', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, { theme: 'Chalk' });
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('settingsData') ?? '{}');
    localStorage.setItem(
      'settingsData',
      JSON.stringify({ ...st, language: 'de' })
    );
  });
  await page.reload();
  await page.waitForFunction(() => document.documentElement.lang === 'de');
  await page.locator('[aria-label="Einstellungen"]').first().click();
  const found = await settingsPairs(page, ['Kurzbefehle & Gesten']);
  // PREMISE: Kompaktansicht is the wider word.
  expect(found).toHaveLength(1);
  expectEven(found);
  // Both halves fit their word: wide as Kompaktansicht's half, no wider.
  const words = await page
    .getByRole('group', { name: 'Wege in der' })
    .evaluate((g) =>
      [...g.querySelectorAll(':scope > button')].map((b) => {
        const r = document.createRange();
        r.selectNodeContents(b);
        return r.getBoundingClientRect().width;
      })
    );
  expect(found[0].halves[0]).toBeGreaterThan(Math.max(...words));
  expect(found[0].halves[0]).toBeLessThan(Math.max(...words) + 30);
});
