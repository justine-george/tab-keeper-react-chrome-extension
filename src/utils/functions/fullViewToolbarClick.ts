// KAN-1043. The full view takes its own tab's toolbar click: its tab's popup '' sends the click to
// action.onClicked, where the worker presses the page's view control (clickOnFullView).
// Measured: Chrome clears a tab's popup on reload and navigation, so each load claims again.
// Worker-safe, like openInPopup.ts: no window at import, chrome types only.
import { canOpenPopup } from './openInPopup';

export interface ClaimApi {
  // undefined outside a tab.
  currentTabId(): Promise<number | undefined>;
  setTabPopup(tabId: number, popup: string): Promise<unknown>;
  canOpenPopup(): boolean;
}

export const chromeClaimApi: ClaimApi = {
  currentTabId: async () => (await chrome.tabs.getCurrent())?.id,
  setTabPopup: (tabId, popup) => chrome.action.setPopup({ tabId, popup }),
  canOpenPopup,
};

// Never rejects. Without openPopup (before Chrome 127) the worker could not open the compact view, so the popup stays.
export async function claimToolbarClick(
  api: ClaimApi = chromeClaimApi
): Promise<void> {
  if (!api.canOpenPopup()) return;
  try {
    const tabId = await api.currentTabId();
    if (tabId !== undefined) await api.setTabPopup(tabId, '');
  } catch (error) {
    console.warn('Could not take the toolbar click:', error);
  }
}
