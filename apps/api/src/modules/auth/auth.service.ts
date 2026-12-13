import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { PasswordResetTokenModel } from '../../models/PasswordResetToken.js';
import { RefreshSessionModel } from '../../models/RefreshSession.js';
import { UserModel, type UserDocument } from '../../models/User.js';
import { ApiError } from '../../utils/apiError.js';
import { assertEmailConfigured, sendEmail } from '../../utils/mailer.js';
import { parseInput } from '../../utils/validate.js';
import { toUserDto, type UserDto } from './auth.dto.js';
import { signAccessToken } from './jwt.js';
import { hashPassword, verifyPassword } from './password.js';

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email không hợp lệ').max(254),
  password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự').max(128),
  fullName: z.string().trim().min(2, 'Vui lòng nhập họ tên').max(120),
  phone: z.string().trim().max(20).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email không hợp lệ'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

/**
 * Vietnamese-friendly phone: optional country code, then a non-zero digit
 * followed by 8–9 more digits after stripping common separators — rejects
 * obvious duds like 0000000000. Empty string clears the field.
 */
const VN_PHONE_PATTERN = /^(?:\+?84|0)[1-9]\d{8,9}$/;
const vnPhone = z
  .string()
  .trim()
  .max(20)
  .refine((value) => value === '' || VN_PHONE_PATTERN.test(value.replace(/[\s.\-()]/g, '')), {
    message: 'Số điện thoại không hợp lệ',
  });

/**
 * Self-service profile update (PATCH /auth/me). Strictly allow-listed:
 * `email`, `roles`, `status`, `passwordHash` and any other client-supplied
 * fields are stripped by the schema and can never reach the document.
 */
const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Vui lòng nhập họ tên').max(120).optional(),
    phone: vnPhone.optional(),
  })
  .refine((data) => data.fullName !== undefined || data.phone !== undefined, {
    message: 'Vui lòng cung cấp ít nhất một thông tin cần cập nhật',
  });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
  newPassword: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự').max(128),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email không hợp lệ').max(254),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Liên kết đặt lại mật khẩu không hợp lệ').max(256),
  newPassword: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự').max(128),
});

export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

export interface AuthResult {
  token: string;
  user: UserDto;
}

export interface AuthSessionResult extends AuthResult {
  refreshToken: string;
  refreshMaxAgeMs: number;
}

function hashOpaqueToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

function refreshMaxAgeMs(): number {
  return Math.max(1, env.refreshTokenTtlDays) * 24 * 60 * 60 * 1000;
}

async function createRefreshSession(
  userId: string,
  meta?: SessionMeta,
  familyId: string = randomUUID(),
): Promise<{ rawToken: string; tokenHash: string; maxAgeMs: number }> {
  const rawToken = randomBytes(48).toString('base64url');
  const tokenHash = hashOpaqueToken(rawToken);
  const maxAgeMs = refreshMaxAgeMs();
  await RefreshSessionModel.create({
    userId,
    familyId,
    tokenHash,
    expiresAt: new Date(Date.now() + maxAgeMs),
    userAgent: meta?.userAgent ?? '',
    ip: meta?.ip ?? '',
  });
  return { rawToken, tokenHash, maxAgeMs };
}

export async function revokeRefreshSession(rawRefreshToken: string | null): Promise<void> {
  if (!rawRefreshToken) return;
  const tokenHash = hashOpaqueToken(rawRefreshToken);
  await RefreshSessionModel.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  ).exec();
}

export async function revokeAllUserSessions(userId: string, session?: ClientSession): Promise<void> {
  await RefreshSessionModel.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { session },
  ).exec();
}

/**
 * Public registration always creates a `customer` account.
 * The payload carries no role field and any client-supplied `roles`/`status`
 * is stripped by the schema; only an admin route may create staff.
 */
export async function registerCustomer(
  input: unknown,
  meta?: SessionMeta,
): Promise<AuthSessionResult> {
  const data = parseInput(registerSchema, input);

  const existing = await UserModel.findOne({ email: data.email }).select('_id').exec();
  if (existing) {
    throw ApiError.conflict('Email đã được đăng ký');
  }

  let user: UserDocument;
  try {
    user = await UserModel.create({
      email: data.email,
      passwordHash: await hashPassword(data.password),
      fullName: data.fullName,
      phone: data.phone ?? '',
      roles: ['customer'],
      status: 'active',
      lastLoginAt: new Date(),
    });
  } catch (error) {
    if ((error as { code?: number } | null)?.code === 11000) {
      throw ApiError.conflict('Email đã được đăng ký');
    }
    throw error;
  }

  const userId = String(user._id);
  const refresh = await createRefreshSession(userId, meta);
  return {
    token: signAccessToken(userId),
    user: toUserDto(user),
    refreshToken: refresh.rawToken,
    refreshMaxAgeMs: refresh.maxAgeMs,
  };
}

export async function loginWithPassword(
  input: unknown,
  meta?: SessionMeta,
): Promise<AuthSessionResult> {
  const data = parseInput(loginSchema, input);

  const user = await UserModel.findOne({ email: data.email }).select('+passwordHash').exec();
  if (!user || !user.passwordHash || !(await verifyPassword(data.password, user.passwordHash))) {
    throw ApiError.unauthorized('Email hoặc mật khẩu không đúng');
  }

  if (user.status === 'blocked') {
    throw new ApiError(403, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa');
  }
  if (user.status !== 'active') {
    throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Tài khoản chưa được kích hoạt');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const userId = String(user._id);
  const refresh = await createRefreshSession(userId, meta);
  return {
    token: signAccessToken(userId),
    user: toUserDto(user),
    refreshToken: refresh.rawToken,
    refreshMaxAgeMs: refresh.maxAgeMs,
  };
}

/**
 * Rotates a refresh token. Reuse of an already-revoked token revokes the
 * entire session family to contain theft.
 */
export async function refreshAuthSession(
  rawRefreshToken: string | null,
  meta?: SessionMeta,
): Promise<AuthSessionResult> {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Phiên đăng nhập không hợp lệ');
  }

  const tokenHash = hashOpaqueToken(rawRefreshToken);
  const now = new Date();
  const claimed = await RefreshSessionModel.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { new: true },
  ).exec();

  if (!claimed) {
    const existing = await RefreshSessionModel.findOne({ tokenHash }).exec();
    if (!existing) {
      throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Phiên đăng nhập không hợp lệ');
    }
    if (existing.revokedAt !== null) {
      await RefreshSessionModel.updateMany(
        { familyId: existing.familyId, revokedAt: null },
        { $set: { revokedAt: now } },
      ).exec();
      throw new ApiError(401, 'REFRESH_TOKEN_REUSED', 'Phiên đăng nhập đã hết hiệu lực');
    }
    throw new ApiError(401, 'REFRESH_TOKEN_EXPIRED', 'Phiên đăng nhập đã hết hạn');
  }

  const user = await UserModel.findById(claimed.userId).exec();
  const userId = String(claimed.userId);
  if (!user) {
    await revokeAllUserSessions(userId);
    throw new ApiError(401, 'USER_NOT_FOUND', 'Tài khoản không tồn tại');
  }
  if (user.status === 'blocked') {
    await revokeAllUserSessions(userId);
    throw new ApiError(401, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa');
  }
  if (user.status !== 'active') {
    await revokeAllUserSessions(userId);
    throw new ApiError(401, 'ACCOUNT_INACTIVE', 'Tài khoản chưa được kích hoạt');
  }

  const nextRefresh = await createRefreshSession(userId, meta, claimed.familyId);
  await RefreshSessionModel.updateOne(
    { _id: claimed._id },
    { $set: { replacedByHash: nextRefresh.tokenHash } },
  ).exec();

  return {
    token: signAccessToken(userId),
    user: toUserDto(user),
    refreshToken: nextRefresh.rawToken,
    refreshMaxAgeMs: nextRefresh.maxAgeMs,
  };
}

export async function getUserById(userId: string): Promise<UserDto | null> {
  const user: UserDocument | null = await UserModel.findById(userId).exec();
  return user ? toUserDto(user) : null;
}

/**
 * Updates only the authenticated caller's own profile — the target user
 * always comes from the verified token, never from the request body.
 */
export async function updateProfile(userId: string, input: unknown): Promise<UserDto> {
  const data = parseInput(updateProfileSchema, input);
  const user = await UserModel.findById(userId).exec();
  if (!user) {
    throw ApiError.unauthorized();
  }
  if (data.fullName !== undefined) {
    user.fullName = data.fullName;
  }
  if (data.phone !== undefined) {
    user.phone = data.phone;
  }
  await user.save();
  return toUserDto(user);
}

/**
 * Password change requires the current password; revokes all active refresh
 * sessions so stolen sessions cannot outlive a password rotation.
 */
export async function changePassword(
  userId: string,
  input: unknown,
  meta?: SessionMeta,
): Promise<{ token: string; refreshToken: string; refreshMaxAgeMs: number }> {
  const data = parseInput(changePasswordSchema, input);
  const user = await UserModel.findById(userId).select('+passwordHash').exec();
  if (!user || !user.passwordHash) {
    throw ApiError.unauthorized();
  }
  if (!(await verifyPassword(data.currentPassword, user.passwordHash))) {
    throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', 'Mật khẩu hiện tại không đúng');
  }
  user.passwordHash = await hashPassword(data.newPassword);
  await user.save();
  await revokeAllUserSessions(userId);
  const nextRefresh = await createRefreshSession(userId, meta);
  return {
    token: signAccessToken(userId),
    refreshToken: nextRefresh.rawToken,
    refreshMaxAgeMs: nextRefresh.maxAgeMs,
  };
}

export async function requestPasswordReset(input: unknown): Promise<void> {
  const data = parseInput(forgotPasswordSchema, input);
  assertEmailConfigured();

  const user = await UserModel.findOne({ email: data.email, status: 'active' }).exec();
  if (!user) {
    return;
  }

  const now = new Date();
  await PasswordResetTokenModel.updateMany(
    { userId: user._id, usedAt: null },
    { $set: { usedAt: now } },
  ).exec();

  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashOpaqueToken(rawToken);
  const ttlMs = Math.max(5, env.passwordResetTtlMinutes) * 60 * 1000;
  const createdToken = await PasswordResetTokenModel.create({
    userId: user._id,
    tokenHash,
    expiresAt: new Date(now.getTime() + ttlMs),
  });

  const resetUrl = `${env.appUrl.replace(/\/$/, '')}/reset-password?token=${rawToken}`;
  try {
    await sendEmail({
      to: user.email,
      subject: 'DrDo.vn — Đặt lại mật khẩu của bạn',
      text: [
        `Xin chào ${user.fullName},`,
        '',
        `Nhấn vào liên kết sau để đặt lại mật khẩu (hiệu lực trong ${env.passwordResetTtlMinutes} phút):`,
        resetUrl,
        '',
        'Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.',
      ].join('\n'),
    });
  } catch (error) {
    await PasswordResetTokenModel.deleteOne({ _id: createdToken._id }).catch(() => {});
    throw error;
  }
}

export async function resetPassword(input: unknown): Promise<void> {
  const data = parseInput(resetPasswordSchema, input);
  const tokenHash = hashOpaqueToken(data.token);
  const now = new Date();

  const record = await PasswordResetTokenModel.findOneAndUpdate(
    { tokenHash, usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { new: true },
  ).exec();

  if (!record) {
    throw new ApiError(
      400,
      'INVALID_RESET_TOKEN',
      'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
    );
  }

  const user = await UserModel.findById(record.userId).select('+passwordHash').exec();
  if (!user || user.status !== 'active') {
    throw new ApiError(
      400,
      'INVALID_RESET_TOKEN',
      'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
    );
  }

  user.passwordHash = await hashPassword(data.newPassword);
  await user.save();
  await Promise.all([
    revokeAllUserSessions(String(user._id)),
    PasswordResetTokenModel.updateMany(
      { userId: user._id, usedAt: null },
      { $set: { usedAt: now } },
    ).exec(),
  ]);
}
