import { chromium } from '@playwright/test';
import fs from 'node:fs';
const X = '/Users/jgeorge/Developer/github/tab-keeper-react-chrome-extension/.claude/worktrees/kan-1025/.superpowers/upd-ext';
const profile = fs.mkdtempSync('/private/tmp/claude-501/-Users-jgeorge-Developer-github-tab-keeper-react-chrome-extension/5a838eee-f1e1-4c79-9dbb-4b184be9ac1e/scratchpad/upd-profile-');
const setManifest = (version, commands) => {
  const m = JSON.parse(fs.readFileSync(X + '/manifest.json', 'utf8'));
  m.version = version; m.commands = commands;
  fs.writeFileSync(X + '/manifest.json', JSON.stringify(m, null, 2));
};
const read = async (label) => {
  const ctx = await chromium.launchPersistentContext(profile, { headless: false, args: ['--disable-extensions-except=' + X, '--load-extension=' + X] });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const out = await sw.evaluate(async () => ({ v: chrome.runtime.getManifest().version, cmds: (await chrome.commands.getAll()).map((c) => c.name + '=' + c.shortcut) }));
  console.log(label, JSON.stringify(out));
  await ctx.close();
  fs.rmSync(profile + '/Default/Service Worker', { recursive: true, force: true });
};
const K = { _execute_action: { suggested_key: { default: 'Alt+Shift+K' }, description: 'Open Tab Keeper' } };
const CF = {
  'open-compact-view': { suggested_key: { default: 'Alt+Shift+C' }, description: '__MSG_cmdOpenCompactView__' },
  'open-full-view': { suggested_key: { default: 'Alt+Shift+F' }, description: '__MSG_cmdOpenFullView__' },
};
setManifest('2.6.0', K);
await read('2.6.0 (K suggested):');
setManifest('2.7.0', { _execute_action: { description: 'Open Tab Keeper' }, ...CF });
await read('update to 2.7.0 (K dropped, C+F):');
// Fresh install of the new manifest, for comparison.
fs.rmSync(profile, { recursive: true, force: true }); fs.mkdirSync(profile);
await read('fresh 2.7.0:');
