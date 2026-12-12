import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { resetPassword } from '../api/auth';
import { ApiRequestError } from '../api/client';
import { Button, Input } from '../components/ui';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError('Liên kết đặt lại mật khẩu không hợp lệ hoặc bị thiếu.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword({ token, newPassword });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : 'Không thể đặt lại mật khẩu. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-180px)] w-full max-w-md items-center px-4 py-12">
      <div className="w-full rounded-[20px] border border-border bg-surface p-6 sm:p-8 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted m-0 mb-2">
          Bảo mật tài khoản
        </p>
        <h1 className="font-display text-3xl font-semibold text-forest-deep m-0 mb-6">
          Đặt lại mật khẩu
        </h1>

        {done ? (
          <div role="status" className="rounded-[14px] border border-forest/30 bg-sage-50 p-4">
            <p className="text-sm font-medium text-forest-dark m-0">
              Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.
            </p>
            <p className="mt-4 text-center text-sm text-text-muted m-0">
              <Link className="font-medium text-forest hover:underline" to="/login">
                Đăng nhập ngay
              </Link>
            </p>
          </div>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate={false}>
            <Input
              id="reset-password"
              label="Mật khẩu mới"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />

            <Input
              id="reset-password-confirm"
              label="Xác nhận mật khẩu mới"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />

            {error ? (
              <p className="text-sm font-medium text-danger m-0" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" size="lg" fullWidth disabled={submitting}>
              {submitting ? 'Đang cập nhật…' : 'Xác nhận mật khẩu mới'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
