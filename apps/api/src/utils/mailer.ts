import { env } from '../config/env.js';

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

export async function sendEmail(message: EmailMessage): Promise<void> {
  if (!env.resendApiKey) {
    if (env.nodeEnv === 'production') {
      throw new Error('RESEND_API_KEY is not configured in production');
    }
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
    throw new Error(`Email delivery failed (${response.status}): ${body}`);
  }
}
