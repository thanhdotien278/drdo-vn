import type { NextFunction, Request, Response } from 'express';
import { UserModel } from '../models/User.js';
import { toUserDto, type UserDto } from '../modules/auth/auth.dto.js';
import { verifyAccessToken } from '../modules/auth/jwt.js';
import { ApiError } from '../utils/apiError.js';

function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

async function resolveAuthUser(token: string): Promise<UserDto> {
  let payload: { sub: string };
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new ApiError(401, 'INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ');
  }

  const user = await UserModel.findById(payload.sub).exec();
  if (!user) {
    throw new ApiError(401, 'USER_NOT_FOUND', 'Tài khoản không tồn tại');
  }
  if (user.status === 'blocked') {
    throw new ApiError(401, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa');
  }
  if (user.status !== 'active') {
    throw new ApiError(401, 'ACCOUNT_INACTIVE', 'Tài khoản chưa được kích hoạt');
  }

  return toUserDto(user);
}

/**
 * Requires a valid JWT and an active account. The user is reloaded on every
 * request so a blocked/inactive account loses API access immediately, not
 * just at the next login. Role authorization lives in `requireRole`.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      throw ApiError.unauthorized();
    }
    req.authUser = await resolveAuthUser(token);
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Attaches `req.authUser` when a Bearer token is provided; lets anonymous
 * callers through with `req.authUser = undefined`. Invalid or blocked tokens
 * still fail with 401 so stale sessions are never silently treated as guest.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      req.authUser = undefined;
      next();
      return;
    }
    req.authUser = await resolveAuthUser(token);
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Reads the user set by `requireAuth`. Throws 401 instead of letting a
 * handler mounted without the middleware dereference `undefined`.
 */
export function getAuthUser(req: Request): UserDto {
  if (!req.authUser) {
    throw ApiError.unauthorized();
  }
  return req.authUser;
}
