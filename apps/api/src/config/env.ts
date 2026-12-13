import dotenv from 'dotenv';

dotenv.config();

export const DEV_DEFAULT_JWT_SECRET = 'drdo-dev-secret-change-me';

function positiveNumber(raw: string | undefined, fallback: number): number {
  if (!raw || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function resolveJwtSecret(nodeEnv: string, rawSecret: string | undefined): string {
  const trimmed = rawSecret?.trim() ?? '';
  if (nodeEnv === 'production') {
    if (!trimmed || trimmed === DEV_DEFAULT_JWT_SECRET || trimmed.length < 32) {
      throw new Error(
        '[env] JWT_SECRET must be set to a strong secret (>= 32 chars, not the dev default) when NODE_ENV=production',
      );
    }
    return trimmed;
  }
  return trimmed || DEV_DEFAULT_JWT_SECRET;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

const appUrl = process.env.APP_URL ?? 'http://localhost:5173';
const publicUrl = new URL(appUrl);
if (!['http:', 'https:'].includes(publicUrl.protocol)) {
  throw new Error('[env] APP_URL must use HTTP or HTTPS');
}

export const env = {
  nodeEnv,
  port: positiveNumber(process.env.PORT, 4005),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/drdo',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  jwtSecret: resolveJwtSecret(nodeEnv, process.env.JWT_SECRET),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
  refreshTokenTtlDays: positiveNumber(process.env.REFRESH_TOKEN_TTL_DAYS, 30),
  passwordResetTtlMinutes: positiveNumber(process.env.PASSWORD_RESET_TTL_MINUTES, 20),
  cookieSecure: process.env.COOKIE_SECURE === 'true' || nodeEnv === 'production',
  appUrl,
  publicOrigin: publicUrl.origin,
  resendApiKey: process.env.RESEND_API_KEY ?? '',
  mailFrom: process.env.MAIL_FROM ?? 'DrDo.vn <no-reply@drdo.vn>',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  telegramChatId: process.env.TELEGRAM_CHAT_ID ?? '',
} as const;
