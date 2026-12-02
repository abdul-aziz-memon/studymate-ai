const test = require("node:test");
const assert = require("node:assert/strict");
const { handleQuizBody, parseQuizResponse, validateQuizRequest } = require("../lib/quiz-api");

function createResponse() {
  return {
    statusCode: null,
    data: null,
    writeHead(statusCode) {
      this.statusCode = statusCode;
    },
    end(data) {
      this.data = JSON.parse(data);
    }
  };
}

function validQuiz() {
  return {
    title: "Physics",
    questions: Array.from({ length: 5 }, (_, index) => ({
      q: `Question ${index + 1}?`,
      options: ["One", "Two", "Three", "Four"],
      answerIndex: 0,
      explanation: "Because it is correct."
    }))
  };
}

test("validates quiz request topic and profile", () => {
  assert.deepEqual(validateQuizRequest({ topic: "  Physics  " }), {
    topic: "Physics",
    context: "",
    studentProfile: null
  });
  assert.throws(() => validateQuizRequest({ topic: "" }), /Quiz topics/);
  assert.throws(() => validateQuizRequest({
    topic: "Physics",
    studentProfile: { displayName: "Alex", grade: "University" }
  }), /student profile is invalid/);
});

test("rejects malformed model quizzes", () => {
  const quiz = validQuiz();
  quiz.questions[0].answerIndex = 4;
  assert.throws(() => parseQuizResponse({
    choices: [{ message: { content: JSON.stringify(quiz) } }]
  }), /invalid quiz question/);
});

test("rejects extra JSON fields and duplicate options", () => {
  const quizWithExtraField = validQuiz();
  quizWithExtraField.extra = "unexpected";
  assert.throws(() => parseQuizResponse({
    choices: [{ message: { content: JSON.stringify(quizWithExtraField) } }]
  }), /invalid quiz/);

  const quizWithDuplicateOption = validQuiz();
  quizWithDuplicateOption.questions[0].options[3] = "One";
  assert.throws(() => parseQuizResponse({
    choices: [{ message: { content: JSON.stringify(quizWithDuplicateOption) } }]
  }), /invalid quiz question/);
});
test("returns a five-question quiz from Groq", async (t) => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.GROQ_API_KEY;
  t.after(() => {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalApiKey;
    }
  });
  process.env.GROQ_API_KEY = "test-key";
  let upstreamBody;
  const psychologyQuiz = validQuiz();
  psychologyQuiz.title = "Grade 12 Psychology";
  psychologyQuiz.questions[0].q = "Which field studies memory and behavior?";
  global.fetch = async (_url, options) => {
    upstreamBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(psychologyQuiz) } }] })
    };
  };

  const response = createResponse();
  await handleQuizBody({ topic: "Psychology Quiz Class 12th" }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.data.questions.length, 5);
  assert.equal(response.data.title, "Grade 12 Psychology");
  assert.equal(upstreamBody.response_format.type, "json_object");
  assert.match(upstreamBody.messages[0].content, /exactly this shape/);
  assert.match(upstreamBody.messages[0].content, /Psychology is not Biology/);
  assert.equal(JSON.parse(upstreamBody.messages[1].content).topic, "Psychology Quiz Class 12th");
});