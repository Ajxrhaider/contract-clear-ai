import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readBoundedFormData, RequestBodyLimitError } from "@/lib/bounded-form-data";

describe("bounded multipart request parsing", () => {
  it("parses valid form data when it is within the byte limit", async () => {
    const form = new FormData();
    form.set("jurisdiction", "Nigeria (FCT Abuja)");
    form.set("file", new Blob(["synthetic contract"]), "sample.pdf");
    const request = new Request("https://test.invalid/api/analyze", { method: "POST", body: form });

    const parsed = await readBoundedFormData(request, 10_000);
    assert.equal(parsed.get("jurisdiction"), "Nigeria (FCT Abuja)");
    assert.equal((parsed.get("file") as File).name, "sample.pdf");
  });

  it("rejects an oversized declared length before consuming the body", async () => {
    const request = new Request("https://test.invalid/api/analyze", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=test",
        "content-length": "9999",
      },
      body: "small",
    });

    await assert.rejects(readBoundedFormData(request, 100), RequestBodyLimitError);
  });

  it("enforces the stream limit even when Content-Length is absent", async () => {
    const request = new Request("https://test.invalid/api/analyze", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=test" },
      body: "x".repeat(1_024),
    });

    await assert.rejects(readBoundedFormData(request, 64), RequestBodyLimitError);
  });

  it("rejects non-multipart requests and malformed bounded multipart bodies", async () => {
    const jsonRequest = new Request("https://test.invalid/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    await assert.rejects(readBoundedFormData(jsonRequest, 100), /multipart\/form-data/i);

    const malformedRequest = new Request("https://test.invalid/api/analyze", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=test" },
      body: "not a multipart body",
    });
    await assert.rejects(readBoundedFormData(malformedRequest, 100), /failed to parse|form data/i);
  });
});
