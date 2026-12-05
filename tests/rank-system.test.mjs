import test from "node:test";
import assert from "node:assert/strict";
import { calculateLegacyXP, getRankFromXP, LEGENDARY_XP } from "../js/rank-system.mjs";

test("rank divisions advance through each tier with bounded progress", () => {
  assert.deepEqual(
    (({ tier, division, fullRankLabel, minTierXP, nextTierXP, progressPercent }) => (
      { tier, division, fullRankLabel, minTierXP, nextTierXP, progressPercent }
    ))(getRankFromXP(0)),
    {
      tier: "Rookie",
      division: "I",
      fullRankLabel: "Rookie I",
      minTierXP: 0,
      nextTierXP: 100,
      progressPercent: 0
    }
  );
  assert.equal(getRankFromXP(100).fullRankLabel, "Rookie II");
  assert.equal(getRankFromXP(499).fullRankLabel, "Rookie V");
  assert.equal(getRankFromXP(500).fullRankLabel, "Veteran I");
  assert.equal(getRankFromXP(575).progressPercent, 75);
  assert.deepEqual(
    [500, 1000, 1500, 2000, 2500].map((xp) => getRankFromXP(xp).tier),
    ["Veteran", "Elite", "Pro", "Master", "Grandmaster"]
  );
});

test("rank helper clamps invalid and negative XP and caps at Legendary", () => {
  assert.equal(getRankFromXP(-50).currentXP, 0);
  assert.equal(getRankFromXP(Number.NaN).fullRankLabel, "Rookie I");
  const legendary = getRankFromXP(LEGENDARY_XP + 500);
  assert.equal(legendary.fullRankLabel, "Legendary");
  assert.equal(legendary.division, null);
  assert.equal(legendary.nextTierXP, null);
  assert.equal(legendary.progressPercent, 100);
});

test("legacy progress is recalculated with per-day chat caps", () => {
  const firstDay = Date.UTC(2024, 0, 1);
  const secondDay = Date.UTC(2024, 0, 2);
  const xp = calculateLegacyXP({
    topics: [{}, {}],
    quizzes: [{ totalScore: 3 }, { bestScore: 2 }],
    activityRecords: [
      { type: "chat", startedAtMs: firstDay, messagesSent: 8, durationSeconds: 4000 },
      { type: "chat", startedAtMs: firstDay + 1000, messagesSent: 8, durationSeconds: 3200 },
      { type: "chat", startedAtMs: secondDay, messagesSent: 2, durationSeconds: 120 },
      { type: "game", startedAtMs: secondDay, messagesSent: 100, durationSeconds: 10000 }
    ]
  });
  assert.equal(xp, 268);
  assert.equal(calculateLegacyXP(), 0);
});
