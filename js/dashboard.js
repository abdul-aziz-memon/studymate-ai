import {
  loadActivityRecords,
  loadCoveredTopics,
  loadLeaderboardEntries,
  loadQuizRecords,
  getCompletedQuizCount,
  getSmartQuizScore,
  getStudyTimeSeconds,
  backfillLegacyXP,
  updateLeaderboardEntry
} from "./activity.js";
import { getUserProfile, isCompleteUserProfile } from "./user-profile.js";
import { getRankFromXP } from "./rank-system.mjs";
import { exportAllDataJSON, importAllDataJSON, initLocalDB } from "./local-db.js";

const accountName = document.getElementById("account-name");
const accountEmail = document.getElementById("account-email");
const accountAvatar = document.getElementById("account-avatar");
const welcomeName = document.getElementById("welcome-name");
const logoutButton = document.getElementById("logout-button");
const message = document.getElementById("dashboard-message");
const statsGrid = document.querySelector(".stats-grid");
const statsLoading = document.querySelector(".stats-loading");
const statItems = document.querySelectorAll(".stat-item");
const activityList = document.getElementById("activity-list");
const activityEmpty = document.getElementById("activity-empty");
const topicsList = document.getElementById("topics-list");
const topicsEmpty = document.getElementById("topics-empty");
const topicsMessage = document.getElementById("topics-message");
const leaderboardMessage = document.getElementById("leaderboard-message");
const gamesLeaderboard = document.getElementById("games-leaderboard");
const gamesLeaderboardEmpty = document.getElementById("games-leaderboard-empty");
const topicsLeaderboard = document.getElementById("topics-leaderboard");
const topicsLeaderboardEmpty = document.getElementById("topics-leaderboard-empty");
const studyTimeLeaderboard = document.getElementById("study-time-leaderboard");
const studyTimeLeaderboardEmpty = document.getElementById("study-time-leaderboard-empty");
const smartQuizLeaderboard = document.getElementById("smart-quiz-leaderboard");
const smartQuizLeaderboardEmpty = document.getElementById("smart-quiz-leaderboard-empty");
const xpLeaderboard = document.getElementById("xp-leaderboard");
const xpLeaderboardEmpty = document.getElementById("xp-leaderboard-empty");
const activeLeaderboardTitle = document.getElementById("active-leaderboard-title");
const leaderboardJumpButton = document.getElementById("leaderboard-jump-to-me");
const leaderboardSwitchButtons = document.querySelectorAll(".leaderboard-switch-button");
const leaderboardPanels = {
  games: document.getElementById("games-leaderboard-panel"),
  topics: document.getElementById("topics-leaderboard-panel"),
  "study-time": document.getElementById("study-time-leaderboard-panel"),
  "smart-quiz": document.getElementById("smart-quiz-leaderboard-panel"),
  xp: document.getElementById("xp-leaderboard-panel")
};
const leaderboardTitles = {
  games: "Games leaderboard",
  topics: "Topics leaderboard",
  "study-time": "Study time leaderboard",
  "smart-quiz": "Smart Quiz score leaderboard",
  xp: "Rank & XP leaderboard"
};
let activeLeaderboard = "games";
const sampleLeaderboardEntries = [
  { id: "sample-liam-carter", displayName: "Liam Carter", gameWins: 17, topicCount: 8, studySeconds: 900, smartQuizScore: 38 },
  { id: "sample-noah-bennett", displayName: "Noah Bennett", gameWins: 12, topicCount: 16, studySeconds: 600, smartQuizScore: 14 },
  { id: "sample-ethan-brooks", displayName: "Ethan Brooks", gameWins: 8, topicCount: 14, studySeconds: 1250, smartQuizScore: 47 },
  { id: "sample-mateo-rivera", displayName: "Mateo Rivera", gameWins: 19, topicCount: 11, studySeconds: 1800, smartQuizScore: 26 },
  { id: "sample-aiden-foster", displayName: "Aiden Foster", gameWins: 10, topicCount: 20, studySeconds: 2100, smartQuizScore: 9 },
  { id: "sample-arjun-shah", displayName: "Arjun Shah", gameWins: 15, topicCount: 7, studySeconds: 500, smartQuizScore: 41 },
  { id: "sample-caleb-turner", displayName: "Caleb Turner", gameWins: 5, topicCount: 13, studySeconds: 3000, smartQuizScore: 19 },
  { id: "sample-owen-parker", displayName: "Owen Parker", gameWins: 13, topicCount: 4, studySeconds: 100, smartQuizScore: 33 },
  { id: "sample-emma-hayes", displayName: "Emma Hayes", gameWins: 18, topicCount: 17, studySeconds: 3600, smartQuizScore: 50 },
  { id: "sample-ava-patel", displayName: "Ava Patel", gameWins: 9, topicCount: 12, studySeconds: 1450, smartQuizScore: 22 },
  { id: "sample-mia-cooper", displayName: "Mia Cooper", gameWins: 7, topicCount: 19, studySeconds: 725, smartQuizScore: 6 },
  { id: "sample-sofia-reed", displayName: "Sofia Reed", gameWins: 14, topicCount: 6, studySeconds: 2400, smartQuizScore: 30 },
  { id: "sample-layla-khan", displayName: "Layla Khan", gameWins: 11, topicCount: 15, studySeconds: 1800, smartQuizScore: 17 },
  { id: "sample-zoe-morgan", displayName: "Zoe Morgan", gameWins: 20, topicCount: 10, studySeconds: 3290, smartQuizScore: 44 },
  { id: "sample-isla-bennett", displayName: "Sir Studies-a-Lot", gameWins: 6, topicCount: 18, studySeconds: 6600, smartQuizScore: 11 }
];

function renderRankProgress(xp) {
  const rank = getRankFromXP(xp);
  const label = document.getElementById("rank-label");
  const total = document.getElementById("rank-xp");
  const progress = document.getElementById("rank-progress-track");
  const fill = document.getElementById("rank-progress-fill");
  const copy = document.getElementById("rank-progress-copy");
  label.textContent = rank.fullRankLabel;
  label.style.setProperty("--rank-color", rank.badgeColor);
  total.textContent = new Intl.NumberFormat().format(rank.currentXP);
  fill.style.width = `${rank.progressPercent}%`;
  progress.setAttribute("aria-valuenow", String(rank.progressPercent));
  copy.textContent = rank.nextTierXP === null
    ? "Legendary rank achieved — you are at the top."
    : `${rank.currentXP - rank.minTierXP} / ${rank.nextTierXP - rank.minTierXP} XP to ${getRankFromXP(rank.nextTierXP).fullRankLabel}`;
}

document.addEventListener("studymate:profile-updated", (event) => {
  const name = event.detail?.displayName;
  if (!name) {
    return;
  }
  accountName.textContent = name;
  accountAvatar.textContent = name.charAt(0).toUpperCase() || "S";
  welcomeName.textContent = name;
});

function formatDate(timestamp) {
  if (!Number.isFinite(timestamp)) {
    return "Date unavailable";
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(timestamp);
}

function formatDuration(seconds) {
  const duration = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${duration} ${duration === 1 ? "second" : "seconds"}`;
}

function createDetail(text) {
  const detail = document.createElement("p");
  detail.className = "activity-entry-details";
  detail.textContent = text;
  return detail;
}

function getActivityDescription(record) {
  if (record.type === "chat") {
    const messagesSent = Number(record.messagesSent) || 0;
    const messagesAnswered = Number(record.messagesAnswered) || 0;
    const messagesFailed = Number(record.messagesFailed) || 0;
    return {
      title: "Study chat",
      summary: `${messagesSent} ${messagesSent === 1 ? "message" : "messages"} sent · ${formatDuration(record.durationSeconds)}`,
      details: `${messagesAnswered} answered · ${messagesFailed} failed`
    };
  }

  const gameNames = {
    "tic-tac-toe": "Tic-tac-toe",
    memory: "Memory Match",
    "quick-math": "Quick Math"
  };
  const outcomes = {
    win: "Win",
    loss: "Loss",
    draw: "Draw",
    completed: "Completed",
    abandoned: "Left early"
  };
  const title = gameNames[record.game] || "Game";
  const details = record.details || {};
  const parts = [`Result: ${outcomes[record.outcome] || "In progress"}`];
  if (record.difficulty) {
    parts.push(`Difficulty: ${record.difficulty}`);
  }
  parts.push(`Duration: ${formatDuration(record.durationSeconds)}`);

  if (record.game === "tic-tac-toe" && Array.isArray(details.moves)) {
    parts.push(`Moves: ${details.moves.map(({ mark, cell, player }) => `${player === "ai" ? "AI" : "You"} ${mark} at ${Number(cell) + 1}`).join(", ") || "none"}`);
  } else if (record.game === "memory") {
    parts.push(`${Number(details.pairsFound) || 0} pairs found · ${Number(details.attempts) || 0} attempts · ${Number(details.flips) || 0} card flips`);
    if (Array.isArray(details.moves) && details.moves.length) {
      parts.push(`Card picks: ${details.moves.map(({ card, face }) => `${Number(card) + 1} (${face})`).join(", ")}`);
    }
  } else if (record.game === "quick-math") {
    parts.push(`${Number(details.correct) || 0} correct · ${Number(details.incorrect) || 0} incorrect`);
    if (Array.isArray(details.rounds) && details.rounds.length) {
      parts.push(`Answers: ${details.rounds.map(({ question, selected, answer, correct }) => `${question} = ${selected}${correct ? " ✓" : ` (answer: ${answer})`}`).join("; ")}`);
    }
  }

  return {
    title,
    summary: outcomes[record.outcome] || "In progress",
    details: parts.join(" · ")
  };
}

function renderActivity(records) {
  const visibleRecords = records.filter((record) => (
    record.type !== "chat"
    || (Array.isArray(record.conversationIds) && record.conversationIds.length > 0)
    || Boolean(record.conversationId)
  ));
  const games = visibleRecords.filter((record) => record.type === "game");
  const chats = visibleRecords.filter((record) => record.type === "chat");
  const wins = games.filter((record) => record.outcome === "win").length;
  const losses = games.filter((record) => record.outcome === "loss").length;
  const draws = games.filter((record) => record.outcome === "draw").length;
  const gameSeconds = Math.floor(games.reduce((total, record) => total + (
    Number.isFinite(record.durationMs) ? record.durationMs : (Number(record.durationSeconds) || 0) * 1000
  ), 0) / 1000);
  const chatSeconds = Math.floor(chats.reduce((total, record) => total + (
    Number.isFinite(record.durationMs) ? record.durationMs : (Number(record.durationSeconds) || 0) * 1000
  ), 0) / 1000);
  const messagesSent = chats.reduce((total, record) => total + (Number(record.messagesSent) || 0), 0);
  const conversationIds = new Set(chats.flatMap((record) => (
    Array.isArray(record.conversationIds)
      ? record.conversationIds
      : record.conversationId
        ? [record.conversationId]
        : []
  )));

  document.getElementById("games-played").textContent = String(games.length);
  document.getElementById("games-won").textContent = String(wins);
  document.getElementById("games-results-note").textContent = `${losses} ${losses === 1 ? "loss" : "losses"} · ${draws} ${draws === 1 ? "draw" : "draws"}`;
  document.getElementById("game-time").textContent = `${gameSeconds} sec`;
  document.getElementById("chat-messages-count").textContent = String(messagesSent);
  document.getElementById("chat-time").textContent = `${chatSeconds} sec`;
  document.getElementById("chat-sessions").textContent = String(conversationIds.size);

  const sortedRecords = [...visibleRecords].sort((first, second) => (second.startedAtMs || 0) - (first.startedAtMs || 0));
  activityList.replaceChildren();
  activityEmpty.hidden = sortedRecords.length > 0;

  sortedRecords.forEach((record) => {
    const description = getActivityDescription(record);
    const item = document.createElement("li");
    item.className = "activity-entry";
    const heading = document.createElement("div");
    heading.className = "activity-entry-heading";
    const title = document.createElement("h3");
    title.className = "activity-entry-title";
    title.textContent = description.title;
    const date = document.createElement("time");
    date.className = "activity-entry-date";
    if (Number.isFinite(record.startedAtMs)) {
      date.dateTime = new Date(record.startedAtMs).toISOString();
    }
    date.textContent = formatDate(record.startedAtMs);
    heading.append(title, date);
    const summary = document.createElement("p");
    summary.className = "activity-entry-summary";
    summary.textContent = description.summary;
    item.append(heading, summary, createDetail(description.details));
    activityList.append(item);
  });
}

function finishStatsLoading() {
  statsGrid.setAttribute("aria-busy", "false");
  statsLoading.hidden = true;
  statItems.forEach((item) => {
    item.hidden = false;
  });
}

function renderCoveredTopics(topics) {
  topicsList.replaceChildren();
  topicsEmpty.hidden = topics.length > 0;

  topics.forEach((topic, index) => {
    const row = document.createElement("li");
    row.className = "topic-row";
    const mark = document.createElement("span");
    mark.className = `topic-mark topic-mark-${["blue", "rose", "gold"][index % 3]}`;
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = topic.title.split(/\s+/).slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();

    const copy = document.createElement("span");
    copy.className = "topic-copy";
    const title = document.createElement("strong");
    title.textContent = topic.title;
    const date = document.createElement("small");
    date.textContent = `Covered ${formatDate(topic.coveredAtMs)}`;
    copy.append(title, date);
    row.append(mark, copy);
    topicsList.append(row);
  });
}

function updateLeaderboardJumpButton() {
  const panel = leaderboardPanels[activeLeaderboard];
  const currentUserRow = panel.querySelector(".leaderboard-entry-current");
  if (!currentUserRow) {
    leaderboardJumpButton.hidden = true;
    leaderboardJumpButton.disabled = true;
    return;
  }

  const rowBounds = currentUserRow.getBoundingClientRect();
  const listBounds = currentUserRow.closest(".leaderboard-list").getBoundingClientRect();
  const rowIsVisible = rowBounds.bottom > Math.max(0, listBounds.top)
    && rowBounds.top < Math.min(window.innerHeight, listBounds.bottom);
  leaderboardJumpButton.disabled = false;
  leaderboardJumpButton.hidden = rowIsVisible;
}

function renderLeaderboardList(list, emptyMessage, entries, scoreKey, singularScoreLabel, pluralScoreLabel, currentUserId) {
  const rankedEntries = entries
    .filter((entry) => scoreKey === "xp"
      ? entry.xp > 0 || entry.id === currentUserId
      : entry[scoreKey] > 0)
    .sort((first, second) => (
      second[scoreKey] - first[scoreKey]
      || first.displayName.localeCompare(second.displayName)
    ));

  list.replaceChildren();
  emptyMessage.hidden = rankedEntries.length > 0;
  rankedEntries.forEach((entry, index) => {
    const row = document.createElement("li");
    const isCurrentUser = entry.id === currentUserId;
    row.className = `leaderboard-entry${isCurrentUser ? " leaderboard-entry-current" : ""}`;

    const rank = document.createElement("span");
    rank.className = "leaderboard-rank";
    if (index < 3) {
      rank.classList.add(`leaderboard-rank-${index + 1}`);
    }
    rank.textContent = String(index + 1);
    rank.setAttribute("aria-label", `Rank ${index + 1}`);

    const identity = document.createElement("span");
    identity.className = "leaderboard-identity";
    const name = document.createElement("strong");
    name.className = "leaderboard-name";
    name.textContent = entry.displayName;
    identity.append(name);
    const rankBadgeInfo = getRankFromXP(entry.xp);
    const tierBadge = document.createElement("span");
    tierBadge.className = "leaderboard-tier-badge";
    tierBadge.textContent = rankBadgeInfo.fullRankLabel;
    tierBadge.style.setProperty("--rank-color", rankBadgeInfo.badgeColor);
    identity.append(tierBadge);

    if (isCurrentUser) {
      const badge = document.createElement("span");
      badge.className = "leaderboard-badge leaderboard-badge-current";
      badge.textContent = "YOU";
      identity.append(badge);
    }

    const score = document.createElement("span");
    score.className = "leaderboard-score";
    score.textContent = scoreKey === "studySeconds"
      ? `${new Intl.NumberFormat().format(entry[scoreKey])} sec`
      : scoreKey === "xp"
        ? `${new Intl.NumberFormat().format(entry[scoreKey])} XP`
      : `${entry[scoreKey]} ${entry[scoreKey] === 1 ? singularScoreLabel : pluralScoreLabel}`;

    row.append(rank, identity, score);
    list.append(row);
  });
}

function renderLeaderboards(entries, currentUserEntry) {
  const leaderboardEntries = [
    ...sampleLeaderboardEntries,
    ...entries.filter((entry) => entry.id !== currentUserEntry.id),
    currentUserEntry
  ];
  renderLeaderboardList(gamesLeaderboard, gamesLeaderboardEmpty, leaderboardEntries, "gameWins", "win", "wins", currentUserEntry.id);
  renderLeaderboardList(topicsLeaderboard, topicsLeaderboardEmpty, leaderboardEntries, "topicCount", "topic", "topics", currentUserEntry.id);
  renderLeaderboardList(studyTimeLeaderboard, studyTimeLeaderboardEmpty, leaderboardEntries, "studySeconds", "second", "seconds", currentUserEntry.id);
  renderLeaderboardList(smartQuizLeaderboard, smartQuizLeaderboardEmpty, leaderboardEntries, "smartQuizScore", "point", "points", currentUserEntry.id);
  renderLeaderboardList(xpLeaderboard, xpLeaderboardEmpty, leaderboardEntries, "xp", "XP", "XP", currentUserEntry.id);
  updateLeaderboardJumpButton();
}

function showLeaderboard(boardName) {
  if (!leaderboardPanels[boardName]) {
    return;
  }
  activeLeaderboard = boardName;
  activeLeaderboardTitle.textContent = leaderboardTitles[boardName];
  leaderboardSwitchButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.leaderboard === boardName));
  });
  Object.entries(leaderboardPanels).forEach(([name, panel]) => {
    panel.hidden = name !== boardName;
  });
  updateLeaderboardJumpButton();
}

leaderboardSwitchButtons.forEach((button) => {
  button.addEventListener("click", () => showLeaderboard(button.dataset.leaderboard));
});

leaderboardJumpButton.addEventListener("click", () => {
  const currentUserRow = leaderboardPanels[activeLeaderboard].querySelector(".leaderboard-entry-current");
  if (!currentUserRow) {
    updateLeaderboardJumpButton();
    return;
  }

  currentUserRow.scrollIntoView({ behavior: "smooth", block: "center" });
  currentUserRow.classList.remove("leaderboard-entry-highlight");
  void currentUserRow.offsetWidth;
  currentUserRow.classList.add("leaderboard-entry-highlight");
  window.setTimeout(() => currentUserRow.classList.remove("leaderboard-entry-highlight"), 1800);
  window.requestAnimationFrame(updateLeaderboardJumpButton);
});

window.addEventListener("scroll", updateLeaderboardJumpButton, { passive: true });
window.addEventListener("resize", updateLeaderboardJumpButton);
Object.values(leaderboardPanels).forEach((panel) => {
  panel.querySelector(".leaderboard-list").addEventListener("scroll", updateLeaderboardJumpButton, { passive: true });
});

async function initializeDashboard() {
    const user = { uid: "current_user", email: "" };
    const storage = await initLocalDB();
    let profile;
    try {
      profile = await getUserProfile();
    } catch (error) {
      console.error("Could not load the current user's study profile.", error);
      message.textContent = `Could not load your profile: ${error.message}`;
      finishStatsLoading();
      return;
    }
    if (!isCompleteUserProfile(profile)) {
      window.location.replace("login.html");
      return;
    }

    const name = profile.displayName || profile.name;
    const initial = name.charAt(0).toUpperCase() || "S";
    accountName.textContent = name;
    accountEmail.textContent = user.email || "";
    accountAvatar.textContent = initial;
    welcomeName.textContent = name;
    renderRankProgress(profile.xp);

    const [activityResult, topicsResult, quizResult] = await Promise.allSettled([
      loadActivityRecords(),
      loadCoveredTopics(),
      loadQuizRecords()
    ]);
    if (activityResult.status === "fulfilled") {
      renderActivity(activityResult.value);
      message.textContent = "";
    } else {
      console.error("Could not load dashboard activity.", activityResult.reason);
      message.textContent = `Could not load activity: ${activityResult.reason.message}`;
    }
    if (quizResult.status === "fulfilled") {
      document.getElementById("quizzes-completed").textContent = String(getCompletedQuizCount(quizResult.value));
      document.getElementById("smart-quiz-score").textContent = String(getSmartQuizScore(quizResult.value));
    } else {
      console.error("Could not load Smart Quiz stats.", quizResult.reason);
      message.textContent = [message.textContent, "Could not load Smart Quiz stats: " + (quizResult.reason.message || quizResult.reason)].filter(Boolean).join(" ");
    }
    finishStatsLoading();
    if (topicsResult.status === "fulfilled") {
      renderCoveredTopics(topicsResult.value);
      topicsMessage.textContent = "";
    } else {
      console.error("Could not load covered topics.", topicsResult.reason);
      topicsMessage.textContent = `Could not load topics: ${topicsResult.reason.message}`;
    }

    let dashboardXP = profile.xp;
    let updateError = null;
    if (activityResult.status === "fulfilled" && topicsResult.status === "fulfilled" && quizResult.status === "fulfilled") {
      try {
        dashboardXP = await backfillLegacyXP(topicsResult.value, activityResult.value, quizResult.value);
        renderRankProgress(dashboardXP);
      } catch (error) {
        console.error("Could not recalculate existing study XP.", error);
        message.textContent = `Could not recalculate existing XP: ${error.message}`;
        updateError = error;
      }
      try {
        await updateLeaderboardEntry(name, activityResult.value, topicsResult.value, quizResult.value, dashboardXP);
      } catch (error) {
        console.error("Could not update your leaderboard scores.", error);
        updateError = updateError || error;
      }
    } else {
      updateError = new Error("Some dashboard data could not be loaded, so your leaderboard may be out of date.");
    }

    const currentUserEntry = {
      id: user.uid,
      displayName: name,
      gameWins: activityResult.status === "fulfilled"
        ? activityResult.value.filter((record) => record.type === "game" && record.outcome === "win").length
        : 0,
      topicCount: topicsResult.status === "fulfilled" ? topicsResult.value.length : 0,
      studySeconds: activityResult.status === "fulfilled" ? getStudyTimeSeconds(activityResult.value) : 0,
      smartQuizScore: quizResult.status === "fulfilled" ? getSmartQuizScore(quizResult.value) : 0,
      xp: dashboardXP
    };

    try {
      renderLeaderboards(await loadLeaderboardEntries(), currentUserEntry);
      leaderboardMessage.textContent = updateError
        ? `Your ranking may be out of date: ${updateError.message}`
        : "";
    } catch (error) {
      console.error("Could not load leaderboards.", error);
      renderLeaderboards([], currentUserEntry);
      leaderboardMessage.textContent = `Could not load leaderboards: ${error.message}`;
    }
    if (!storage.persistent && !message.textContent) {
      message.textContent = "IndexedDB is unavailable; your data is using temporary session storage.";
    }
}

void initializeDashboard();

logoutButton.addEventListener("click", () => window.location.replace("login.html"));

const exportButton = document.getElementById("export-backup");
const importInput = document.getElementById("import-backup-file");
const backupStatus = document.getElementById("backup-status");

exportButton?.addEventListener("click", async () => {
  exportButton.disabled = true;
  backupStatus.textContent = "";
  try {
    const backup = await exportAllDataJSON();
    const url = URL.createObjectURL(new Blob([backup], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `studymate-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    backupStatus.textContent = "Backup downloaded.";
  } catch (error) {
    backupStatus.textContent = `Could not export backup: ${error.message}`;
  } finally {
    exportButton.disabled = false;
  }
});

importInput?.addEventListener("change", async () => {
  const file = importInput.files?.[0];
  if (!file) return;
  backupStatus.textContent = "";
  try {
    const result = await importAllDataJSON(await file.text());
    backupStatus.textContent = `Restored ${result.imported} records. Reloading your dashboard...`;
    window.setTimeout(() => window.location.reload(), 500);
  } catch (error) {
    backupStatus.textContent = `Could not import backup: ${error.message}`;
    importInput.value = "";
  }
});
