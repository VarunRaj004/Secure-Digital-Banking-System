import { logger } from "../logger";

export interface Email {
  to: string;
  subject: string;
  text: string;
}

// No real email provider is wired up — EMAIL_PROVIDER_API_KEY is never
// set in this project. Rather than silently no-op (which would make
// password reset and email verification untestable and look broken),
// this logs the full email — including the actual reset/verify link —
// at info level, so running the app locally is enough to see and use
// the link. Swap this function body for a real provider (Resend,
// SendGrid, ...) call behind the same signature when deploying for
// real; nothing else in the app needs to change.
export async function sendEmail(email: Email): Promise<void> {
  if (process.env.EMAIL_PROVIDER_API_KEY) {
    throw new Error("EMAIL_PROVIDER_API_KEY is set but no real provider is wired up in sendEmail()");
  }
  logger.info({ email }, `[dev email] to=${email.to} subject="${email.subject}"\n${email.text}`);
}
