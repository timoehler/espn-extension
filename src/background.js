const ESPN_API = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "loadLeague") {
    return false;
  }

  loadLeague(message.leagueId, message.seasonId)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

async function loadLeague(leagueId, seasonId) {
  const [s2, swid] = await Promise.all([
    chrome.cookies.get({ url: "https://fantasy.espn.com", name: "espn_s2" }),
    chrome.cookies.get({ url: "https://fantasy.espn.com", name: "SWID" })
  ]);
  if (!s2?.value || !swid?.value) {
    throw new Error("ESPN cookies were not found. Sign in to fantasy.espn.com and try again.");
  }

  const url = `${ESPN_API}/seasons/${seasonId}/segments/0/leagues/${encodeURIComponent(leagueId)}?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mSchedule&view=mStandings`;
  const response = await fetch(url, {
    headers: {
      "x-fantasy-filter": JSON.stringify({ players: { limit: 500 } })
    },
    credentials: "include"
  });
  if (!response.ok) {
    throw new Error(`ESPN returned ${response.status}. Check the league ID and season.`);
  }
  return response.json();
}
