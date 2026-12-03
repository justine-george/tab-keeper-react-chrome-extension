import { afterEach, describe, expect, it } from 'vitest';

import {
  carryCopies,
  carryCopiesIntoOpenNow,
  endCarry,
  noteLiveCarryOverOpenNow,
  setCarryOwner,
  setCopyKeyHeld,
  startCarry,
  type CarryCard,
} from '../../redux/carry';
import { liveItem, savedItem } from '../../redux/carriedItem';
import { endDragHold } from '../../redux/dragHold';
import { live } from '../fixtures/liveSnapshotFixture';

// KAN-1064. Whether letting a live carry go in Currently open opens a copy: over it, with Option/Ctrl held, read as
// its list takes the carry over. A .tsx file only so it runs under jsdom: endCarry writes the document element.

const CARD: CarryCard = { kind: 'tab', title: 'l1', faviconUrl: '' };
const LIVE = () =>
  liveItem({
    pick: { kind: 'tab', windowId: 'live-w', tabId: 'l1' },
    window: live(),
    chromeWindowId: 7,
  });

// A live carry the layer drives, over Currently open or not, the key as given.
const carrying = (over: boolean, held: boolean) => {
  startCarry(LIVE(), CARD, 0, 0);
  setCopyKeyHeld(held);
  noteLiveCarryOverOpenNow(over);
};

afterEach(() => {
  endCarry('cancelled');
  setCopyKeyHeld(false);
  endDragHold();
});

describe('carryCopiesIntoOpenNow (KAN-1064)', () => {
  it('is on for a live carry over Currently open with the key held, and only then', () => {
    carrying(true, true);
    expect(carryCopiesIntoOpenNow()).toBe(true);
    setCopyKeyHeld(false);
    expect(carryCopiesIntoOpenNow()).toBe(false);
    setCopyKeyHeld(true);
    noteLiveCarryOverOpenNow(false);
    expect(carryCopiesIntoOpenNow()).toBe(false);
  });

  it('is off for a saved carry, which copies by carryCopies instead', () => {
    startCarry(
      savedItem({ kind: 'tab', tabGroupId: 'S1', windowId: 'w1', tabId: 't1' }),
      CARD,
      0,
      0
    );
    setCopyKeyHeld(true);
    noteLiveCarryOverOpenNow(true);
    expect(carryCopiesIntoOpenNow()).toBe(false);
    expect(carryCopies()).toBe(true);
  });

  it('a list that took it over goes by the key as it came in, until the carry leaves that list', () => {
    carrying(true, true);
    setCarryOwner('area');
    setCopyKeyHeld(false);
    expect(carryCopiesIntoOpenNow()).toBe(true);
    // Told nothing while the list drives it: the list keeps the answer it came in with.
    noteLiveCarryOverOpenNow(false);
    expect(carryCopiesIntoOpenNow()).toBe(true);
    setCarryOwner('layer');
    expect(carryCopiesIntoOpenNow()).toBe(false);
  });

  it('taken over without the key, a key pressed there changes nothing', () => {
    carrying(true, false);
    setCarryOwner('area');
    setCopyKeyHeld(true);
    expect(carryCopiesIntoOpenNow()).toBe(false);
  });

  it('a new carry starts off Currently open, with nothing latched', () => {
    carrying(true, true);
    setCarryOwner('area');
    endCarry('copied');
    expect(carryCopiesIntoOpenNow()).toBe(false);
    startCarry(LIVE(), CARD, 0, 0);
    expect(carryCopiesIntoOpenNow()).toBe(false);
    noteLiveCarryOverOpenNow(true);
    expect(carryCopiesIntoOpenNow()).toBe(true);
  });

  it('with nothing carried it is off, and being told is a no-op', () => {
    setCopyKeyHeld(true);
    noteLiveCarryOverOpenNow(true);
    expect(carryCopiesIntoOpenNow()).toBe(false);
    startCarry(LIVE(), CARD, 0, 0);
    expect(carryCopiesIntoOpenNow()).toBe(false);
  });
});
