import test from "node:test";
import assert from "node:assert/strict";
import { getRankFromXP, LEGENDARY_XP } from "../js/rank-system.mjs";

test("rank divisions advance through each tier with bounded progress", () => {
  assert.deepEqual(
    (({ tier, division, fullRankLabel, minTierXP, nextTierXP, progressPercent }) => (
      { tier, division, fullRankLabel, minTierXP, nextTierXP, progressPercent }
    ))(getRankFromXP(0)),
    {
      tier: "Rookie",
      division: "V",
      fullRankLabel: "Rookie V",
      minTierXP: 0,
      nextTierXP: 100,
      progressPercent: 0
    }
  );
  assert.equal(getRankFromXP(499).fullRankLabel, "Rookie I");
  assert.equal(getRankFromXP(500).fullRankLabel, "Veteran V");
  assert.equal(getRankFromXP(575).progressPercent, 75);
  assert.deepEqual(
    [500, 1000, 1500, 2000, 2500].map((xp) => getRankFromXP(xp).tier),
    ["Veteran", "Elite", "Pro", "Master", "Grandmaster"]
  );
});

test("rank helper clamps invalid and negative XP and caps at Legendary", () => {
  assert.equal(getRankFromXP(-50).currentXP, 0);
  assert.equal(getRankFromXP(Number.NaN).fullRankLabel, "Rookie V");
  const legendary = getRankFromXP(LEGENDARY_XP + 500);
  assert.equal(legendary.fullRankLabel, "Legendary");
  assert.equal(legendary.division, null);
  assert.equal(legendary.nextTierXP, null);
  assert.equal(legendary.progressPercent, 100);
});
