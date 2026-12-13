import { Router, type Request } from 'express';
import { getAuthUser, requireAuth } from '../../middleware/requireAuth.js';
import { authRateLimiter } from '../../middleware/rateLimit.js';
import { ApiError } from '../../utils/apiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  changePassword,
  getUserById,
  loginWithPassword,
  refreshAuthSession,
  registerCustomer,
  requestPasswordReset,
  resetPassword,
  revokeRefreshSession,
  updateProfile,
  type SessionMeta,
} from './auth.service.js';
import { clearRefreshCookie, parseRefreshCookie, setRefreshCookie } from './cookies.js';

export const authRouter = Router();

function sessionMeta(req: Request): SessionMeta {
  return {
    userAgent: req.get('user-agent') ?? '',
    ip: req.ip ?? '',
  };
}

authRouter.post(
  '/auth/register',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const result = await registerCustomer(req.body, sessionMeta(req));
    setRefreshCookie(res, result.refreshToken, result.refreshMaxAgeMs);
    res.status(201).json({ data: { token: result.token, user: result.user } });
  }),
);

authRouter.post(
  '/auth/login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const result = await loginWithPassword(req.body, sessionMeta(req));
    setRefreshCookie(res, result.refreshToken, result.refreshMaxAgeMs);
    res.json({ data: { token: result.token, user: result.user } });
  }),
);

authRouter.post(
  '/auth/refresh',
  asyncHandler(async (req, res) => {
    try {
      const rawToken = parseRefreshCookie(req);
      if (!rawToken) {
        res.sendStatus(204);
        return;
      }
      const result = await refreshAuthSession(rawToken, sessionMeta(req));
      setRefreshCookie(res, result.refreshToken, result.refreshMaxAgeMs);
      res.json({ data: { token: result.token, user: result.user } });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearRefreshCookie(res);
      }
      throw error;
    }
  }),
);

authRouter.post(
  '/auth/forgot-password',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    await requestPasswordReset(req.body);
    res.json({ data: { ok: true } });
  }),
);

authRouter.post(
  '/auth/reset-password',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    await resetPassword(req.body);
    clearRefreshCookie(res);
    res.json({ data: { ok: true } });
  }),
);

authRouter.get(
  '/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.authUser ? await getUserById(req.authUser.id) : null;
    if (!user) {
      throw ApiError.unauthorized();
    }
    res.json({ data: { user } });
  }),
);

authRouter.patch(
  '/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: { user: await updateProfile(getAuthUser(req).id, req.body) } });
  }),
);

authRouter.patch(
  '/auth/password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await changePassword(getAuthUser(req).id, req.body, sessionMeta(req));
    setRefreshCookie(res, result.refreshToken, result.refreshMaxAgeMs);
    res.json({ data: { ok: true, token: result.token } });
  }),
);

authRouter.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    await revokeRefreshSession(parseRefreshCookie(req));
    clearRefreshCookie(res);
    res.json({ data: { ok: true } });
  }),
);
