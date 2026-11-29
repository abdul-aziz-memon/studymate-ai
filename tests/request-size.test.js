const test = require("node:test");
const assert = require("node:assert/strict");
const handlers = [
  ["chat", require("../api/chat"), 8 * 1024 * 1024],
  ["quiz", require("../api/quiz"), 32 * 1024],
  ["topics", require("../api/topics"), 64 * 1024]
];

function createResponse() {
  return {
    statusCode: null,
    data: null,
    setHeader() {},
    writeHead(statusCode) {
      this.statusCode = statusCode;
    },
    end(data) {
      this.data = JSON.parse(data);
    }
  };
}

for (const [name, handler, maxBytes] of handlers) {
  test(`rejects an oversized ${name} request using its content-length header`, async () => {
    const response = createResponse();
    const body = {};
    body.circular = body;
    await handler({
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(maxBytes + 1) },
      body
    }, response);
    assert.equal(response.statusCode, 413);
    assert.deepEqual(response.data, { error: "Request is too large." });
  });
}
