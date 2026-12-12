import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '../api/auth';
import { ApiRequestError } from '../api/client';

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
    <div className="auth-page">
      <div className="auth-card">
        <p className="eyebrow">Khôi phục tài khoản</p>
        <h1>Quên mật khẩu</h1>
        <p className="auth-card__lead">
          Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.
        </p>

        {submitted ? (
          <div role="status">
            <p className="success-text">
              Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư của bạn.
            </p>
            <p className="auth-card__footer">
              <Link to="/login">Quay lại đăng nhập</Link>
            </p>
          </div>
        ) : (
          <>
            <form className="auth-form" onSubmit={handleSubmit} noValidate={false}>
              <div className="form-field">
                <label htmlFor="forgot-email">Email</label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>

              {error ? (
                <p className="error-text" role="alert">
                  {error}
                </p>
              ) : null}

              <button
                className="button button--primary button--lg button--full"
                type="submit"
                disabled={submitting}
              >
                {submitting ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
              </button>
            </form>

            <p className="auth-card__footer">
              Đã nhớ mật khẩu? <Link to="/login">Đăng nhập</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
