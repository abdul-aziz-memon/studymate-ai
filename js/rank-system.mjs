export const XP_PER_DIVISION = 100;
export const LEGENDARY_XP = 3000;
export const MAX_XP = 1000000000;
export const XP_REWARDS = Object.freeze({
  topicCompletion: 35,
  chatMessage: 2,
  activeChatMinute: 2,
  correctAnswer: 10
});
export const XP_DAILY_LIMITS = Object.freeze({
  chatMessages: 20,
  activeChatMinutes: 60,
  quizXP: 250
});

const tiers = [
  "Rookie",
  "Veteran",
  "Elite",
  "Pro",
  "Master",
  "Grandmaster"
];
const divisions = ["V", "IV", "III", "II", "I"];
const tierColors = {
  Rookie: "#64748b",
  Veteran: "#0f766e",
  Elite: "#2563eb",
  Pro: "#7c3aed",
  Master: "#c2410c",
  Grandmaster: "#b91c1c",
  Legendary: "#a16207"
};

export function getRankFromXP(xp) {
  const currentXP = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  if (currentXP >= LEGENDARY_XP) {
    return {
      tier: "Legendary",
      division: null,
      fullRankLabel: "Legendary",
      currentXP,
      minTierXP: LEGENDARY_XP,
      nextTierXP: null,
      progressPercent: 100,
      badgeColor: tierColors.Legendary
    };
  }

  const tierIndex = Math.floor(currentXP / (XP_PER_DIVISION * divisions.length));
  const tier = tiers[tierIndex];
  const tierMinXP = tierIndex * XP_PER_DIVISION * divisions.length;
  const divisionIndex = Math.floor((currentXP - tierMinXP) / XP_PER_DIVISION);
  const minTierXP = tierMinXP + divisionIndex * XP_PER_DIVISION;
  const nextTierXP = minTierXP + XP_PER_DIVISION;

  return {
    tier,
    division: divisions[divisionIndex],
    fullRankLabel: `${tier} ${divisions[divisionIndex]}`,
    currentXP,
    minTierXP,
    nextTierXP,
    progressPercent: Math.floor(((currentXP - minTierXP) / (nextTierXP - minTierXP)) * 100),
    badgeColor: tierColors[tier]
  };
}

export function calculateLegacyXP({ topics = [], activityRecords = [], quizzes = [] } = {}) {
  const topicXP = (Array.isArray(topics) ? topics.length : 0) * XP_REWARDS.topicCompletion;
  const quizXP = Array.isArray(quizzes)
    ? quizzes.reduce((total, quiz) => {
      const totalScore = Number.isSafeInteger(quiz?.totalScore) && quiz.totalScore >= 0 ? quiz.totalScore : 0;
      const bestScore = Number.isSafeInteger(quiz?.bestScore) && quiz.bestScore >= 0 ? quiz.bestScore : 0;
      return total + Math.max(totalScore, bestScore) * XP_REWARDS.correctAnswer;
    }, 0)
    : 0;
  const chatByDay = new Map();

  if (Array.isArray(activityRecords)) {
    activityRecords.forEach((record) => {
      if (record?.type !== "chat" || !Number.isSafeInteger(record.startedAtMs) || record.startedAtMs < 0) {
        return;
      }
      const startedAt = new Date(record.startedAtMs);
      if (Number.isNaN(startedAt.getTime())) {
        return;
      }
      const date = startedAt.toISOString().slice(0, 10);
      const day = chatByDay.get(date) || { messages: 0, seconds: 0 };
      const messages = Number.isSafeInteger(record.messagesSent) && record.messagesSent > 0 ? record.messagesSent : 0;
      const seconds = Number.isSafeInteger(record.durationSeconds) && record.durationSeconds >= 0
        ? record.durationSeconds
        : Number.isSafeInteger(record.durationMs) && record.durationMs >= 0
          ? Math.floor(record.durationMs / 1000)
          : 0;
      day.messages = Math.min(
        XP_DAILY_LIMITS.chatMessages / XP_REWARDS.chatMessage,
        day.messages + messages
      );
      day.seconds = Math.min(XP_DAILY_LIMITS.activeChatMinutes * 60, day.seconds + seconds);
      chatByDay.set(date, day);
    });
  }

  const chatXP = [...chatByDay.values()].reduce((total, day) => (
    total
    + day.messages * XP_REWARDS.chatMessage
    + Math.floor(day.seconds / 60) * XP_REWARDS.activeChatMinute
  ), 0);
  return Math.min(MAX_XP, topicXP + quizXP + chatXP);
}
