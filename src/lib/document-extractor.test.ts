import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DocumentExtractionError,
  extractContractDocument,
  formatPagesAsDocumentText,
  getMaxUploadBytes,
  sanitizeFileName,
} from "@/lib/document-extractor";

function makeFile(name: string, contents: string | Uint8Array): File {
  // Copy bytes into a standalone ArrayBuffer to satisfy the DOM BlobPart typing under TS 6.
  const blobPart: BlobPart = typeof contents === "string"
    ? contents
    : Uint8Array.from(contents).buffer as ArrayBuffer;
  return new File([blobPart], name);
}

describe("document extraction safeguards", () => {
  it("formats extracted pages with stable source page labels", () => {
    assert.equal(
      formatPagesAsDocumentText([
        { page: 1, text: "  First clause  " },
        { page: 3, text: "Second clause" },
      ]),
      "[PAGE 1]\nFirst clause\n\n[PAGE 3]\nSecond clause",
    );
  });

  it("strips directory components and unsafe filename characters", () => {
    assert.equal(sanitizeFileName("../../offer:<draft>.pdf"), "offer__draft_.pdf");
    assert.equal(sanitizeFileName("\u0000\u0001"), "contract");
  });

  it("rejects empty documents before parsing", async () => {
    await assert.rejects(
      extractContractDocument(makeFile("empty.pdf", "")),
      (error: unknown) => error instanceof DocumentExtractionError && error.code === "EMPTY_FILE" && error.statusCode === 400,
    );
  });

  it("rejects unsupported file types", async () => {
    await assert.rejects(
      extractContractDocument(makeFile("contract.txt", "not a contract parser input")),
      (error: unknown) => error instanceof DocumentExtractionError && error.code === "UNSUPPORTED_FILE_TYPE" && error.statusCode === 415,
    );
  });

  it("rejects fake PDFs before invoking the parser", async () => {
    await assert.rejects(
      extractContractDocument(makeFile("contract.pdf", "not a PDF")),
      (error: unknown) => error instanceof DocumentExtractionError && error.code === "INVALID_PDF" && error.statusCode === 415,
    );
  });

  it("rejects DOCX uploads without a ZIP signature", async () => {
    await assert.rejects(
      extractContractDocument(makeFile("contract.docx", "not a DOCX")),
      (error: unknown) => error instanceof DocumentExtractionError && error.code === "INVALID_DOCX" && error.statusCode === 415,
    );
  });

  it("enforces the server-side upload byte limit", async () => {
    const oversizedFile = makeFile("oversized.pdf", new Uint8Array(getMaxUploadBytes() + 1));
    await assert.rejects(
      extractContractDocument(oversizedFile),
      (error: unknown) => error instanceof DocumentExtractionError && error.code === "FILE_TOO_LARGE" && error.statusCode === 413,
    );
  });
});
