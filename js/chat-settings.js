import { getUserProfile } from "./user-profile.js";
import { saveUserProfile } from "./user-profile.js";

const settingsNotice = document.getElementById("settings-account-notice");
const accountPanel = document.getElementById("settings-account-panel");
const signedOutPanel = document.getElementById("settings-signed-out");
const accountName = document.getElementById("settings-account-name");
const accountEmail = document.getElementById("settings-account-email");
const accountAvatar = document.getElementById("settings-account-avatar");
const profileForm = document.getElementById("profile-form");
const displayNameInput = document.getElementById("settings-display-name");
const gradeInput = document.getElementById("settings-grade");
const profileFeedback = document.getElementById("profile-feedback");
const passwordSettings = document.getElementById("password-settings");
const deleteAccountForm = document.getElementById("delete-account-form");
const logoutButton = document.getElementById("settings-logout-button");

if (accountPanel) accountPanel.hidden = false;
if (signedOutPanel) signedOutPanel.hidden = true;
if (passwordSettings) passwordSettings.hidden = true;
if (deleteAccountForm) deleteAccountForm.closest("section")?.setAttribute("hidden", "");

getUserProfile().then((profile) => {
  const name = profile.displayName || profile.name || "Learner";
  if (accountName) accountName.textContent = name;
  if (accountEmail) accountEmail.textContent = "Saved on this device";
  if (accountAvatar) accountAvatar.textContent = name.charAt(0).toUpperCase() || "S";
  if (displayNameInput) displayNameInput.value = name;
  if (gradeInput) gradeInput.value = profile.grade || "";
  if (settingsNotice) settingsNotice.textContent = "Your profile and study data are stored locally on this device.";
}).catch((error) => {
  if (settingsNotice) settingsNotice.textContent = `Could not load your local profile: ${error.message}`;
});

profileForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!profileForm.reportValidity() || !displayNameInput) return;
  profileForm.querySelectorAll("input, select, button").forEach((control) => {
    control.disabled = true;
  });
  if (profileFeedback) profileFeedback.textContent = "";
  try {
    const profile = await saveUserProfile(
      { uid: "current_user" },
      displayNameInput.value,
      gradeInput?.value || ""
    );
    if (accountName) accountName.textContent = profile.displayName;
    if (accountAvatar) accountAvatar.textContent = profile.displayName.charAt(0).toUpperCase();
    if (profileFeedback) profileFeedback.textContent = "Your local profile has been updated.";
  } catch (error) {
    if (profileFeedback) profileFeedback.textContent = error.message || "Could not save your profile.";
  } finally {
    profileForm.querySelectorAll("input, select, button").forEach((control) => {
      control.disabled = false;
    });
  }
});

[logoutButton, document.getElementById("logout-button")].filter(Boolean).forEach((button) => {
  button.addEventListener("click", () => window.location.replace("login.html"));
});
