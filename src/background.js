const ESPN_API = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "loadLeague") {
    return false;
  }

  loadLeague(message.leagueId, message.seasonId, message.tabId, message.tabUrl)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

async function loadLeague(leagueId, seasonId, tabId, tabUrl) {
  const url = `${ESPN_API}/seasons/${seasonId}/segments/0/leagues/${encodeURIComponent(leagueId)}?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mSchedule&view=mStandings`;
  if (tabId && isEspnFantasyUrl(tabUrl)) {
    try {
      return await loadFromFantasyTab(url, tabId);
    } catch (error) {
      if (/SubscriptionNotFoundException|No subscription|not authorized|unauthorized/i.test(error.message)) {
        throw error;
      }
    }
  }

  const [s2, swid] = await Promise.all([
    chrome.cookies.get({ url: "https://lm-api-reads.fantasy.espn.com", name: "espn_s2" }),
    chrome.cookies.get({ url: "https://lm-api-reads.fantasy.espn.com", name: "SWID" })
  ]);
  if (!s2?.value || !swid?.value) {
    throw new Error("ESPN cookies were not found for the API host. Open your league on fantasy.espn.com, then try again.");
  }

  const response = await fetch(url, {
    headers: {
      "x-fantasy-filter": JSON.stringify({ players: { limit: 500 } })
    },
    credentials: "include"
  });
  if (!response.ok) {
    throw await explainEspnError(response);
  }
  return response.json();
}

function isEspnFantasyUrl(value) {
  try {
    return new URL(value).hostname === "fantasy.espn.com";
  } catch {
    return false;
  }
}

async function loadFromFantasyTab(url, tabId) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (requestUrl) => {
      const response = await fetch(requestUrl, {
        headers: {
          "x-fantasy-filter": JSON.stringify({ players: { limit: 500 } })
        },
        credentials: "include"
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(`ESPN returned ${response.status}: ${body.slice(0, 240)}`);
      }
      return response.json();
    },
    args: [url]
  });
  if (!result?.result) {
    throw new Error("ESPN returned an empty league response.");
  }
  return result.result;
}

async function explainEspnError(response) {
  const body = await response.text();
  if (/SubscriptionNotFoundException|AUTH_LEAGUE_NOT_VISIBLE/i.test(body)) {
    return new Error("ESPN could not find a subscription for this league and season. Open the league in ESPN first, then make sure the Season field matches that league (for example, 2025 rather than the current calendar year).");
  }
  return new Error(`ESPN returned ${response.status}: ${body.slice(0, 240)}`);
}
