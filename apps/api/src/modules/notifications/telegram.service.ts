import { env } from '../../config/env.js';
import {
  getNotificationRuntimeConfig,
  type NotificationRuntimeConfig,
} from '../settings/settings.service.js';

export interface SentTelegramMessage {
  chatId: string;
  text: string;
  sentAt: string;
}

const sentTelegramMessages: SentTelegramMessage[] = [];

type FetchLike = typeof fetch;
let testFetchOverride: FetchLike | null = null;

export function getSentTelegramMessages(): ReadonlyArray<SentTelegramMessage> {
  return sentTelegramMessages;
}

export function clearSentTelegramMessages(): void {
  sentTelegramMessages.length = 0;
}

export function setTelegramFetchForTest(fetchImpl: FetchLike | null): void {
  testFetchOverride = fetchImpl;
}

export function redactTelegramSecrets(input: string, botToken?: string): string {
  let output = input;
  if (botToken && botToken.trim() !== '') {
    output = output.split(botToken.trim()).join('[REDACTED]');
  }
  return output.replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot[REDACTED]');
}

export async function sendTelegramMessage(
  text: string,
  telegramConfig?: NotificationRuntimeConfig['telegram'],
): Promise<void> {
  const config = telegramConfig ?? (await getNotificationRuntimeConfig()).telegram;
  if (!config.enabled) {
    return;
  }

  const { botToken, chatId } = config;
  if (!botToken || !chatId) {
    return;
  }

  if (env.nodeEnv === 'test' && !testFetchOverride) {
    sentTelegramMessages.push({
      chatId,
      text,
      sentAt: new Date().toISOString(),
    });
    return;
  }

  const fetcher = testFetchOverride ?? fetch;
  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;

  try {
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const safeBody = redactTelegramSecrets(body, botToken).slice(0, 300);
      throw new Error(`Telegram API trả về mã lỗi ${response.status}${safeBody ? `: ${safeBody}` : ''}`);
    }
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    throw new Error(redactTelegramSecrets(rawMessage, botToken));
  }
}
