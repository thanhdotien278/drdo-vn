import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiRequestError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { isValidVnPhone } from '../utils/validation';
import { Button, Input } from '../components/ui';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Mật khẩu nhập lại không khớp');
      return;
    }
    if (!isValidVnPhone(phone)) {
      setError('Số điện thoại không hợp lệ');
      return;
    }
    setSubmitting(true);
    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : 'Không thể tạo tài khoản. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-180px)] w-full max-w-md items-center px-4 py-12">
      <div className="w-full rounded-[20px] border border-border bg-surface p-6 sm:p-8 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted m-0 mb-2">
          Tạo tài khoản
        </p>
        <h1 className="font-display text-3xl font-semibold text-forest-deep m-0 mb-2">
          Đăng ký
        </h1>
        <p className="text-sm text-text-muted m-0 mb-6">
          Tạo tài khoản để lưu địa chỉ giao hàng và theo dõi đơn hàng.
        </p>

        <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate={false}>
          <Input
            id="register-name"
            label="Họ và tên"
            type="text"
            autoComplete="name"
            required
            minLength={2}
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />

          <Input
            id="register-email"
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />

          <Input
            id="register-phone"
            maxLength={20}
            label="Số điện thoại (không bắt buộc)"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />

          <Input
            id="register-password"
            label="Mật khẩu"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />

          <Input
            id="register-confirm"
            label="Nhập lại mật khẩu"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />

          {error ? (
            <p className="text-sm font-medium text-danger m-0" role="alert">
              {error}
            </p>
          ) : null}

          <Button type="submit" size="lg" fullWidth disabled={submitting}>
            {submitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-text-muted m-0">
          Đã có tài khoản?{' '}
          <Link className="font-medium text-forest hover:underline" to="/login">
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
