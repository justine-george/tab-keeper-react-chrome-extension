import { beforeEach, expect, test, vi } from 'vitest';

// KAN-1095. The sort a popup opens with is read from this device's settings,
// which are unvalidated: a value no build wrote means no pick.
const loaded = async (stored: unknown) => {
  localStorage.setItem('settingsData', JSON.stringify({ sessionSort: stored }));
  vi.resetModules();
  const slice = await import('../../redux/slices/settingsDataStateSlice');
  return slice.initialState.sessionSort;
};

beforeEach(() => localStorage.clear());

test('a stored sort opens as itself', async () => {
  expect(await loaded('name')).toBe('name');
  expect(await loaded('yours')).toBe('yours');
});

test('a value no build wrote opens as no pick', async () => {
  expect(await loaded('bogus')).toBeNull();
  expect(await loaded(3)).toBeNull();
});
