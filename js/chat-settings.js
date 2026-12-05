import { getUserProfile } from "./user-profile.js";
import { saveUserProfile } from "./user-profile.js";
import {
  checkOllamaStatus,
  getLocalAISettings,
  saveLocalAISettings
} from "./local-ai.js";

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
const ollamaForm = document.getElementById("ollama-settings-form");
const ollamaBaseUrl = document.getElementById("ollama-base-url");
const ollamaModel = document.getElementById("ollama-model");
const ollamaFeedback = document.getElementById("ollama-settings-feedback");
const ollamaRefreshButton = document.getElementById("ollama-refresh-models");

function populateOllamaModels(models, selectedModel) {
  if (!ollamaModel) return;
  ollamaModel.replaceChildren(new Option("Choose an installed model", ""));
  models.forEach((model) => ollamaModel.add(new Option(model, model)));
  if (selectedModel && !models.includes(selectedModel)) {
    ollamaModel.add(new Option(`${selectedModel} (not currently listed)`, selectedModel));
  }
  ollamaModel.value = selectedModel || "";
}

async function refreshOllamaModels() {
  if (!ollamaBaseUrl || !ollamaModel) return;
  if (ollamaFeedback) ollamaFeedback.textContent = "Checking Ollama for installed models…";
  if (ollamaRefreshButton) ollamaRefreshButton.disabled = true;
  try {
    const status = await checkOllamaStatus(ollamaBaseUrl.value.trim());
    const selectedModel = ollamaModel.value;
    populateOllamaModels(status.models, selectedModel);
    if (ollamaFeedback) {
      ollamaFeedback.textContent = status.online
        ? status.models.length
          ? `${status.models.length} installed model${status.models.length === 1 ? "" : "s"} found.`
          : "Ollama is running, but no models are installed yet. Use `ollama pull <model>` to install one."
        : `${status.error} Start Ollama and check OLLAMA_ORIGINS if this page uses another origin.`;
    }
  } catch (error) {
    if (ollamaFeedback) ollamaFeedback.textContent = error.message || "Could not check Ollama.";
  } finally {
    if (ollamaRefreshButton) ollamaRefreshButton.disabled = false;
  }
}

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

getLocalAISettings().then(({ baseUrl, model }) => {
  if (ollamaBaseUrl) ollamaBaseUrl.value = baseUrl;
  populateOllamaModels([], model);
  return refreshOllamaModels();
}).catch((error) => {
  if (ollamaFeedback) ollamaFeedback.textContent = error.message || "Could not load Ollama settings.";
});

ollamaRefreshButton?.addEventListener("click", () => {
  void refreshOllamaModels();
});

ollamaBaseUrl?.addEventListener("change", () => {
  void refreshOllamaModels();
});

ollamaForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!ollamaForm.reportValidity() || !ollamaBaseUrl || !ollamaModel) return;
  const controls = ollamaForm.querySelectorAll("input, select, button");
  controls.forEach((control) => {
    control.disabled = true;
  });
  if (ollamaFeedback) ollamaFeedback.textContent = "";
  try {
    await saveLocalAISettings({
      baseUrl: ollamaBaseUrl.value.trim(),
      model: ollamaModel.value
    });
    if (ollamaFeedback) ollamaFeedback.textContent = "Local AI settings saved.";
    window.dispatchEvent(new CustomEvent("studymate:ollama-settings-updated"));
  } catch (error) {
    if (ollamaFeedback) ollamaFeedback.textContent = error.message || "Could not save local AI settings.";
  } finally {
    controls.forEach((control) => {
      control.disabled = false;
    });
  }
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
