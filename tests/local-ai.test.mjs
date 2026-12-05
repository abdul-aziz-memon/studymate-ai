import test from "node:test";
import assert from "node:assert/strict";
import {
  checkOllamaStatus,
  generateLocalJSON,
  getLocalAISettings,
  saveLocalAISettings,
  streamLocalChat
} from "../js/local-ai.js";
import { exportAllDataJSON, getUserProfile } from "../js/local-db.js";

async function useFetch(fakeFetch, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  try {
    return await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("streamLocalChat parses NDJSON records split across response chunks", async () => {
  await saveLocalAISettings({ baseUrl: "http://localhost:11434", model: "qwen2.5:7b" });
  const tokens = [];
  let completedChunk;
  const encoded = new TextEncoder();
  const chunks = [
    '{"message":{"content":"Hello"',
    '}}\n{"message":{"content":" there"},"done":false}\n{"message":{"content":"!"},"done":true}\n'
  ];

  await useFetch(async (url, options) => {
    assert.equal(url, "http://localhost:11434/api/chat");
    const request = JSON.parse(options.body);
    assert.equal(request.model, "qwen2.5:7b");
    assert.equal(request.stream, true);
    assert.equal(request.options.repeat_penalty, 1.2);
    return new Response(new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(encoded.encode(chunk)));
        controller.close();
      }
    }));
  }, async () => {
    await streamLocalChat({
      messages: [{ role: "user", content: "Hi" }],
      onToken: (token) => tokens.push(token),
      onDone: (chunk) => { completedChunk = chunk; }
    });
  });

  assert.deepEqual(tokens, ["Hello", " there", "!"]);
  assert.equal(completedChunk.done, true);
});

test("generateLocalJSON strips a markdown JSON fence and requests JSON mode", async () => {
  await saveLocalAISettings({ baseUrl: "http://localhost:11434", model: "gemma3:1b" });
  await useFetch(async (url, options) => {
    assert.equal(url, "http://localhost:11434/api/chat");
    const request = JSON.parse(options.body);
    assert.equal(request.stream, false);
    assert.equal(request.format, "json");
    assert.equal(request.options.repeat_penalty, 1.2);
    assert.equal(request.options.temperature, 0.4);
    return new Response(JSON.stringify({
      message: { content: '```json\n{"topic":"Fractions","suggestions":["Compare fractions"]}\n```' }
    }), { headers: { "Content-Type": "application/json" } });
  }, async () => {
    assert.deepEqual(await generateLocalJSON({ system: "Return JSON.", prompt: "Classify." }), {
      topic: "Fractions",
      suggestions: ["Compare fractions"]
    });
  });
});

test("checkOllamaStatus returns an offline result when the local API cannot be reached", async () => {
  const status = await useFetch(async () => {
    throw new TypeError("Failed to fetch");
  }, () => checkOllamaStatus());

  assert.equal(status.online, false);
  assert.deepEqual(status.models, []);
  assert.match(status.error, /Failed to fetch/);
});

test("checkOllamaStatus reads installed model names", async () => {
  const status = await useFetch(async () => new Response(JSON.stringify({
    models: [{ name: "qwen2.5:7b" }, { model: "llama3.2:3b" }]
  }), { headers: { "Content-Type": "application/json" } }), () => checkOllamaStatus());

  assert.deepEqual(status, { online: true, models: ["qwen2.5:7b", "llama3.2:3b"] });
});

test("selected Ollama settings persist in the IndexedDB profile and backup", async () => {
  await saveLocalAISettings({ baseUrl: "http://127.0.0.1:11434/", model: "llama3.2:3b" });

  assert.deepEqual(await getLocalAISettings(), {
    baseUrl: "http://127.0.0.1:11434",
    model: "llama3.2:3b"
  });
  const profile = await getUserProfile();
  assert.equal(profile.ollamaModel, "llama3.2:3b");
  assert.equal(profile.ollamaBaseUrl, "http://127.0.0.1:11434");

  const backup = JSON.parse(await exportAllDataJSON());
  assert.equal(backup.data.profile[0].ollamaModel, "llama3.2:3b");
  assert.equal(backup.data.profile[0].ollamaBaseUrl, "http://127.0.0.1:11434");
});
