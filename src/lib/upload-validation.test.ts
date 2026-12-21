import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_CONTRACT_UPLOAD_BYTES, validateContractUpload } from "@/lib/upload-validation";

describe("client upload validation", () => {
  it("accepts PDF and DOCX names at the configured client limit", () => {
    assert.equal(validateContractUpload({ name: "agreement.PDF", size: MAX_CONTRACT_UPLOAD_BYTES }), null);
    assert.equal(validateContractUpload({ name: "agreement.docx", size: 12_000 }), null);
  });

  it("rejects unsupported, empty, and oversized selections before upload", () => {
    assert.match(validateContractUpload({ name: "agreement.pdf.exe", size: 100 }) ?? "", /PDF or DOCX/i);
    assert.match(validateContractUpload({ name: "agreement.pdf", size: 0 }) ?? "", /empty/i);
    assert.match(validateContractUpload({ name: "agreement.docx", size: MAX_CONTRACT_UPLOAD_BYTES + 1 }) ?? "", /4 MiB/i);
  });
});
