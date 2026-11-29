# Privacy Policy — Text Polish

_Last updated: 29 November 2026_

Text Polish is a Chrome extension that rewrites text you select (proofread, reformulate, make professional, shorten, elaborate).

## The short version
**Your text never leaves your computer.** Text Polish does not collect, store, transmit or sell any data. It has no servers, no accounts and no analytics.

## How it works
- When you choose an action, the selected text is sent to **Chrome's built-in on-device language model (Gemini Nano)**, which runs locally inside your browser. No network request is made by the extension.
- The suggestion is shown to you in a panel. Nothing is changed until you click **Replace** or **Copy**.
- The extension keeps no history of your selections or suggestions.

## Data stored
Only your preferences (output language, toolbar on/off, creativity level) are stored using `chrome.storage.sync`. They contain no personal information and are removed when you uninstall the extension.

## Permissions
| Permission | Why |
|---|---|
| `contextMenus` | Adds the "Text Polish" entries to the right-click menu on selected text. |
| `storage` | Saves your preferences. |
| `offscreen` | Runs the on-device model in a hidden extension page (the model API is not available to the background worker). |
| `clipboardWrite` | The **Copy** button, for text that cannot be edited in place. |
| `scripting` + access to websites | Shows the floating toolbar and result panel on the page you are on, and replaces the selected text when you confirm. On install it is also used once to activate the extension in tabs that are already open, so you don't have to reload them. The extension does not read page content beyond the text you select. |

## Third parties
None. The on-device model is a component of Google Chrome; its download and operation are governed by Google Chrome's own terms and privacy policy.

## Contact
Open an issue at https://github.com/Androbito/text-polish/issues.
