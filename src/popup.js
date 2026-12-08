const $ = (selector) => document.querySelector(selector);
const seasonInput = $("#seasonId");
let leagueData;
let selectedWeek = 0;

seasonInput.value = String(new Date().getFullYear());

document.addEventListener("DOMContentLoaded", async () => {
  const saved = await chrome.storage.local.get(["leagueId", "seasonId"]);
  await chrome.storage.local.remove("leagueData");
  if (saved.leagueId) $("#leagueId").value = saved.leagueId;
  if (saved.seasonId) seasonInput.value = saved.seasonId;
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
    await chrome.storage.local.set({ leagueId, seasonId });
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
function teamRecord(team) {
  const record = team.record?.overall || team.record || {};
  return {
    wins: Number(record.wins ?? team.wins ?? 0),
    losses: Number(record.losses ?? team.losses ?? 0),
    ties: Number(record.ties ?? team.ties ?? 0)
  };
}
function teamPoints(team, type) {
  const record = team.record?.overall || team.record || {};
  const key = type === "against" ? "pointsAgainst" : "pointsFor";
  return Number(team[key] ?? record[key] ?? team.points?.[type] ?? 0);
}
function teamScores(team) {
  if (Array.isArray(team.scores)) return team.scores.map(Number).filter(Number.isFinite);
  return (team.schedule || []).map((matchup) => {
    const isHome = matchup.home?.teamId === team.id || matchup.home?.teamId === team.teamId;
    return Number(isHome ? matchup.home?.totalPoints ?? matchup.home?.points : matchup.away?.totalPoints ?? matchup.away?.points);
  }).filter(Number.isFinite);
}
function positionCounts(team) {
  return roster(team).reduce((counts, entry) => {
    const pos = position(entry);
    counts[pos] = (counts[pos] || 0) + 1;
    return counts;
  }, {});
}
function renderLeagueInsights(teamList, myTeam) {
  const standings = [...teamList].sort((a, b) => teamPoints(b, "for") - teamPoints(a, "for"));
  const myRank = standings.findIndex((team) => team.id === myTeam?.id) + 1;
  const scores = teamScores(myTeam);
  const myRecord = teamRecord(myTeam);
  const allPlayWins = scores.length ? scores.reduce((wins, score) => wins + teamList.filter((team) => score > (teamScores(team)[scores.indexOf(score)] ?? -1)).length, 0) / Math.max(teamList.length - 1, 1) : 0;
  const luck = scores.length ? myRecord.wins - allPlayWins : null;
  const bestWeek = scores.length ? Math.max(...scores) : 0;
  const avgCounts = {};
  teamList.forEach((team) => Object.entries(positionCounts(team)).forEach(([pos, count]) => {
    avgCounts[pos] = (avgCounts[pos] || 0) + count / Math.max(teamList.length, 1);
  }));
  const weakPosition = Object.entries(avgCounts).sort((a, b) => (positionCounts(myTeam)[a[0]] || 0) - a[1] - ((positionCounts(myTeam)[b[0]] || 0) - b[1]))[0];
  return `<div class="insight-grid">
    <div class="insight-card"><small>POWER SNAPSHOT</small><strong>#${myRank || "—"} <span>by points</span></strong><p>${Math.round(teamPoints(myTeam, "for"))} points for</p></div>
    <div class="insight-card"><small>SCHEDULE LUCK</small><strong>${luck === null ? "—" : `${luck >= 0 ? "+" : ""}${luck.toFixed(1)}`} <span>wins</span></strong><p>actual vs all-play pace</p></div>
    <div class="insight-card"><small>BEST WEEK</small><strong>${bestWeek ? Math.round(bestWeek) : "—"}</strong><p>highest team score</p></div>
    <div class="insight-card"><small>ROSTER SIGNAL</small><strong>${weakPosition ? weakPosition[0] : "—"} <span>thin</span></strong><p>${weakPosition ? `${Math.max(0, Math.round(weakPosition[1] - (positionCounts(myTeam)[weakPosition[0]] || 0)))} below league roster average` : "Position data unavailable"}</p></div>
  </div>`;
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
  ${renderLeagueInsights(teamList, myTeam)}
  <div class="chart-card"><h3>${selectedWeek ? `Week ${selectedWeek} lens` : "Season lens"}</h3><p class="muted">The snapshot compares your record with an all-play schedule and highlights roster construction signals ESPN hides.</p></div>`;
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
  const needs = tradeNeeds(teamList, mine);
  $("#tradesView").innerHTML = `<div class="chart-card"><h3>Mutual-benefit trade ideas</h3><p class="muted">Signals combine projected/scored value with roster scarcity. Confirm news and settings before offering.</p></div>${ideas.slice(0, 8).map((idea) => `<div class="trade-card"><div><h3>Offer ${idea.give} → ${idea.team}</h3><p>Ask for ${idea.get} · similar position</p></div><div class="trade-value">+${idea.gain}<small>projected edge</small></div></div>`).join("") || needs.map((need) => `<div class="trade-card"><div><h3>${need.pos} need</h3><p>${need.partner} has roster depth · explore a ${need.pos} swap</p></div><div class="trade-value">${need.gap}<small>roster gap</small></div></div>`).join("") || '<div class="chart-card empty">Your roster is balanced against the league right now.</div>'}`;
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
function tradeNeeds(teamList, mine) {
  const mineCounts = positionCounts(mine);
  const average = {};
  teamList.forEach((team) => Object.entries(positionCounts(team)).forEach(([pos, count]) => {
    average[pos] = (average[pos] || 0) + count / Math.max(teamList.length, 1);
  }));
  return Object.entries(average).filter(([pos, value]) => value - (mineCounts[pos] || 0) >= 1).slice(0, 3).map(([pos, value]) => {
    const partner = teamList.filter((team) => team.id !== mine?.id && (positionCounts(team)[pos] || 0) > value).sort((a, b) => (positionCounts(b)[pos] || 0) - (positionCounts(a)[pos] || 0))[0];
    return partner ? { pos, partner: teamName(partner), gap: `-${Math.round(value - (mineCounts[pos] || 0))}` } : null;
  }).filter(Boolean);
}
