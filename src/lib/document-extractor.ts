import { extname } from "node:path";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export const DEFAULT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENT_PAGES = 200;
const DOCX_ESTIMATED_WORDS_PER_PAGE = 500;

export interface ExtractedPage {
  page: number;
  text: string;
}

export interface ExtractedDocument {
  fileName: string;
  fileType: "pdf" | "docx";
  pageCount: number;
  pageCountEstimated: boolean;
  pages: ExtractedPage[];
}

export interface ExtractDocumentOptions {
  /** If provided, extract only the first N pages for the free-tier page limit. */
  maxPages?: number;
}

/** Canonical source format shared by analysis, signed chat sessions, comparison, and citations. */
export function formatPagesAsDocumentText(pages: ExtractedPage[]): string {
  return pages
    .map((page) => `[PAGE ${page.page}]\n${page.text.trim()}`)
    .join("\n\n");
}

export class DocumentExtractionError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = "DocumentExtractionError";
  }
}

export function getMaxUploadBytes(): number {
  const configured = Number(process.env.MAX_UPLOAD_BYTES);
  if (!Number.isSafeInteger(configured) || configured < 256 * 1024) {
    return DEFAULT_MAX_UPLOAD_BYTES;
  }
  // Keep uploads below common serverless request-body limits, including multipart overhead.
  return Math.min(configured, DEFAULT_MAX_UPLOAD_BYTES);
}

export function sanitizeFileName(fileName: string): string {
  const withoutPath = fileName.replace(/^.*[\\/]/, "");
  const withoutControls = Array.from(withoutPath)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join("");
  const cleaned = withoutControls
    .replace(/[<>:"|?*]/g, "_")
    .trim()
    .slice(0, 180);
  return cleaned || "contract";
}

function countWords(value: string): number {
  return value.trim() ? value.trim().split(/\s+/).length : 0;
}

function splitLargeParagraph(paragraph: string): string[] {
  const words = paragraph.trim().split(/\s+/).filter(Boolean);
  const output: string[] = [];
  for (let start = 0; start < words.length; start += DOCX_ESTIMATED_WORDS_PER_PAGE) {
    output.push(words.slice(start, start + DOCX_ESTIMATED_WORDS_PER_PAGE).join(" "));
  }
  return output;
}

/**
 * DOCX does not carry dependable physical pagination without rendering it in a word processor.
 * Preserve explicit form-feed page breaks when present; otherwise use a clearly marked word-count
 * estimate instead of presenting a guessed value as an exact page count.
 */
function estimateDocxPages(text: string): string[] {
  const explicitPages = text.split(/\f/).map((page) => page.trim()).filter(Boolean);
  if (explicitPages.length > 1) return explicitPages;

  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const pages: string[] = [];
  let currentParagraphs: string[] = [];
  let currentWordCount = 0;

  const flush = () => {
    if (currentParagraphs.length) pages.push(currentParagraphs.join("\n\n"));
    currentParagraphs = [];
    currentWordCount = 0;
  };

  for (const paragraph of paragraphs) {
    const paragraphWords = countWords(paragraph);
    if (paragraphWords > DOCX_ESTIMATED_WORDS_PER_PAGE) {
      flush();
      pages.push(...splitLargeParagraph(paragraph));
      continue;
    }

    if (
      currentParagraphs.length > 0 &&
      currentWordCount + paragraphWords > DOCX_ESTIMATED_WORDS_PER_PAGE
    ) {
      flush();
    }
    currentParagraphs.push(paragraph);
    currentWordCount += paragraphWords;
  }
  flush();

  return pages.length ? pages : [text.trim()];
}

function ensureDocumentHasText(pages: ExtractedPage[]): void {
  if (!pages.some((page) => page.text.trim().length > 0)) {
    throw new DocumentExtractionError(
      "No selectable text was found. This may be a scanned image-only document; use a text-based PDF or DOCX.",
      422,
      "NO_EXTRACTABLE_TEXT",
    );
  }
}

export async function extractContractDocument(
  file: File,
  options: ExtractDocumentOptions = {},
): Promise<ExtractedDocument> {
  if (file.size <= 0) {
    throw new DocumentExtractionError("The uploaded file is empty.", 400, "EMPTY_FILE");
  }
  if (file.size > getMaxUploadBytes()) {
    throw new DocumentExtractionError(
      `The file is too large. The current upload limit is ${Math.floor(getMaxUploadBytes() / (1024 * 1024))} MB.`,
      413,
      "FILE_TOO_LARGE",
    );
  }

  const fileName = sanitizeFileName(file.name || "contract");
  const extension = extname(fileName).toLowerCase();
  if (extension !== ".pdf" && extension !== ".docx") {
    throw new DocumentExtractionError(
      "Unsupported file type. Upload a PDF or DOCX contract.",
      415,
      "UNSUPPORTED_FILE_TYPE",
    );
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(await file.arrayBuffer());
  } catch {
    throw new DocumentExtractionError("The uploaded file could not be read.", 400, "FILE_READ_FAILED");
  }

  if (extension === ".pdf") {
    if (bytes.length < 5 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new DocumentExtractionError("The file does not have a valid PDF signature.", 415, "INVALID_PDF");
    }

    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    try {
      const info = await parser.getInfo();
      const pageCount = Number(info.total);
      if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
        throw new DocumentExtractionError("The PDF has no readable pages.", 422, "INVALID_PDF_PAGES");
      }
      if (pageCount > MAX_DOCUMENT_PAGES) {
        throw new DocumentExtractionError(
          `Documents over ${MAX_DOCUMENT_PAGES} pages are not supported yet. Split the file and try again.`,
          413,
          "TOO_MANY_PAGES",
        );
      }

      const result = await parser.getText(
        options.maxPages ? { first: options.maxPages } : undefined,
      );
      const pages = result.pages.map((page) => ({
        page: Number(page.num),
        text: String(page.text ?? "").trim(),
      }));
      ensureDocumentHasText(pages);
      return {
        fileName,
        fileType: "pdf",
        pageCount,
        pageCountEstimated: false,
        pages,
      };
    } catch (error) {
      if (error instanceof DocumentExtractionError) throw error;
      throw new DocumentExtractionError(
        "The PDF could not be read. It may be encrypted, damaged, or use unsupported encoding.",
        422,
        "PDF_PARSE_FAILED",
      );
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  }

  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new DocumentExtractionError("The file does not have a valid DOCX signature.", 415, "INVALID_DOCX");
  }

  let rawText: string;
  try {
    const result = await mammoth.extractRawText({ buffer: bytes });
    rawText = result.value.split(String.fromCharCode(0)).join("").replace(/\r\n?/g, "\n").trim();
  } catch {
    throw new DocumentExtractionError(
      "The DOCX could not be read. Re-save it as a standard Microsoft Word DOCX file and try again.",
      422,
      "DOCX_PARSE_FAILED",
    );
  }

  if (!rawText) {
    throw new DocumentExtractionError("No readable text was found in this DOCX file.", 422, "NO_EXTRACTABLE_TEXT");
  }

  const estimatedPages = estimateDocxPages(rawText);
  if (estimatedPages.length > MAX_DOCUMENT_PAGES) {
    throw new DocumentExtractionError(
      `Documents over ${MAX_DOCUMENT_PAGES} estimated pages are not supported yet. Split the file and try again.`,
      413,
      "TOO_MANY_PAGES",
    );
  }

  const selectedPages = options.maxPages
    ? estimatedPages.slice(0, options.maxPages)
    : estimatedPages;
  const pages = selectedPages.map((text, index) => ({ page: index + 1, text }));
  ensureDocumentHasText(pages);

  return {
    fileName,
    fileType: "docx",
    pageCount: estimatedPages.length,
    pageCountEstimated: true,
    pages,
  };
}
