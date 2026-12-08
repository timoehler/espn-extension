const $ = (selector) => document.querySelector(selector);
const seasonInput = $("#seasonId");
let leagueData;
let selectedWeek = 0;

seasonInput.value = String(new Date().getFullYear());

document.addEventListener("DOMContentLoaded", async () => {
  const saved = await chrome.storage.local.get(["leagueId", "seasonId", "leagueData"]);
  if (saved.leagueId) $("#leagueId").value = saved.leagueId;
  if (saved.seasonId) seasonInput.value = saved.seasonId;
  if (saved.leagueData) showDashboard(saved.leagueData);
  detectLeagueFromTab();
});

$("#loadButton").addEventListener("click", load);
$("#refreshButton").addEventListener("click", load);
$("#settingsButton").addEventListener("click", () => $("#setup").classList.toggle("hidden"));
$("#forgetButton").addEventListener("click", async () => {
  await chrome.storage.local.clear();
  leagueData = null;
  $("#dashboard").classList.add("hidden");
  $("#setup").classList.remove("hidden");
  $("#connectionStatus").textContent = "Not connected";
});
document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((item) => item.classList.toggle("active", item === tab));
  $("#scoresView").classList.toggle("hidden", tab.dataset.view !== "scores");
  $("#tradesView").classList.toggle("hidden", tab.dataset.view !== "trades");
}));

async function detectLeagueFromTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const match = tab?.url?.match(/[?&]leagueId=(\d+)/i) || tab?.url?.match(/\/(\d+)(?:[/?#]|$)/);
  if (!$("#leagueId").value && match?.[1]) {
    $("#leagueId").value = match[1];
    $("#detectedLeague").textContent = `Detected league ${match[1]} from the active ESPN tab.`;
    $("#detectedLeague").classList.remove("hidden");
  }
}

async function load() {
  const leagueId = $("#leagueId").value.trim();
  const seasonId = seasonInput.value.trim();
  setError("");
  if (!leagueId || !/^\d+$/.test(seasonId)) {
    setError("Enter a numeric league ID and season.");
    return;
  }
  $("#loadButton").disabled = true;
  $("#loadButton").textContent = "Loading ESPN data…";
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = await chrome.runtime.sendMessage({ type: "loadLeague", leagueId, seasonId, tabId: activeTab?.id, tabUrl: activeTab?.url });
    if (!result.ok) throw new Error(result.error);
    await chrome.storage.local.set({ leagueId, seasonId, leagueData: result.data });
    showDashboard(result.data);
  } catch (error) {
    setError(error.message);
  } finally {
    $("#loadButton").disabled = false;
    $("#loadButton").innerHTML = 'Build my insights <span>→</span>';
  }
}

function showDashboard(data) {
  leagueData = data;
  $("#setup").classList.add("hidden");
  $("#dashboard").classList.remove("hidden");
  $("#leagueName").textContent = data.settings?.name || "League insights";
  $("#connectionStatus").textContent = `Connected · ${data.seasonId || seasonInput.value}`;
  renderScores(data);
  renderTrades(data);
}

function teams(data) { return data.teams || data.members || []; }
function teamName(team) { return team.location && team.nickname ? `${team.location} ${team.nickname}` : team.name || team.abbrev || `Team ${team.id}`; }
function roster(team) { return team.roster?.entries || team.roster || []; }
function position(entry) { return entry.playerPoolEntry?.player?.defaultPosition || entry.player?.defaultPosition || entry.player?.position || "UTIL"; }
function playerName(entry) { const player = entry.playerPoolEntry?.player || entry.player || {}; return player.fullName || player.name || "Unknown player"; }
function points(entry, week) {
  const stats = entry.playerPoolEntry?.player?.stats || entry.player?.stats || [];
  const stat = stats.find((item) => Number(item.scoringPeriodId) === week && item.statSourceId !== 1) || stats.find((item) => Number(item.scoringPeriodId) === week);
  return Number(stat?.appliedTotal ?? stat?.appliedProjectedTotal ?? stat?.points ?? 0);
}
function weeklyPoints(entry) {
  const stats = entry.playerPoolEntry?.player?.stats || entry.player?.stats || [];
  return stats.filter((item) => item.statSourceId !== 1).reduce((sum, item) => sum + Number(item.appliedTotal || item.points || 0), 0);
}

function scoreByPosition(data) {
  const result = new Map();
  teams(data).forEach((team) => roster(team).forEach((entry) => {
    const pos = position(entry);
    const current = result.get(pos) || { total: 0, teams: new Map() };
    const total = selectedWeek ? points(entry, selectedWeek) : weeklyPoints(entry);
    current.total += total;
    current.teams.set(team.id, (current.teams.get(team.id) || 0) + total);
    result.set(pos, current);
  }));
  return [...result.entries()].map(([pos, value]) => ({ pos, ...value, average: value.total / Math.max(teams(data).length, 1) })).sort((a, b) => b.average - a.average);
}

function renderScores(data) {
  const teamList = teams(data);
  const myTeam = teamList.find((team) => team.isMyTeam) || teamList[0];
  const positionScores = scoreByPosition(data);
  const myTotal = roster(myTeam).reduce((sum, entry) => sum + (selectedWeek ? points(entry, selectedWeek) : weeklyPoints(entry)), 0);
  const leagueAverage = teamList.length ? positionScores.reduce((sum, item) => sum + item.average, 0) : 0;
  const availableWeeks = [...new Set(roster(myTeam).flatMap((entry) => (entry.playerPoolEntry?.player?.stats || entry.player?.stats || []).map((stat) => Number(stat.scoringPeriodId)).filter(Boolean)))].sort((a, b) => a - b);
  $("#scoresView").innerHTML = `<div class="chart-card week-picker"><label>Scoring period <select id="weekSelect"><option value="0">Full season</option>${availableWeeks.map((week) => `<option value="${week}" ${week === selectedWeek ? "selected" : ""}>Week ${week}</option>`).join("")}</select></label></div><div class="metrics">
    <div class="metric"><small>${selectedWeek ? `MY WEEK ${selectedWeek}` : "MY SEASON"}</small><strong>${Math.round(myTotal)}</strong><small>points</small></div>
    <div class="metric"><small>TEAMS</small><strong>${teamList.length}</strong><small>in league</small></div>
    <div class="metric"><small>AVG / POS</small><strong>${Math.round(leagueAverage / Math.max(positionScores.length, 1))}</strong><small>points</small></div>
  </div>
  <div class="chart-card"><h3>${selectedWeek ? `Week ${selectedWeek} points by position` : "Season points by position"}</h3><p class="muted">Your roster vs the league average · starters and bench with ESPN stats</p>${positionScores.length ? positionScores.map((item) => {
    const mine = item.teams.get(myTeam?.id) || 0;
    const max = Math.max(...positionScores.map((value) => value.average), mine, 1);
    return `<div class="bar-row"><strong>${item.pos}</strong><div class="bar-track" title="You: ${Math.round(mine)} · Average: ${Math.round(item.average)}"><div class="bar" style="width:${Math.min(100, mine / max * 100)}%"></div></div><em>${Math.round(mine)} / ${Math.round(item.average)}</em></div>`;
  }).join("") : '<div class="empty">ESPN did not return roster scoring stats for this league.</div>'}<div class="legend"><span>Your team</span><span>Hover for league average</span></div></div>
  <div class="chart-card"><h3>${selectedWeek ? `Week ${selectedWeek} lens` : "Season lens"}</h3><p class="muted">This follows the players you actually rostered, so QB changes and position swaps are reflected automatically.</p><div class="empty">${selectedWeek ? "Compare this week against every team using the bars above." : "Choose a scoring period above to drill into a single week."}</div></div>`;
  $("#weekSelect").addEventListener("change", (event) => {
    selectedWeek = Number(event.target.value);
    renderScores(data);
  });
}

function renderTrades(data) {
  const teamList = teams(data);
  const mine = teamList.find((team) => team.isMyTeam) || teamList[0];
  const myPlayers = roster(mine).map((entry) => ({ entry, value: projectedValue(entry) }));
  const ideas = [];
  teamList.filter((team) => team.id !== mine?.id).forEach((team) => {
    roster(team).forEach((theirEntry) => {
      const theirValue = projectedValue(theirEntry);
      const target = myPlayers.find((item) => {
        if (position(item.entry) !== position(theirEntry)) return false;
        const ourOutgoing = item.value / positionAverage(mine, position(item.entry));
        const ourIncoming = theirValue / positionAverage(mine, position(theirEntry));
        const theirOutgoing = theirValue / positionAverage(team, position(theirEntry));
        const theirIncoming = item.value / positionAverage(team, position(item.entry));
        return ourIncoming > ourOutgoing * 1.05 && theirIncoming > theirOutgoing * 1.05;
      });
      if (target) ideas.push({ team: teamName(team), give: playerName(target.entry), get: playerName(theirEntry), gain: Math.round(theirValue - target.value) });
    });
  });
  $("#tradesView").innerHTML = `<div class="chart-card"><h3>Mutual-benefit trade ideas</h3><p class="muted">A starting point based on roster scarcity and per-week scoring. Confirm projections and settings before offering.</p></div>${ideas.slice(0, 8).map((idea) => `<div class="trade-card"><div><h3>Offer ${idea.give} → ${idea.team}</h3><p>Ask for ${idea.get} · similar position</p></div><div class="trade-value">+${idea.gain}<small>projected edge</small></div></div>`).join("") || '<div class="chart-card empty">No clear two-sided opportunities yet. Load a league with player stats, or revisit after another scoring week.</div>'}`;
}

function setError(message) { $("#error").textContent = message; $("#error").classList.toggle("hidden", !message); }

function projectedValue(entry) {
  const stats = entry.playerPoolEntry?.player?.stats || entry.player?.stats || [];
  const projected = stats.filter((item) => Number(item.statSourceId) === 1);
  if (projected.length) {
    return projected.reduce((sum, item) => sum + Number(item.appliedProjectedTotal ?? item.appliedTotal ?? item.points ?? 0), 0);
  }
  return weeklyPoints(entry) / Math.max(1, stats.length);
}

function positionAverage(team, pos) {
  const values = roster(team).filter((entry) => position(entry) === pos).map(projectedValue);
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}
