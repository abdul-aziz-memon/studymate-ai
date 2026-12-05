import { getUserProfile as readUserProfile, saveUserProfile as writeUserProfile } from "./local-db.js";

export const gradeOptions = Array.from({ length: 12 }, (_, index) => `Grade ${index + 1}`);

export function isCompleteUserProfile(profile) {
  return Boolean(
    profile
    && typeof profile.displayName === "string"
    && profile.displayName.trim().length >= 2
    && profile.displayName.trim().length <= 80
  );
}

function normalizeProfile(profile) {
  return {
    displayName: typeof profile.displayName === "string" ? profile.displayName : profile.name || "",
    name: typeof profile.name === "string" ? profile.name : profile.displayName || "",
    grade: gradeOptions.includes(profile.grade) ? profile.grade : "",
    xp: Number.isSafeInteger(profile.xp) && profile.xp >= 0 ? profile.xp : 0
  };
}

export async function getUserProfile() {
  return normalizeProfile(await readUserProfile());
}

export async function loadCurrentUserProfile() {
  const profile = await getUserProfile();
  return {
    user: { uid: "current_user", displayName: profile.displayName, email: "", isLocal: true },
    profile
  };
}

export async function saveUserProfile(user, displayName, grade = "") {
  const name = typeof displayName === "string" ? displayName.trim() : "";
  if ((user && user.uid !== "current_user") || name.length < 2 || name.length > 80 || (grade && !gradeOptions.includes(grade))) {
    throw new Error("Enter a display name between 2 and 80 characters.");
  }
  const existing = await readUserProfile();
  const profile = await writeUserProfile({
    ...existing,
    displayName: name,
    name,
    grade: gradeOptions.includes(grade) ? grade : existing.grade || ""
  });
  const detail = normalizeProfile(profile);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("studymate-profile-updated", { detail }));
  }
  if (typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent("studymate:profile-updated", { detail }));
  }
  return detail;
}
