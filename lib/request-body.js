function getJsonRequestBody(request, maxRequestBytes) {
  const contentLength = request.headers?.["content-length"];
  if (contentLength !== undefined) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxRequestBytes) {
      throw Object.assign(new Error("Request is too large."), { statusCode: 413 });
    }
  }

  const body = request.body;
  if (typeof body === "string") {
    if (Buffer.byteLength(body) > maxRequestBytes) {
      throw Object.assign(new Error("Request is too large."), { statusCode: 413 });
    }
    try {
      return JSON.parse(body);
    } catch {
      throw Object.assign(new Error("Request must contain valid JSON."), { statusCode: 400 });
    }
  }

  if (body && typeof body === "object") {
    let serialized;
    try {
      serialized = JSON.stringify(body);
    } catch {
      throw Object.assign(new Error("Request must contain valid JSON."), { statusCode: 400 });
    }
    if (Buffer.byteLength(serialized || "") > maxRequestBytes) {
      throw Object.assign(new Error("Request is too large."), { statusCode: 413 });
    }
    return body;
  }

  throw Object.assign(new Error("Request must contain valid JSON."), { statusCode: 400 });
}

module.exports = { getJsonRequestBody };
