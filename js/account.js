import { getUserProfile, saveUserProfile } from "./user-profile.js";

const form = document.getElementById("account-form");
const displayNameInput = document.getElementById("account-display-name");
const gradeInput = document.getElementById("account-grade");
const message = document.getElementById("account-message");
const loading = document.getElementById("account-loading");

getUserProfile().then((profile) => {
  displayNameInput.value = profile.displayName || profile.name || "";
  gradeInput.value = profile.grade || "";
  loading.hidden = true;
  form.hidden = false;
}).catch((error) => {
  loading.textContent = `Could not load your local profile: ${error.message}`;
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  try {
    await saveUserProfile({ uid: "current_user" }, displayNameInput.value, gradeInput.value);
    window.location.replace("dashboard.html");
  } catch (error) {
    message.textContent = error.message || "Could not save your profile.";
  }
});
