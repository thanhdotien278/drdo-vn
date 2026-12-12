import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '../api/auth';
import { ApiRequestError } from '../api/client';
import { Button, Input } from '../components/ui';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(email.trim());
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : 'Không thể gửi yêu cầu. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-180px)] w-full max-w-md items-center px-4 py-12">
      <div className="w-full rounded-[20px] border border-border bg-surface p-6 sm:p-8 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted m-0 mb-2">
          Khôi phục tài khoản
        </p>
        <h1 className="font-display text-3xl font-semibold text-forest-deep m-0 mb-2">
          Quên mật khẩu
        </h1>
        <p className="text-sm text-text-muted m-0 mb-6">
          Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.
        </p>

        {submitted ? (
          <div role="status" className="rounded-[14px] border border-forest/30 bg-sage-50 p-4">
            <p className="text-sm font-medium text-forest-dark m-0">
              Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư của bạn.
            </p>
            <p className="mt-4 text-center text-sm text-text-muted m-0">
              <Link className="font-medium text-forest hover:underline" to="/login">
                Quay lại đăng nhập
              </Link>
            </p>
          </div>
        ) : (
          <>
            <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate={false}>
              <Input
                id="forgot-email"
                label="Email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />

              {error ? (
                <p className="text-sm font-medium text-danger m-0" role="alert">
                  {error}
                </p>
              ) : null}

              <Button type="submit" size="lg" fullWidth disabled={submitting}>
                {submitting ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
              </Button>
            </form>

            <p className="mt-6 text-center text-sm text-text-muted m-0">
              Đã nhớ mật khẩu?{' '}
              <Link className="font-medium text-forest hover:underline" to="/login">
                Đăng nhập
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
