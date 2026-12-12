import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message: string;
  skipInTest?: boolean;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimitRequestHandler {
  const skipInTest = options.skipInTest ?? true;
  return rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () =>
      skipInTest &&
      process.env.NODE_ENV === 'test' &&
      process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true',
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: options.message,
        },
      });
    },
  });
}

export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau ít phút.',
});

export const orderCreateRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Bạn thao tác đặt hàng quá nhanh. Vui lòng thử lại sau ít phút.',
});

export const orderLookupRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Quá nhiều lượt tra cứu đơn hàng. Vui lòng thử lại sau ít phút.',
});
