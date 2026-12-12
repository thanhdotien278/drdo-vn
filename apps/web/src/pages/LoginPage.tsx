import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiRequestError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useCart } from '../cart/CartContext';
import { Button, Input } from '../components/ui';

export function LoginPage() {
  const { login } = useAuth();
  const { mergeGuestCart } = useCart();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const loggedIn = await login({ email: email.trim(), password });
      if (loggedIn.roles.includes('customer')) {
        await mergeGuestCart();
      }
      const from = searchParams.get('from');
      const home = loggedIn.roles.includes('employee') ? '/employee/orders' : '/';
      navigate(from && from.startsWith('/') ? from : home, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : 'Không thể đăng nhập. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-180px)] w-full max-w-md items-center px-4 py-12">
      <div className="w-full rounded-[20px] border border-border bg-surface p-6 sm:p-8 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted m-0 mb-2">
          Chào mừng trở lại
        </p>
        <h1 className="font-display text-3xl font-semibold text-forest-deep m-0 mb-2">
          Đăng nhập
        </h1>
        <p className="text-sm text-text-muted m-0 mb-6">
          Đăng nhập để theo dõi đơn hàng và thanh toán nhanh hơn.
        </p>

        <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate={false}>
          <Input
            id="login-email"
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />

          <Input
            id="login-password"
            label="Mật khẩu"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />

          {error ? (
            <p className="text-sm font-medium text-danger m-0" role="alert">
              {error}
            </p>
          ) : null}

          <Button type="submit" size="lg" fullWidth disabled={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-text-muted m-0">
          <Link className="font-medium text-forest hover:underline" to="/forgot-password">
            Quên mật khẩu?
          </Link>{' '}
          · Chưa có tài khoản?{' '}
          <Link className="font-medium text-forest hover:underline" to="/register">
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}
