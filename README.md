# Wiz Companion

Wiz Companion is an unpacked Chrome extension for ESPN fantasy football leagues. It reads the ESPN league data available to your signed-in account and gives you:

- season scoring by position, following the players you actually rostered;
- a league-average comparison for every position ESPN returns;
- an initial trade-lab view that finds roster swaps with a scoring advantage for both sides;
- a small, fast dashboard that does not send your ESPN cookies to a third party.

## Install locally (without the Chrome Web Store)

1. Clone or download this repository.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** in the upper-right corner.
4. Click **Load unpacked** and select the repository folder (the folder containing `manifest.json`).
5. Pin **Wiz Companion** from the Extensions menu.
6. Sign in to [fantasy.espn.com](https://fantasy.espn.com) in the same Chrome profile, open your league, keep that ESPN tab active, and click the extension. The active-tab request path is important because it lets ESPN attach its subscription cookies.
7. Enter the league ID and season. The extension will detect the league ID from a supported ESPN league URL when possible.

To update after pulling changes, return to `chrome://extensions` and click **Reload** on Wiz Companion.

## Finding a league ID

The league ID is the numeric value in an ESPN fantasy URL, for example `https://fantasy.espn.com/football/league?leagueId=123456`. If the current ESPN URL uses a different route, copy the number into the **League ID** field manually.

## Privacy and data notes

The extension uses Chrome's `cookies` permission to check for the `espn_s2` and `SWID` cookies that ESPN uses for an authenticated league request. Cookies are not displayed, stored, or sent anywhere except the ESPN API request. Only the league ID and season are saved in `chrome.storage.local`; the potentially large league response stays in memory for the current popup session. Use **Forget league** to remove the saved connection details.

ESPN does not expose a universal future projection feed for every league and scoring format. The current trade lab therefore uses available ESPN player scoring history and roster scarcity as a directional screen, not as financial or lineup advice. Its output should be validated against your league's scoring settings and current injury/news information.