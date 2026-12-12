import { env } from '../config/env.js';
import { ApiError } from './apiError.js';
import { redactSensitiveText } from './logSanitizer.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  from?: string;
}

const sentEmails: EmailMessage[] = [];
let testEmailError: Error | null = null;

export function setEmailErrorForTest(error: Error | null): void {
  testEmailError = error;
}

export function getSentEmails(): ReadonlyArray<EmailMessage> {
  return sentEmails;
}

export function clearSentEmails(): void {
  sentEmails.length = 0;
}

export function assertEmailConfigured(): void {
  if (env.nodeEnv === 'production' && !env.resendApiKey) {
    throw new ApiError(
      503,
      'EMAIL_SERVICE_UNAVAILABLE',
      'Dịch vụ email chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
    );
  }
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  if (env.nodeEnv === 'test' && testEmailError) {
    throw testEmailError;
  }
  if (!env.resendApiKey) {
    assertEmailConfigured();
    if (env.nodeEnv === 'test') {
      sentEmails.push({
        ...message,
        from: message.from?.trim() || env.mailFrom,
      });
    } else {
      console.info(`[mailer] (dev sink) from=${message.from?.trim() || env.mailFrom} to=${message.to} subject="${message.subject}"`);
    }
    return;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: message.from?.trim() || env.mailFrom,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    console.error(`[mailer] Resend delivery failed (${response.status}): ${redactSensitiveText(body)}`);
    throw new ApiError(
      503,
      'EMAIL_SERVICE_UNAVAILABLE',
      'Không thể gửi email lúc này. Vui lòng thử lại sau.',
    );
  }
}
