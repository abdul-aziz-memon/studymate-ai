import test from "node:test";
import assert from "node:assert/strict";
import {
  exportAllDataJSON,
  getAllChats,
  getAllMCQs,
  getAllTopics,
  getUserProfile,
  importAllDataJSON,
  initLocalDB,
  saveChat,
  saveMCQAttempt,
  saveTopic,
  saveUserProfile
} from "../js/local-db.js";

test("offline storage initializes its profile and persists records through its fallback", async () => {
  const initialized = await initLocalDB();
  assert.equal(initialized.name, "StudyMateOfflineDB");
  assert.equal(initialized.version, 1);
  const profile = await getUserProfile();
  assert.equal(profile.id, "current_user");
  assert.equal(profile.xp, 0);

  await saveUserProfile({ ...profile, displayName: "Ada", name: "Ada", xp: 35, topicsLearnedCount: 1 });
  await saveChat({ id: "chat-1", title: "Algebra", messages: [{ role: "user", content: "Explain x" }], updatedAt: 10 });
  await saveTopic({ id: "topic-1", title: "Algebra", subject: "Math", summary: "Variables", completed: true, updatedAt: 11 });
  await saveMCQAttempt({
    id: "mcq-1",
    topic: "Algebra",
    question: "What is x?",
    options: ["1", "2"],
    selectedIndex: 1,
    correctIndex: 1,
    isCorrect: true,
    createdAt: 12
  });

  assert.equal((await getUserProfile()).xp, 35);
  assert.equal((await getAllChats())[0].id, "chat-1");
  assert.equal((await getAllTopics())[0].title, "Algebra");
  assert.equal((await getAllMCQs())[0].isCorrect, true);
});

test("backup export round-trips data and rejects malformed or unsupported imports", async () => {
  const backup = await exportAllDataJSON();
  const parsed = JSON.parse(backup);
  assert.equal(parsed.schema, "StudyMateOfflineDB");
  assert.equal(parsed.version, 1);
  assert.equal(parsed.data.chats.length, 1);
  assert.equal(parsed.data.topics.length, 1);
  assert.equal(parsed.data.mcqs.length, 1);

  await saveChat({ id: "temporary", title: "Temporary", messages: [], updatedAt: 13 });
  assert.deepEqual(await importAllDataJSON(backup), { imported: 4 });
  assert.deepEqual((await getAllChats()).map((chat) => chat.id), ["chat-1"]);
  await assert.rejects(importAllDataJSON("{broken"), /valid JSON/);
  await assert.rejects(importAllDataJSON({ schema: "other", version: 1, data: {} }), /supported StudyMate backup/);
  await assert.rejects(importAllDataJSON({
    schema: "StudyMateOfflineDB",
    version: 1,
    data: { profile: [], chats: [{ id: "bad", title: "Bad", messages: [], updatedAt: "now" }], topics: [], mcqs: [] }
  }), /invalid chat record/);
});

test("XP awards update the local profile counters and rank", async () => {
  const { awardActiveChatXp, awardQuizXp, saveCoveredTopic } = await import("../js/activity.js");
  await saveUserProfile({
    id: "current_user",
    name: "Ada",
    displayName: "Ada",
    xp: 0,
    mcqCorrectCount: 0,
    topicsLearnedCount: 0,
    chatMessagesCount: 0,
    activeChatSeconds: 0,
    streakDays: 0,
    theme: "light",
    updatedAt: Date.now()
  });

  assert.equal((await saveCoveredTopic("Geometry")).awardedXp, 35);
  assert.deepEqual(await saveCoveredTopic("geometry"), { awardedXp: 0, added: false });
  assert.equal(await awardActiveChatXp(2), 4);
  assert.equal(await awardQuizXp(2), 20);
  const profile = await getUserProfile();
  assert.equal(profile.xp, 59);
  assert.equal(profile.rank, "Rookie I");
  assert.equal(profile.topicsLearnedCount, 1);
  assert.equal(profile.mcqCorrectCount, 2);
  assert.equal(profile.activeChatSeconds, 120);
});
