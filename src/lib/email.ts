import { randomBytes } from "node:crypto";

export class EmailDeliveryError extends Error {
  constructor(message: string, public readonly statusCode = 503) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

function applicationUrl(): URL {
  const value = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!value) throw new EmailDeliveryError("The application URL is not configured.", 503);
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost")) {
      throw new Error("Production application URLs must use HTTPS.");
    }
    return url;
  } catch {
    throw new EmailDeliveryError("The application URL is not configured correctly.", 503);
  }
}

function emailConfiguration(): { apiKey: string; from: string } {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    throw new EmailDeliveryError("Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM.", 503);
  }
  return { apiKey, from };
}

async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const { apiKey, from } = emailConfiguration();
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [input.to], subject: input.subject, text: input.text, html: input.html }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new EmailDeliveryError("The email could not be sent. Please try again later.", 503);
}

export function createRawVerificationToken(): string {
  return randomBytes(32).toString("hex");
}

export async function sendVerificationEmail(input: {
  to: string;
  name: string;
  rawToken: string;
}): Promise<void> {
  const verifyUrl = new URL("/verify-email", applicationUrl());
  // A URL fragment is not sent in HTTP requests or routine access logs. The UI POSTs the token
  // only when the user selects Verify.
  verifyUrl.hash = `token=${input.rawToken}`;
  const safeName = escapeHtml(input.name);
  const link = verifyUrl.toString();
  await sendEmail({
    to: input.to,
    subject: "Verify your Hizaki Labs ContractClear AI account",
    text: `Hello ${input.name},\n\nVerify your email address to activate your ContractClear AI account: ${link}\n\nThis link expires in 24 hours. If you did not create this account, you can ignore this message.`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#14251d;max-width:560px;margin:0 auto;padding:24px"><p style="color:#2b8b63;font-weight:700">HIZAKI LABS</p><h1 style="font-size:24px">Verify your email</h1><p>Hello ${safeName},</p><p>Confirm this email address to activate your ContractClear AI account.</p><p><a href="${link}" style="display:inline-block;background:#1f7956;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px">Verify email address</a></p><p style="font-size:13px;color:#5f6e66">This link expires in 24 hours. If you did not create this account, you can ignore this message.</p><p style="font-size:12px;color:#78857f">ContractClear AI provides informational contract analysis, not formal legal advice.</p></div>`,
  });
}

export async function sendTeamInvitationEmail(input: {
  to: string;
  teamName: string;
  inviterName: string;
  rawToken: string;
}): Promise<void> {
  const inviteUrl = new URL("/team/accept", applicationUrl());
  // The invitation bearer token stays in a fragment and is sent in a same-origin POST on accept.
  inviteUrl.hash = `token=${input.rawToken}`;
  const safeTeam = escapeHtml(input.teamName);
  const safeInviter = escapeHtml(input.inviterName);
  const link = inviteUrl.toString();
  await sendEmail({
    to: input.to,
    subject: `Invitation to join ${input.teamName} on ContractClear AI`,
    text: `${input.inviterName} invited you to join ${input.teamName} on ContractClear AI.\n\nAccept the invitation here: ${link}\n\nThe invitation expires in 7 days and can only be accepted by signing in with this email address. ContractClear AI provides informational contract analysis, not legal advice.`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#14251d;max-width:560px;margin:0 auto;padding:24px"><p style="color:#2b8b63;font-weight:700">HIZAKI LABS · CONTRACTCLEAR AI</p><h1 style="font-size:24px">You’re invited to join a team</h1><p>${safeInviter} invited you to join <strong>${safeTeam}</strong>.</p><p>Sign in or create an account using this email address, then accept the invitation.</p><p><a href="${link}" style="display:inline-block;background:#1f7956;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px">Review invitation</a></p><p style="font-size:13px;color:#5f6e66">This invitation expires in 7 days and can only be accepted by the invited email address. ContractClear AI is informational support, not legal advice or approval to sign.</p></div>`,
  });
}
