import { env } from '../config/env.js';
import { ApiError } from './apiError.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

const sentEmails: EmailMessage[] = [];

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
  if (!env.resendApiKey) {
    assertEmailConfigured();
    if (env.nodeEnv === 'test') {
      sentEmails.push(message);
    } else {
      console.info(`[mailer] (dev sink) to=${message.to} subject="${message.subject}"`);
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
      from: env.mailFrom,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    console.error(`[mailer] Resend delivery failed (${response.status}): ${body}`);
    throw new ApiError(
      503,
      'EMAIL_SERVICE_UNAVAILABLE',
      'Không thể gửi email lúc này. Vui lòng thử lại sau.',
    );
  }
}
