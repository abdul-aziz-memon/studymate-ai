import {
  checkOllamaStatus,
  getLocalAISettings,
  saveLocalAISettings,
  streamLocalChat
} from "./local-ai.js";

const ADMIN_PIN = "3692";
const pinForm = document.getElementById("admin-pin-form");
const pinInput = document.getElementById("admin-pin");
const pinFeedback = document.getElementById("admin-pin-feedback");
const pinGate = document.getElementById("admin-pin-gate");
const adminPanel = document.getElementById("admin-panel");
const baseUrlInput = document.getElementById("ollama-admin-base-url");
const modelSelect = document.getElementById("ollama-admin-model");
const statusBadge = document.getElementById("ollama-admin-status");
const offlineHelp = document.getElementById("ollama-admin-help");
const adminForm = document.getElementById("ollama-admin-form");
const adminFeedback = document.getElementById("ollama-admin-feedback");
const refreshButton = document.getElementById("ollama-refresh-models");
const testButton = document.getElementById("ollama-run-test");
const testResult = document.getElementById("ollama-test-result");

let installedModels = [];
let savedModel = "";

function populateModels(models, selectedModel) {
  modelSelect.replaceChildren(new Option("Choose an installed model", ""));
  models.forEach((model) => modelSelect.add(new Option(model, model)));
  modelSelect.value = models.includes(selectedModel) ? selectedModel : "";
  testButton.disabled = !installedModels.includes(modelSelect.value);
}

async function refreshModels() {
  const selectedModel = modelSelect.value || savedModel;
  statusBadge.textContent = "Checking Ollama for installed models…";
  statusBadge.classList.remove("is-online", "is-offline");
  if (refreshButton) refreshButton.disabled = true;
  try {
    const status = await checkOllamaStatus(baseUrlInput.value.trim());
    installedModels = status.models;
    populateModels(installedModels, selectedModel);
    if (status.online) {
      statusBadge.textContent = `Ollama connected • ${installedModels.length} model${installedModels.length === 1 ? "" : "s"} installed`;
      statusBadge.classList.add("is-online");
      offlineHelp.hidden = true;
      if (!installedModels.length) {
        adminFeedback.textContent = "No models are installed. Run `ollama pull <model>` in a terminal first.";
      } else if (selectedModel && !installedModels.includes(selectedModel)) {
        adminFeedback.textContent = "The saved model is not installed. Choose an available model and save it.";
      } else {
        adminFeedback.textContent = "";
      }
    } else {
      statusBadge.textContent = `Ollama is offline • ${status.error}`;
      statusBadge.classList.add("is-offline");
      offlineHelp.hidden = false;
      adminFeedback.textContent = "Start Ollama, then refresh the model list.";
    }
  } catch (error) {
    statusBadge.textContent = "Could not check Ollama.";
    statusBadge.classList.add("is-offline");
    offlineHelp.hidden = false;
    adminFeedback.textContent = error.message || "Could not load the Ollama model list.";
  } finally {
    if (refreshButton) refreshButton.disabled = false;
    testButton.disabled = !installedModels.includes(modelSelect.value);
  }
}

async function loadAdminSettings() {
  try {
    const settings = await getLocalAISettings();
    baseUrlInput.value = settings.baseUrl;
    savedModel = settings.model;
    await refreshModels();
  } catch (error) {
    adminFeedback.textContent = error.message || "Could not load local AI settings.";
  }
}

pinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (pinInput.value !== ADMIN_PIN) {
    pinFeedback.textContent = "Incorrect PIN. Try again.";
    pinInput.select();
    return;
  }
  pinFeedback.textContent = "";
  pinInput.value = "";
  pinGate.hidden = true;
  adminPanel.hidden = false;
  void loadAdminSettings();
});

pinInput.addEventListener("input", () => {
  pinFeedback.textContent = "";
});

refreshButton.addEventListener("click", () => {
  void refreshModels();
});

baseUrlInput.addEventListener("change", () => {
  void refreshModels();
});

modelSelect.addEventListener("change", () => {
  testButton.disabled = !installedModels.includes(modelSelect.value);
});

adminForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!adminForm.reportValidity()) return;
  if (!installedModels.includes(modelSelect.value)) {
    adminFeedback.textContent = "Refresh the model list and select an installed model before saving.";
    return;
  }
  const controls = adminForm.querySelectorAll("input, select, button");
  controls.forEach((control) => {
    control.disabled = true;
  });
  adminFeedback.textContent = "";
  try {
    await saveLocalAISettings({
      baseUrl: baseUrlInput.value.trim(),
      model: modelSelect.value
    });
    savedModel = modelSelect.value;
    adminFeedback.textContent = `Default model saved: ${savedModel}.`;
  } catch (error) {
    adminFeedback.textContent = error.message || "Could not save the selected model.";
  } finally {
    controls.forEach((control) => {
      control.disabled = false;
    });
    testButton.disabled = !installedModels.includes(modelSelect.value);
  }
});

testButton.addEventListener("click", async () => {
  if (!installedModels.includes(modelSelect.value)) {
    testResult.textContent = "Select an installed model first.";
    testResult.classList.add("is-fail");
    return;
  }
  testButton.disabled = true;
  testResult.classList.remove("is-pass", "is-fail");
  testResult.textContent = "Sending test prompt…";
  let responseText = "";
  try {
    await streamLocalChat({
      model: modelSelect.value,
      baseUrl: baseUrlInput.value.trim(),
      messages: [{ role: "user", content: "Reply with exactly this word and nothing else: WORKING" }],
      onToken(token) {
        responseText += token;
        testResult.textContent = responseText;
      }
    });
    if (/\bworking\b/i.test(responseText)) {
      testResult.textContent = `PASS — ${responseText.trim()}`;
      testResult.classList.add("is-pass");
    } else {
      testResult.textContent = `Response received, but it did not include WORKING: ${responseText.trim() || "(empty response)"}`;
      testResult.classList.add("is-fail");
    }
  } catch (error) {
    testResult.textContent = `FAIL — ${error.message || "The model test could not complete."}`;
    testResult.classList.add("is-fail");
  } finally {
    testButton.disabled = !installedModels.includes(modelSelect.value);
  }
});
