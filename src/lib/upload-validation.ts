/** Shared client-side upload guard; the server repeats every check authoritatively. */
export const MAX_CONTRACT_UPLOAD_BYTES = 4 * 1024 * 1024;

const ACCEPTED_EXTENSIONS = [".pdf", ".docx"] as const;

/** Return a user-facing validation error, or null when the file can be submitted. */
export function validateContractUpload(file: { name: string; size: number }): string | null {
  const normalizedName = file.name.trim().toLocaleLowerCase("en");
  if (!ACCEPTED_EXTENSIONS.some((extension) => normalizedName.endsWith(extension))) {
    return "Choose a PDF or DOCX file with selectable text.";
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "The selected file is empty. Choose a non-empty PDF or DOCX file.";
  }
  if (file.size > MAX_CONTRACT_UPLOAD_BYTES) {
    return `The selected file is larger than the 4 MiB upload limit (${(file.size / 1024 / 1024).toFixed(2)} MiB).`;
  }
  return null;
}
