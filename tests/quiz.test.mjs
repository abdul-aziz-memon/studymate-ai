import test from "node:test";
import assert from "node:assert/strict";
import { generateQuiz } from "../js/quiz.js";
import { saveLocalAISettings } from "../js/local-ai.js";

test("generated quizzes remove option letters and use the exact correct-answer text", async () => {
  await saveLocalAISettings({ baseUrl: "http://localhost:11434", model: "qwen2.5:7b" });
  const originalFetch = globalThis.fetch;
  const questions = Array.from({ length: 5 }, (_, index) => ({
    question: index === 0 ? "Which reaction breaks compounds down?" : `Question ${index + 1}?`,
    options: index === 0
      ? ["A synthesis reaction", "B decomposition reaction", "C replacement reaction", "D combustion reaction"]
      : ["First option", "Second option", "Third option", "Fourth option"],
    correctAnswer: index === 0 ? "B. decomposition reaction" : "First option",
    correctIndex: 0,
    explanation: "This explains the correct answer."
  }));
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.match(request.messages[0].content, /Do NOT prefix options with A, B, C, or D/);
    assert.match(request.messages[0].content, /correctAnswer must exactly match/);
    return new Response(JSON.stringify({
      message: { content: JSON.stringify({ title: "Chemical Reactions", questions }) }
    }), { headers: { "Content-Type": "application/json" } });
  };

  try {
    const quiz = await generateQuiz("Chemical reactions");
    assert.deepEqual(quiz.questions[0].options, [
      "synthesis reaction",
      "decomposition reaction",
      "replacement reaction",
      "combustion reaction"
    ]);
    assert.equal(quiz.questions[0].answerIndex, 1);
    assert.equal(quiz.questions[1].answerIndex, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
