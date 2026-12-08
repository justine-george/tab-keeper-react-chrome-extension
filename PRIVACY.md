# Privacy Policy

**Tab Keeper — Chrome extension**

Last updated: 8 December 2026

Tab Keeper saves your open windows and tabs as sessions so you can reopen them later. This policy explains what information Tab Keeper handles, how it is used, where it is stored, and how you can remove it.

## Information Tab Keeper handles

### Saved sessions

When you save a session, Tab Keeper records:

- The URL, title, and icon address of each saved tab
- How tabs are arranged into windows and tab groups
- Session, window, and tab-group names
- Tab-group colors and window arrangement
- Timestamps, ordering information, internal identifiers, and deletion records needed to keep sessions consistent across devices

Tab Keeper reads this information from Chrome. It does not inspect page bodies, forms, messages, or other webpage contents.

### Settings

Tab Keeper stores settings including your theme, language, sync preference, display choices, and whether you have dismissed optional prompts.

### Anonymous sync identifier

When you turn on sync, Tab Keeper uses the random identifier that Chrome sync storage already holds from another of your devices, or creates one and stores it there. Chrome may copy this identifier to other devices using the same Chrome profile. Tab Keeper uses it to find the synced sessions shared by those devices.

Tab Keeper does not receive or store your name, email address, or Google account identity.

### Uninstall feedback

When you uninstall Tab Keeper, Chrome opens a short Google Form asking why. The link that opens it includes basic technical information, such as your Tab Keeper version and language. It does not include your saved sessions. Opening the form sends that link to Google, like any web page request. Your answers are recorded only if you press Submit. The form is provided by Google and covered by the [Google Privacy Policy](https://policies.google.com/privacy).

## How Tab Keeper uses information

Tab Keeper uses saved-session information only to:

- Display and organize your saved sessions
- Reopen saved tabs, windows, and tab groups
- Export sessions to a backup file
- Synchronize sessions across devices when cloud sync is enabled

Settings are used to apply your preferences. The anonymous identifier is used only to connect synced sessions across your devices.

## How information is stored and shared

### On your device

Sessions and settings are stored locally in the extension's storage within your Chrome profile.

The anonymous sync identifier is stored separately in Chrome sync storage. Chrome's handling of that identifier is governed by the [Google Privacy Policy](https://policies.google.com/privacy).

### Google Firebase

Tab Keeper asks for your permission before syncing for the first time on each device. It does not contact Firebase or upload sessions until you enable cloud sync or request a manual sync. Confirming **Delete cloud data** contacts Firebase to check for your cloud data and remove it.

When cloud sync is enabled or you manually request a sync, Tab Keeper signs in to Firebase anonymously. Firebase creates an anonymous authentication record; no registration or email address is required.

Tab Keeper then stores your sessions in Google Cloud Firestore, linked to the anonymous sync identifier. Google provides the authentication and cloud-storage services under the [Google Privacy Policy](https://policies.google.com/privacy) and [Firebase privacy and security terms](https://firebase.google.com/support/privacy).

### Backup files

If you choose **Save a backup**, Tab Keeper writes your sessions, their associated metadata, and your Tab Keeper settings to a file on your computer. You choose where that file is stored.

### Tab icons

Tab Keeper may request an icon from the server hosting a saved tab's icon. That server may receive information normally associated with a web request, such as your IP address. When no saved icon address is available, Tab Keeper asks Chrome for an icon from Chrome's favicon cache.

## Data sharing and advertising

Tab Keeper does not sell user data.

It shares information with Google only as necessary to provide Chrome sync storage, anonymous Firebase authentication, optional Firestore session synchronization, and the uninstall feedback form. Tab Keeper does not use analytics, advertising, or behavioral tracking.

Tab Keeper does not transmit your saved-session data to any other service. Requests for tab icons are limited to retrieving those icons as described above.

## Data retention and deletion

### Data on this device

Saved sessions remain until you delete them, clear the extension's storage, or uninstall Tab Keeper. A deleted session is kept in **Recently deleted** on that device for a limited time, then removed; emptying Recently deleted removes it sooner. Recently deleted is not synced. A minimal deletion record is kept for a limited time so the deletion can reach your other devices.

Settings remain until the extension's storage is cleared or Tab Keeper is uninstalled.

The anonymous identifier remains in Chrome sync storage until the extension's synced storage is removed. Google's retention practices apply to information handled by Chrome sync.

### Cloud session data

Your cloud session data remains until you delete it. Turning off Auto sync or uninstalling Tab Keeper does not delete it.

To remove it, open:

**Settings → Sync & backup → Delete cloud data**

This deletes your cloud session data and turns off Auto sync on that device. It does not delete sessions stored locally on your devices.

Another device using the same Chrome profile may upload its local copy again the next time it syncs. To prevent that, turn off Auto sync on your other devices before deleting your cloud data.

Deleting your cloud data does not necessarily remove Firebase authentication records or operational logs retained by Google under its own policies.

Privacy questions can be sent to the contact address below.

## Permissions

- **`tabs`:** Reads the URLs, titles, and icons of tabs you choose to save and reopens saved tabs.
- **`storage`:** Stores the anonymous sync identifier in Chrome sync storage.
- **`favicon`:** Retrieves tab icons from Chrome's favicon cache.
- **`contextMenus`:** Adds a menu to Tab Keeper's toolbar icon, shown when you right-click the icon. It adds nothing to web pages.
- **`tabGroups` (optional):** Saves and restores Chrome tab groups. Tab Keeper requests this permission only after you choose to enable the feature.
- **`sessions` (optional):** Reads Chrome's list of recently closed tabs and windows on this device, to find the tab or window you just closed from Currently open and bring it back with its Back and Forward pages. Tab Keeper asks for it the first time you close something from Currently open. Chrome's extensions page lists this permission as "Read your browsing history on all your signed-in devices"; that is Chrome's name for the whole permission, and Tab Keeper reads only this device's list. Nothing from that list is stored or sent anywhere.
- **`bookmarks` (optional):** Reads your bookmark folders when you choose **Import from bookmarks**, so the folders you pick become saved sessions. Tab Keeper asks for it at that point, never changes your bookmarks, and gives the permission back when the import closes.

## Security

Information sent to Google Firebase is transmitted using encrypted connections. No method of transmission or storage is completely secure.

Local extension storage and exported backup files are not separately encrypted by Tab Keeper. Anyone with access to your Chrome profile or an exported backup file may be able to read the sessions stored there.

## Your choices

You can:

- Export a copy of your sessions with **Save a backup**
- Delete individual sessions from Tab Keeper
- Turn off Auto sync to stop automatic cloud updates from that device
- Delete your cloud session data through **Delete cloud data**
- Uninstall Tab Keeper to remove its local extension data
- Contact the developer with a privacy question or request

## Use of Chrome API data

Tab Keeper's use of information received from Chrome APIs complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements.

## Changes to this policy

This policy is maintained in Tab Keeper's public source repository, where its revision history is visible. This policy may be updated from time to time. The date at the top shows the latest revision.

## Contact

justinegeo96@gmail.com
