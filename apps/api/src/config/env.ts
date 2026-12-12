import dotenv from 'dotenv';

dotenv.config();

function positiveNumber(raw: string | undefined, fallback: number): number {
  if (!raw || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: positiveNumber(process.env.PORT, 4005),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/drdo',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  // Dev-only fallback keeps `cp .env.example .env` runnable; production must set JWT_SECRET.
  jwtSecret: process.env.JWT_SECRET ?? 'drdo-dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
  refreshTokenTtlDays: positiveNumber(process.env.REFRESH_TOKEN_TTL_DAYS, 30),
  passwordResetTtlMinutes: positiveNumber(process.env.PASSWORD_RESET_TTL_MINUTES, 20),
  cookieSecure: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production',
  appUrl: process.env.APP_URL ?? 'http://localhost:5173',
  resendApiKey: process.env.RESEND_API_KEY ?? '',
  mailFrom: process.env.MAIL_FROM ?? 'DrDo.vn <no-reply@drdo.vn>',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  telegramChatId: process.env.TELEGRAM_CHAT_ID ?? '',
} as const;
