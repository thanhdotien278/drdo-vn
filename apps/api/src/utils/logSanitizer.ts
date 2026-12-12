const MONGO_URI_CREDS_RE = /(mongodb(?:\+srv)?:\/\/)([^@\s]+)(@)/gi;
const BEARER_TOKEN_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const TELEGRAM_BOT_RE = /\bbot\d+:[A-Za-z0-9_-]+\b/g;
const TELEGRAM_RAW_TOKEN_RE = /\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const VN_PHONE_RE = /(?<!\d)(?:\+84|0)(?:3|5|7|8|9)\d{8}\b/g;
const JSON_SECRET_FIELD_RE =
  /"(password|passwd|secret|token|jwt|apiKey|api_key|authorization|cookie|refreshToken|resetToken)"\s*:\s*"[^"]*"/gi;
const QUERY_SECRET_FIELD_RE =
  /\b(password|passwd|secret|token|jwt|apiKey|api_key|authorization|cookie|refreshToken|resetToken)=([^&\s]+)/gi;

export function redactSensitiveText(input: string): string {
  return input
    .replace(MONGO_URI_CREDS_RE, '$1[REDACTED]$3')
    .replace(BEARER_TOKEN_RE, '$1[REDACTED]')
    .replace(JWT_RE, '[REDACTED_JWT]')
    .replace(TELEGRAM_BOT_RE, 'bot[REDACTED]')
    .replace(TELEGRAM_RAW_TOKEN_RE, '[REDACTED_TELEGRAM_TOKEN]')
    .replace(JSON_SECRET_FIELD_RE, '"$1":"[REDACTED]"')
    .replace(QUERY_SECRET_FIELD_RE, '$1=[REDACTED]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(VN_PHONE_RE, '[REDACTED_PHONE]');
}

export function formatSafeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${redactSensitiveText(error.message)}`;
  }
  if (typeof error === 'string') {
    return redactSensitiveText(error);
  }
  try {
    return redactSensitiveText(JSON.stringify(error) ?? String(error));
  } catch {
    return redactSensitiveText(String(error));
  }
}
