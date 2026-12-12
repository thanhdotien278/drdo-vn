import type { AuthResult, AuthUser } from '../types/auth';
import { ApiRequestError, apiRequest, refreshSessionRequest } from './client';

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}

export function registerAccount(input: RegisterInput): Promise<{ data: AuthResult }> {
  return apiRequest<AuthResult>('POST', '/auth/register', { body: input });
}

export function loginAccount(input: { email: string; password: string }): Promise<{ data: AuthResult }> {
  return apiRequest<AuthResult>('POST', '/auth/login', { body: input });
}

export async function refreshAuthSession(): Promise<{ data: AuthResult }> {
  const session = await refreshSessionRequest<AuthUser>();
  if (!session) {
    throw new ApiRequestError(401, 'Phiên đăng nhập đã hết hạn.');
  }
  return { data: session };
}

export interface UpdateProfileInput {
  fullName?: string;
  phone?: string;
}

export function updateProfile(input: UpdateProfileInput): Promise<{ data: { user: AuthUser } }> {
  return apiRequest<{ user: AuthUser }>('PATCH', '/auth/me', { body: input });
}

export function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ data: { ok: boolean; token?: string } }> {
  return apiRequest<{ ok: boolean; token?: string }>('PATCH', '/auth/password', { body: input });
}

export function requestPasswordReset(email: string): Promise<{ data: { ok: boolean } }> {
  return apiRequest<{ ok: boolean }>('POST', '/auth/forgot-password', { body: { email } });
}

export function resetPassword(input: {
  token: string;
  newPassword: string;
}): Promise<{ data: { ok: boolean } }> {
  return apiRequest<{ ok: boolean }>('POST', '/auth/reset-password', { body: input });
}

export function logoutAccount(): Promise<{ data: { ok: boolean } }> {
  return apiRequest<{ ok: boolean }>('POST', '/auth/logout');
}
