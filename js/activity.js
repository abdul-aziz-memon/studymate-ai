import { collection, deleteDoc, doc, getDocs, query, runTransaction, serverTimestamp, setDoc, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth, db } from "./firebase.js";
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

async function updateXp(rewardType, requestedXp, reason) {
  if (!db) {
    throw new Error("Firebase is not configured, so XP cannot be saved.");
  }
  const user = await getSignedInUser();
  const profileRef = doc(db, "users", user.uid);
  const now = Date.now();
  const dateKey = getUtcDateKey(now);
  const awardedXp = await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(profileRef);
    if (!snapshot.exists()) {
      throw new Error("Your study profile could not be found, so XP was not saved.");
    }

    const profile = snapshot.data();
    const sameDay = profile.xpDailyDate === dateKey;
    const dailyValues = {
      chatMessageXpToday: sameDay && Number.isSafeInteger(profile.chatMessageXpToday) ? profile.chatMessageXpToday : 0,
      activeChatMinutesToday: sameDay && Number.isSafeInteger(profile.activeChatMinutesToday) ? profile.activeChatMinutesToday : 0,
      quizXpToday: sameDay && Number.isSafeInteger(profile.quizXpToday) ? profile.quizXpToday : 0
    };
    let reward = 0;
    if (rewardType === "chatMessages") {
      const lastMessageAt = sameDay && Number.isSafeInteger(profile.chatXpLastAtMs) ? profile.chatXpLastAtMs : 0;
      if (dailyValues.chatMessageXpToday < XP_DAILY_LIMITS.chatMessages && now - lastMessageAt >= 60000) {
        reward = Math.min(requestedXp, XP_DAILY_LIMITS.chatMessages - dailyValues.chatMessageXpToday);
        dailyValues.chatMessageXpToday += reward;
      }
    } else if (rewardType === "activeChatMinutes") {
      const minutes = Math.min(requestedXp, XP_DAILY_LIMITS.activeChatMinutes - dailyValues.activeChatMinutesToday);
      reward = Math.max(0, minutes) * XP_REWARDS.activeChatMinute;
      dailyValues.activeChatMinutesToday += Math.max(0, minutes);
    } else if (rewardType === "quiz") {
      reward = Math.min(requestedXp, XP_DAILY_LIMITS.quizXP - dailyValues.quizXpToday);
      reward = Math.max(0, reward);
      dailyValues.quizXpToday += reward;
    }

    if (reward > 0) {
      transaction.update(profileRef, {
        xp: Math.min(MAX_XP, (Number.isSafeInteger(profile.xp) && profile.xp >= 0 ? profile.xp : 0) + reward),
        xpDailyDate: dateKey,
        ...dailyValues,
        ...(rewardType === "chatMessages" ? { chatXpLastAtMs: now } : {})
      });
    } else if (!sameDay) {
      transaction.update(profileRef, {
        xpDailyDate: dateKey,
        ...dailyValues,
        chatXpLastAtMs: 0
      });
    }
    return reward;
  });
  dispatchXpAwarded(awardedXp, reason);
  return awardedXp;
}

export async function awardChatMessageXp(message) {
  const meaningfulText = typeof message === "string" ? message.replace(/\s+/g, " ").trim() : "";
  if (meaningfulText.length < 12 || !/[\p{L}\p{N}]/u.test(meaningfulText)) {
    return 0;
  }
  return updateXp("chatMessages", XP_REWARDS.chatMessage, "chat message");
}

export async function awardActiveChatXp(activeMinutes) {
  if (!Number.isSafeInteger(activeMinutes) || activeMinutes <= 0) {
    return 0;
  }
  return updateXp("activeChatMinutes", activeMinutes, "active study time");
}

export async function awardQuizXp(correctAnswers) {
  if (!Number.isSafeInteger(correctAnswers) || correctAnswers <= 0) {
    return 0;
  }
  return updateXp("quiz", correctAnswers * XP_REWARDS.correctAnswer, "correct answers");
}

export async function backfillLegacyXP(topics, activityRecords, quizzes) {
  if (!Array.isArray(topics) || !Array.isArray(activityRecords) || !Array.isArray(quizzes)) {
    throw new Error("Existing study progress could not be calculated.");
  }
  if (!db) {
    throw new Error("Firebase is not configured, so existing XP cannot be saved.");
  }

  const user = await getSignedInUser();
  const profileRef = doc(db, "users", user.uid);
  const legacyXP = calculateLegacyXP({ topics, activityRecords, quizzes });
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(profileRef);
    if (!snapshot.exists()) {
      throw new Error("Your study profile could not be found, so existing XP was not saved.");
    }

    const profile = snapshot.data();
    const currentXP = Number.isSafeInteger(profile.xp) && profile.xp >= 0 ? profile.xp : 0;
    if (Number.isSafeInteger(profile.xpBackfilledAtMs) && profile.xpBackfilledAtMs > 0) {
      return currentXP;
    }

    const xp = Math.max(currentXP, legacyXP);
    transaction.update(profileRef, {
      xp,
      xpBackfilledAtMs: Date.now()
    });
    return xp;
  });
}

function getSignedInUser() {
  return getCurrentUser().then((user) => {
    if (!user) {
      throw new Error("Sign in to save activity to your dashboard.");
    }
    return user;
  });
}

export function getCurrentUser() {
  if (!auth) {
    return Promise.reject(new Error("Firebase is not configured, so activity cannot be saved."));
  }
  if (auth.currentUser) {
    return Promise.resolve(auth.currentUser);
  }

  return new Promise((resolve, reject) => {
    let unsubscribe = null;
    let settled = false;
    const cleanup = () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
    unsubscribe = onAuthStateChanged(auth, (user) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve(user);
    }, (error) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(error);
    });
    if (settled) {
      unsubscribe();
    }
  });
}

export async function saveActivityRecord(activityId, record) {
  if (!db) {
    throw new Error("Firebase is not configured, so activity cannot be saved.");
  }
  const user = await getSignedInUser();
  await setDoc(doc(collection(db, "users", user.uid, "activity"), activityId), {
    ...record,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export async function loadActivityRecords() {
  if (!db) {
    throw new Error("Firebase is not configured, so activity cannot be loaded.");
  }
  const user = await getSignedInUser();
  const snapshot = await getDocs(collection(db, "users", user.uid, "activity"));
  return snapshot.docs.map((activity) => ({ id: activity.id, ...activity.data() }));
}

export async function deleteChatActivity(conversationId) {
  if (!db) {
    throw new Error("Firebase is not configured, so chat activity cannot be deleted.");
  }
  if (typeof conversationId !== "string" || !conversationId) {
    throw new Error("The conversation to delete is invalid.");
  }

  const user = await getSignedInUser();
  const activityCollection = collection(db, "users", user.uid, "activity");
  const snapshots = await Promise.all([
    getDocs(query(activityCollection, where("conversationId", "==", conversationId))),
    getDocs(query(activityCollection, where("conversationIds", "array-contains", conversationId)))
  ]);
  const matchingRecords = new Map();
  snapshots.forEach((snapshot) => {
    snapshot.docs.forEach((activity) => {
      if (activity.data().type === "chat") {
        matchingRecords.set(activity.id, activity);
      }
    });
  });
  await Promise.all([...matchingRecords.values()].map((activity) => deleteDoc(activity.ref)));
}

export async function loadCoveredTopics() {
  if (!db) {
    throw new Error("Firebase is not configured, so covered topics cannot be loaded.");
  }
  const user = await getCurrentUser();
  if (!user) {
    return [];
  }
  const snapshot = await getDocs(collection(db, "users", user.uid, "topics"));
  return snapshot.docs
    .map((topic) => ({ id: topic.id, ...topic.data() }))
    .filter((topic) => typeof topic.title === "string" && Number.isFinite(topic.coveredAtMs))
    .sort((first, second) => second.coveredAtMs - first.coveredAtMs);
}

export async function loadQuizRecords() {
  if (!db) {
    throw new Error("Firebase is not configured, so quiz stats cannot be loaded.");
  }
  const user = await getSignedInUser();
  const snapshot = await getDocs(collection(db, "users", user.uid, "quizzes"));
  return snapshot.docs
    .map((quiz) => {
      const data = quiz.data();
      return {
        id: quiz.id,
        attempts: Number.isSafeInteger(data.attempts) && data.attempts >= 0 ? data.attempts : 0,
        bestScore: Number.isSafeInteger(data.bestScore) && data.bestScore >= 0 && data.bestScore <= 5
          ? data.bestScore
          : 0,
        totalScore: Number.isSafeInteger(data.totalScore) && data.totalScore >= 0 && data.totalScore <= data.attempts * 5
          ? data.totalScore
          : 0
      };
    })
    .filter((quiz) => quiz.totalScore <= quiz.attempts * 5);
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
  if (!db) {
    throw new Error("Firebase is not configured, so leaderboard scores cannot be saved.");
  }
  if (!Array.isArray(activityRecords) || !Array.isArray(topics) || !Array.isArray(quizzes)) {
    throw new Error("Leaderboard data is invalid.");
  }

  const user = await getSignedInUser();
  const name = typeof displayName === "string" ? displayName.trim() : "";
  if (!name || name.length > 80) {
    throw new Error("Your display name must be between 1 and 80 characters to appear on the leaderboard.");
  }
  const gameWins = activityRecords.filter((record) => record.type === "game" && record.outcome === "win").length;
  const studySeconds = getStudyTimeSeconds(activityRecords);
  const smartQuizScore = getSmartQuizScore(quizzes);
  const safeXp = Number.isSafeInteger(xp) && xp >= 0 ? xp : 0;
  await setDoc(doc(db, "leaderboard", user.uid), {
    displayName: name,
    gameWins,
    topicCount: topics.length,
    studySeconds,
    smartQuizScore,
    xp: safeXp
  });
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
  if (!db) {
    throw new Error("Firebase is not configured, so leaderboards cannot be loaded.");
  }
  await getSignedInUser();
  const snapshot = await getDocs(collection(db, "leaderboard"));
  return snapshot.docs
    .map((entry) => ({ id: entry.id, ...entry.data() }))
    .filter((entry) => (
      typeof entry.displayName === "string"
      && entry.displayName.trim().length > 0
      && entry.displayName.length <= 80
      && Number.isSafeInteger(entry.gameWins)
      && entry.gameWins >= 0
      && entry.gameWins <= 1000000
      && Number.isSafeInteger(entry.topicCount)
      && entry.topicCount >= 0
      && entry.topicCount <= 1000000
      && (entry.studySeconds === undefined
        || (Number.isSafeInteger(entry.studySeconds) && entry.studySeconds >= 0 && entry.studySeconds <= 100000000))
      && (entry.smartQuizScore === undefined
        || (Number.isSafeInteger(entry.smartQuizScore) && entry.smartQuizScore >= 0 && entry.smartQuizScore <= 1000000))
      && (entry.xp === undefined || (Number.isSafeInteger(entry.xp) && entry.xp >= 0 && entry.xp <= 1000000000))
    ))
    .map((entry) => ({
      ...entry,
      smartQuizScore: Number.isSafeInteger(entry.smartQuizScore) ? entry.smartQuizScore : 0,
      xp: Number.isSafeInteger(entry.xp) ? entry.xp : 0,
      rankLabel: getRankFromXP(Number.isSafeInteger(entry.xp) ? entry.xp : 0).fullRankLabel
    }));
}

export async function saveCoveredTopic(topicTitle, expectedUserId) {
  if (!db) {
    throw new Error("Firebase is not configured, so covered topics cannot be saved.");
  }
  const title = typeof topicTitle === "string" ? topicTitle.trim().replace(/\s+/g, " ") : "";
  if (!title || title.length > 100) {
    throw new Error("The topic title is invalid.");
  }

  const user = await getSignedInUser();
  const normalizedTitle = title.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  if (!normalizedTitle) {
    throw new Error("The topic title is invalid.");
  }
  if (expectedUserId && user.uid !== expectedUserId) {
    throw new Error("Your account changed before the topic could be saved. Try again.");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizedTitle));
  const topicId = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const topicRef = doc(collection(db, "users", user.uid, "topics"), topicId);
  const profileRef = doc(db, "users", user.uid);
  const awardedXp = await runTransaction(db, async (transaction) => {
    const [topicSnapshot, profileSnapshot] = await Promise.all([
      transaction.get(topicRef),
      transaction.get(profileRef)
    ]);
    if (topicSnapshot.exists()) {
      return 0;
    }
    if (!profileSnapshot.exists()) {
      throw new Error("Your study profile could not be found, so the topic was not saved.");
    }
    const profile = profileSnapshot.data();
    transaction.set(topicRef, { title, coveredAtMs: Date.now() });
    transaction.update(profileRef, {
      xp: Math.min(MAX_XP, (Number.isSafeInteger(profile.xp) && profile.xp >= 0 ? profile.xp : 0) + XP_REWARDS.topicCompletion),
      topicsLearnedCount: Math.min(1000000, (Number.isSafeInteger(profile.topicsLearnedCount) ? profile.topicsLearnedCount : 0) + 1)
    });
    return XP_REWARDS.topicCompletion;
  });
  dispatchXpAwarded(awardedXp, "topic completed");
  return { awardedXp, added: awardedXp > 0 };
}
