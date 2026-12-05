import {
  getAllTopics,
  getUserProfile as readUserProfile,
  saveTopicAndUpdateProfile,
  updateUserProfile
} from "./local-db.js";
import { calculateLegacyXP, getRankFromXP, MAX_XP, XP_DAILY_LIMITS, XP_REWARDS } from "./rank-system.mjs";

function getUtcDateKey(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function dispatchXpAwarded(awardedXp, reason) {
  if (awardedXp > 0 && typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent("studymate:xp-awarded", {
      detail: { xp: awardedXp, reason }
    }));
  }
}

export async function getCurrentUser() {
  const profile = await readUserProfile();
  return { uid: "current_user", displayName: profile.displayName || profile.name || "", email: "", isLocal: true };
}

async function updateXp(rewardType, requestedXp, reason) {
  const now = Date.now();
  const dateKey = getUtcDateKey(now);
  let reward = 0;
  await updateUserProfile((profile) => {
    const sameDay = profile.xpDailyDate === dateKey;
    const daily = {
      chatMessageXpToday: sameDay && Number.isSafeInteger(profile.chatMessageXpToday) ? profile.chatMessageXpToday : 0,
      activeChatMinutesToday: sameDay && Number.isSafeInteger(profile.activeChatMinutesToday) ? profile.activeChatMinutesToday : 0,
      quizXpToday: sameDay && Number.isSafeInteger(profile.quizXpToday) ? profile.quizXpToday : 0
    };
    let changed = {};
    if (rewardType === "chatMessages") {
      const lastMessageAt = sameDay && Number.isSafeInteger(profile.chatXpLastAtMs) ? profile.chatXpLastAtMs : 0;
      if (daily.chatMessageXpToday < XP_DAILY_LIMITS.chatMessages && now - lastMessageAt >= 60000) {
        reward = Math.min(requestedXp, XP_DAILY_LIMITS.chatMessages - daily.chatMessageXpToday);
        daily.chatMessageXpToday += reward;
        changed = { chatXpLastAtMs: now };
      }
    } else if (rewardType === "activeChatMinutes") {
      const minutes = Math.min(requestedXp, XP_DAILY_LIMITS.activeChatMinutes - daily.activeChatMinutesToday);
      const awardedMinutes = Math.max(0, minutes);
      reward = awardedMinutes * XP_REWARDS.activeChatMinute;
      daily.activeChatMinutesToday += awardedMinutes;
      changed = { activeChatSeconds: (profile.activeChatSeconds || 0) + awardedMinutes * 60 };
    } else if (rewardType === "quiz") {
      reward = Math.max(0, Math.min(requestedXp, XP_DAILY_LIMITS.quizXP - daily.quizXpToday));
      daily.quizXpToday += reward;
      changed = { mcqCorrectCount: (profile.mcqCorrectCount || 0) + Math.floor(reward / XP_REWARDS.correctAnswer) };
    }
    if (reward === 0 && sameDay) return profile;
    const xp = Math.min(MAX_XP, (Number.isSafeInteger(profile.xp) && profile.xp >= 0 ? profile.xp : 0) + reward);
    return {
      ...profile,
      ...changed,
      ...daily,
      xpDailyDate: dateKey,
      xp,
      rank: getRankFromXP(xp).fullRankLabel,
      ...(rewardType === "chatMessages" && !sameDay ? { chatXpLastAtMs: 0 } : {})
    };
  });
  dispatchXpAwarded(reward, reason);
  return reward;
}

export async function awardChatMessageXp(message) {
  const meaningfulText = typeof message === "string" ? message.replace(/\s+/g, " ").trim() : "";
  if (meaningfulText.length < 12 || !/[\p{L}\p{N}]/u.test(meaningfulText)) return 0;
  return updateXp("chatMessages", XP_REWARDS.chatMessage, "chat message");
}

export async function awardActiveChatXp(activeMinutes) {
  if (!Number.isSafeInteger(activeMinutes) || activeMinutes <= 0) return 0;
  return updateXp("activeChatMinutes", activeMinutes, "active study time");
}

export async function awardQuizXp(correctAnswers) {
  if (!Number.isSafeInteger(correctAnswers) || correctAnswers <= 0) return 0;
  return updateXp("quiz", correctAnswers * XP_REWARDS.correctAnswer, "correct answers");
}

export async function backfillLegacyXP(topics, activityRecords, quizzes) {
  if (!Array.isArray(topics) || !Array.isArray(activityRecords) || !Array.isArray(quizzes)) {
    throw new Error("Existing study progress could not be calculated.");
  }
  const legacyXP = calculateLegacyXP({ topics, activityRecords, quizzes });
  let xp;
  await updateUserProfile((profile) => {
    xp = Math.min(MAX_XP, Math.max(Number.isSafeInteger(profile.xp) ? profile.xp : 0, legacyXP));
    return {
      ...profile,
      xp,
      rank: getRankFromXP(xp).fullRankLabel,
      topicsLearnedCount: Math.max(profile.topicsLearnedCount || 0, topics.length),
      chatMessagesCount: Math.max(profile.chatMessagesCount || 0, activityRecords
        .filter((record) => record.type === "chat")
        .reduce((total, record) => total + (Number(record.messagesSent) || 0), 0)),
      activeChatSeconds: Math.max(profile.activeChatSeconds || 0, getStudyTimeSeconds(activityRecords))
    };
  });
  return xp;
}

export async function saveActivityRecord(activityId, record) {
  if (typeof activityId !== "string" || !activityId || !record || typeof record !== "object") {
    throw new Error("Activity data is invalid.");
  }
  const nextRecord = { ...record, id: activityId, updatedAt: Date.now() };
  await updateUserProfile((profile) => {
    const records = Array.isArray(profile.activityRecords) ? profile.activityRecords : [];
    const nextRecords = [...records.filter((item) => item.id !== activityId), nextRecord];
    const chats = nextRecords.filter((item) => item.type === "chat");
    return {
      ...profile,
      activityRecords: nextRecords,
      chatMessagesCount: chats.reduce((total, item) => total + (Number(item.messagesSent) || 0), 0),
      activeChatSeconds: chats.reduce((total, item) => total + (Number(item.durationSeconds) || 0), 0)
    };
  });
}

export async function loadActivityRecords() {
  const profile = await readUserProfile();
  return Array.isArray(profile.activityRecords) ? profile.activityRecords : [];
}

export async function deleteChatActivity(conversationId) {
  if (typeof conversationId !== "string" || !conversationId) {
    throw new Error("The conversation to delete is invalid.");
  }
  await updateUserProfile((profile) => {
    const records = Array.isArray(profile.activityRecords) ? profile.activityRecords : [];
    const nextRecords = records.filter((record) => (
      record.type !== "chat"
      || (record.conversationId !== conversationId
        && !(Array.isArray(record.conversationIds) && record.conversationIds.includes(conversationId)))
    ));
    const chats = nextRecords.filter((record) => record.type === "chat");
    return {
      ...profile,
      activityRecords: nextRecords,
      chatMessagesCount: chats.reduce((total, record) => total + (Number(record.messagesSent) || 0), 0),
      activeChatSeconds: chats.reduce((total, record) => total + (Number(record.durationSeconds) || 0), 0)
    };
  });
}

export async function loadCoveredTopics() {
  return (await getAllTopics())
    .map((topic) => ({ ...topic, coveredAtMs: topic.coveredAtMs || topic.updatedAt }))
    .filter((topic) => typeof topic.title === "string");
}

export async function loadQuizRecords() {
  const profile = await readUserProfile();
  const quizzes = Array.isArray(profile.savedQuizzes) ? profile.savedQuizzes : [];
  return quizzes.map((quiz) => ({
    id: quiz.id,
    attempts: Number.isSafeInteger(quiz.attempts) && quiz.attempts >= 0 ? quiz.attempts : 0,
    bestScore: Number.isSafeInteger(quiz.bestScore) && quiz.bestScore >= 0 ? quiz.bestScore : 0,
    totalScore: Number.isSafeInteger(quiz.totalScore) && quiz.totalScore >= 0 ? quiz.totalScore : 0
  }));
}

export function getCompletedQuizCount(quizzes) {
  return Math.min(1000000, quizzes.reduce((total, quiz) => (
    total + (Number.isSafeInteger(quiz.attempts) && quiz.attempts > 0 ? quiz.attempts : 0)
  ), 0));
}

export function getSmartQuizScore(quizzes) {
  return Math.min(1000000, quizzes.reduce((total, quiz) => (
    total + (Number.isSafeInteger(quiz.totalScore) && quiz.totalScore > 0 ? quiz.totalScore : 0)
  ), 0));
}

export async function updateLeaderboardEntry(displayName, activityRecords, topics, quizzes, xp = 0) {
  if (!Array.isArray(activityRecords) || !Array.isArray(topics) || !Array.isArray(quizzes)) {
    throw new Error("Leaderboard data is invalid.");
  }
  const name = typeof displayName === "string" ? displayName.trim() : "";
  if (!name || name.length > 80) {
    throw new Error("Your display name must be between 1 and 80 characters to appear on the leaderboard.");
  }
  const summary = {
    displayName: name,
    gameWins: activityRecords.filter((record) => record.type === "game" && record.outcome === "win").length,
    topicCount: topics.length,
    studySeconds: getStudyTimeSeconds(activityRecords),
    smartQuizScore: getSmartQuizScore(quizzes),
    xp: Number.isSafeInteger(xp) && xp >= 0 ? xp : 0
  };
  await updateUserProfile((profile) => ({ ...profile, leaderboardSummary: summary }));
}

export function getStudyTimeSeconds(activityRecords) {
  return activityRecords
    .filter((record) => record.type === "chat")
    .reduce((total, record) => {
      const duration = Number.isSafeInteger(record.durationSeconds) && record.durationSeconds >= 0
        ? record.durationSeconds
        : Number.isSafeInteger(record.durationMs) && record.durationMs >= 0
          ? Math.floor(record.durationMs / 1000)
          : 0;
      return Math.min(100000000, total + duration);
    }, 0);
}

export async function loadLeaderboardEntries() {
  const profile = await readUserProfile();
  const summary = profile.leaderboardSummary || {};
  const xp = Number.isSafeInteger(profile.xp) ? profile.xp : 0;
  return [{
    id: "current_user",
    displayName: summary.displayName || profile.displayName || profile.name || "Learner",
    gameWins: summary.gameWins || 0,
    topicCount: summary.topicCount || 0,
    studySeconds: summary.studySeconds || 0,
    smartQuizScore: summary.smartQuizScore || 0,
    xp,
    rankLabel: getRankFromXP(xp).fullRankLabel
  }];
}

export async function saveCoveredTopic(topicTitle, expectedUserId) {
  const title = typeof topicTitle === "string" ? topicTitle.trim().replace(/\s+/g, " ") : "";
  if (!title || title.length > 100) throw new Error("The topic title is invalid.");
  if (expectedUserId && expectedUserId !== "current_user") {
    throw new Error("Your local profile changed before the topic could be saved. Try again.");
  }
  const normalizedTitle = title.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  if (!normalizedTitle) throw new Error("The topic title is invalid.");
  const id = `topic-${normalizedTitle}`;
  const now = Date.now();
  const result = await saveTopicAndUpdateProfile({
    id,
    title,
    subject: "",
    summary: "",
    completed: true,
    updatedAt: now,
    coveredAtMs: now
  }, (profile) => {
    const xp = Math.min(MAX_XP, (Number.isSafeInteger(profile.xp) ? profile.xp : 0) + XP_REWARDS.topicCompletion);
    return {
      ...profile,
      xp,
      rank: getRankFromXP(xp).fullRankLabel,
      topicsLearnedCount: Math.min(1000000, (profile.topicsLearnedCount || 0) + 1)
    };
  });
  if (!result.added) return { awardedXp: 0, added: false };
  dispatchXpAwarded(XP_REWARDS.topicCompletion, "topic completed");
  return { awardedXp: XP_REWARDS.topicCompletion, added: true };
}
