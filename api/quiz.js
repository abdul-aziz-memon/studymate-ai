const { handleQuizBody } = require("../lib/quiz-api");
const { sendJson } = require("../lib/chat-api");

const { getJsonRequestBody } = require("../lib/request-body");

const maxRequestBytes = 32 * 1024;

async function handler(request, response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { error: "Use POST to create a quiz." });
    return;
  }
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    sendJson(response, 415, { error: "Quiz requests must use JSON." });
    return;
  }
  try {
    await handleQuizBody(getJsonRequestBody(request, maxRequestBytes), response);
  } catch (error) {
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Could not read a quiz request:", error.message);
    sendJson(response, 400, { error: "Could not read the quiz request." });
  }
}

module.exports = handler;