import { getUserProfile, initLocalDB } from "./local-db.js";
import { saveUserProfile } from "./user-profile.js";

const form = document.getElementById("auth-form");
const nameGroup = document.getElementById("name-group");
const displayNameInput = document.getElementById("display-name");
const message = document.getElementById("form-message");
const submitButton = document.getElementById("submit-button");
const submitLabel = document.getElementById("submit-label");
const googleButton = document.getElementById("google-button");
const resetButton = document.getElementById("reset-password");
const title = document.getElementById("form-title");
const intro = document.getElementById("form-intro");
const signupMode = document.body.dataset.authMode === "signup";

function showMessage(text, kind = "error") {
  message.textContent = text;
  message.dataset.kind = kind;
}

function setupLocalAuth() {
  nameGroup.classList.remove("is-hidden");
  displayNameInput.required = true;
  document.querySelectorAll("#email, #password").forEach((input) => {
    input.required = false;
    input.closest(".field-group").hidden = true;
  });
  document.querySelector(".auth-divider")?.setAttribute("hidden", "");
  googleButton?.setAttribute("hidden", "");
  resetButton?.setAttribute("hidden", "");
  title.textContent = signupMode ? "Create your study space" : "Welcome back";
  intro.textContent = signupMode
    ? "Choose a name to save your progress on this device."
    : "Enter your local profile name to continue on this device.";
  submitLabel.textContent = signupMode ? "Create local profile" : "Continue offline";
}

setupLocalAuth();
submitButton.disabled = true;
showMessage("Loading your offline study space...", "success");

initLocalDB().then(async (storage) => {
  const profile = await getUserProfile();
  displayNameInput.value = profile.displayName || profile.name || "";
  submitButton.disabled = false;
  showMessage(
    storage.persistent
      ? "Your study data stays on this device."
      : "IndexedDB is unavailable; this browser is using temporary session storage.",
    storage.persistent ? "success" : "error"
  );
}).catch((error) => {
  submitButton.disabled = false;
  showMessage(`Could not initialize local storage: ${error.message}`);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = displayNameInput.value.trim();
  if (name.length < 2 || name.length > 80) {
    displayNameInput.setCustomValidity("Enter a name between 2 and 80 characters.");
    form.reportValidity();
    displayNameInput.addEventListener("input", () => displayNameInput.setCustomValidity(""), { once: true });
    return;
  }
  submitButton.disabled = true;
  showMessage("");
  try {
    await saveUserProfile(null, name);
    window.location.replace("dashboard.html");
  } catch (error) {
    showMessage(error.message || "Could not save your local profile.");
    submitButton.disabled = false;
  }
});
