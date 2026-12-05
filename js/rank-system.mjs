export const XP_PER_DIVISION = 100;
export const LEGENDARY_XP = 3000;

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
