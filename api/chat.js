const { handleChatBody, sendJson } = require("../lib/chat-api");

const { getJsonRequestBody } = require("../lib/request-body");

const maxRequestBytes = 8 * 1024 * 1024;

async function handler(request, response) {
  response.setHeader("X-Content-Type-Options", "nosniff");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { error: "Use POST to send a chat message." });
    return;
  }
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    sendJson(response, 415, { error: "Chat requests must use JSON." });
    return;
  }

  try {
    const body = getJsonRequestBody(request, maxRequestBytes);
    await handleChatBody(body, response);
  } catch (error) {
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Could not read a chat request:", error.message);
    sendJson(response, 400, { error: "Could not read the chat request." });
  }
}

module.exports = handler;
