/** Raised when a multipart request crosses the route's enforced body-size ceiling. */
export class RequestBodyLimitError extends Error {
  constructor() {
    super("Multipart request exceeds the configured byte limit.");
    this.name = "RequestBodyLimitError";
  }
}

/**
 * Read multipart bodies with a byte ceiling before parsing or buffering FormData.
 * A Content-Length check is an early optimization only; the stream is always bounded too.
 */
export async function readBoundedFormData(request: Request, maxBytes: number): Promise<FormData> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError("A positive safe multipart body limit is required.");
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType)) {
    throw new TypeError("Expected a multipart/form-data request.");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    throw new RequestBodyLimitError();
  }
  if (!request.body) throw new TypeError("Multipart request body is missing.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new RequestBodyLimitError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  // Rebuild a Request without a stale/attacker-controlled Content-Length before invoking
  // the platform multipart parser; the copied body is already bounded by maxBytes.
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  const boundedRequest = new Request(request.url, {
    method: request.method,
    headers,
    body: bytes.buffer as ArrayBuffer,
  });
  return boundedRequest.formData();
}
