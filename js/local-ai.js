import { getUserProfile, saveUserProfile } from "./local-db.js";

export const DEFAULT_OLLAMA_URL = "http://localhost:11434";
const OLLAMA_STATUS_TIMEOUT_MS = 2500;

function normalizeBaseUrl(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("Enter a valid Ollama URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Ollama URL must use HTTP or HTTPS.");
  }
  return url.href.replace(/\/+$/, "");
}

async function resolveSettings(model, baseUrl) {
  if (model && baseUrl) {
    return { model, baseUrl: normalizeBaseUrl(baseUrl) };
  }
  const profile = await getUserProfile();
  const selectedModel = model || profile.ollamaModel || "";
  if (!selectedModel) {
    throw new Error("No Ollama model is saved for this browser origin. Open Admin from this same site address, select an installed model, and save it.");
  }
  return {
    model: selectedModel,
    baseUrl: normalizeBaseUrl(baseUrl || profile.ollamaBaseUrl || DEFAULT_OLLAMA_URL)
  };
}

export async function getLocalAISettings() {
  const profile = await getUserProfile();
  return {
    baseUrl: normalizeBaseUrl(profile.ollamaBaseUrl || DEFAULT_OLLAMA_URL),
    model: typeof profile.ollamaModel === "string" ? profile.ollamaModel : ""
  };
}

export async function saveLocalAISettings({ baseUrl = DEFAULT_OLLAMA_URL, model = "" } = {}) {
  const normalizedUrl = normalizeBaseUrl(baseUrl);
  if (typeof model !== "string" || model.length > 200) {
    throw new Error("Choose a valid Ollama model.");
  }
  const profile = await getUserProfile();
  return saveUserProfile({
    ...profile,
    ollamaBaseUrl: normalizedUrl,
    ollamaModel: model
  });
}

export async function checkOllamaStatus(baseUrl = DEFAULT_OLLAMA_URL) {
  let controller;
  let timeoutId;
  try {
    const url = normalizeBaseUrl(baseUrl);
    controller = new AbortController();
    timeoutId = setTimeout(() => controller.abort(), OLLAMA_STATUS_TIMEOUT_MS);
    const response = await fetch(`${url}/api/tags`, { method: "GET", signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Ollama returned HTTP ${response.status}.`);
    }
    const data = await response.json();
    if (!data || !Array.isArray(data.models)) {
      throw new Error("Ollama returned an invalid model list.");
    }
    const models = data.models
      .map((entry) => typeof entry?.name === "string" ? entry.name : entry?.model)
      .filter((name) => typeof name === "string" && name.trim())
      .map((name) => name.trim());
    return { online: true, models };
  } catch (error) {
    const message = error?.name === "AbortError"
      ? "Ollama did not respond within 2.5 seconds."
      : error?.message || "Could not connect to Ollama.";
    return { online: false, models: [], error: message };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function readOllamaError(response) {
  let detail = "";
  try {
    const data = await response.json();
    detail = typeof data?.error === "string" ? data.error : "";
  } catch {
    detail = "";
  }
  return detail || `Ollama returned HTTP ${response.status}.`;
}

export async function streamLocalChat({
  messages,
  model,
  baseUrl,
  onToken,
  onDone,
  signal
} = {}) {
  if (!Array.isArray(messages) || !messages.length) {
    throw new Error("At least one chat message is required.");
  }
  const settings = await resolveSettings(model, baseUrl);
  const response = await fetch(`${settings.baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: settings.model,
      messages,
      stream: true,
      options: { repeat_penalty: 1.2 }
    }),
    signal
  });
  if (!response.ok) {
    throw new Error(await readOllamaError(response));
  }
  if (!response.body?.getReader) {
    throw new Error("Ollama did not return a readable response stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalChunk = null;
  const processLine = async (line) => {
    const content = line.trim();
    if (!content) return false;
    let chunk;
    try {
      chunk = JSON.parse(content);
    } catch {
      throw new Error("Ollama returned an invalid streaming response.");
    }
    if (typeof chunk?.error === "string") {
      throw new Error(chunk.error);
    }
    const token = chunk?.message?.content;
    if (typeof token === "string" && token && onToken) {
      await onToken(token);
    }
    if (chunk?.done === true) {
      finalChunk = chunk;
      if (onDone) await onDone(chunk);
      return true;
    }
    return false;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex >= 0) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        if (await processLine(line)) {
          return finalChunk;
        }
        newlineIndex = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      await processLine(buffer);
    }
    if (!finalChunk) {
      throw new Error("Ollama ended the response before it was complete.");
    }
    return finalChunk;
  } finally {
    reader.releaseLock();
  }
}

function stripJSONFences(content) {
  return content
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export async function generateLocalJSON({ system, prompt, model, baseUrl } = {}) {
  if (typeof system !== "string" || !system.trim() || typeof prompt !== "string" || !prompt.trim()) {
    throw new Error("A system instruction and prompt are required for local JSON generation.");
  }
  const settings = await resolveSettings(model, baseUrl);
  const response = await fetch(`${settings.baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: settings.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt }
      ],
      stream: false,
      format: "json",
      options: { repeat_penalty: 1.2, temperature: 0.4 }
    })
  });
  if (!response.ok) {
    throw new Error(await readOllamaError(response));
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Ollama returned an unreadable JSON response.");
  }
  const content = data?.message?.content ?? data?.response;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Ollama returned an empty JSON response.");
  }
  try {
    return JSON.parse(stripJSONFences(content));
  } catch {
    throw new Error("Ollama returned invalid JSON. Try a model that supports JSON mode.");
  }
}
