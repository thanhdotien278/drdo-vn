import { useEffect, useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../api/client';
import { fetchAdminSettings, updateAdminSettings, type ShopSettings } from '../../api/settings';
import { StateBlock } from '../../components/StateBlock';
import { useAsync } from '../../hooks/useAsync';

export function AdminSettingsPage() {
  const settings = useAsync<ShopSettings>(async () => (await fetchAdminSettings()).data, []);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [defaultFee, setDefaultFee] = useState('30000');
  const [freeThreshold, setFreeThreshold] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!settings.data) return;
    setBankCode(settings.data.vietqr.bankCode);
    setAccountNumber(settings.data.vietqr.accountNumber);
    setAccountName(settings.data.vietqr.accountName);
    setDefaultFee(String(settings.data.shipping.defaultFee));
    setFreeThreshold(
      settings.data.shipping.freeShippingThreshold !== null
        ? String(settings.data.shipping.freeShippingThreshold)
        : '',
    );
  }, [settings.data]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const feeNum = Number(defaultFee);
      const thresholdTrimmed = freeThreshold.trim();
      const thresholdNum = thresholdTrimmed === '' ? null : Number(thresholdTrimmed);
      if (!Number.isFinite(feeNum) || feeNum < 0) {
        setFeedback({ kind: 'error', text: 'Phí vận chuyển mặc định phải là số không âm.' });
        return;
      }
      if (thresholdNum !== null && (!Number.isFinite(thresholdNum) || thresholdNum < 0)) {
        setFeedback({ kind: 'error', text: 'Ngưỡng miễn phí vận chuyển phải là số không âm.' });
        return;
      }

      const { data } = await updateAdminSettings({
        vietqr: {
          bankCode: bankCode.trim(),
          accountNumber: accountNumber.trim(),
          accountName: accountName.trim(),
        },
        shipping: {
          defaultFee: Math.round(feeNum),
          freeShippingThreshold: thresholdNum === null ? null : Math.round(thresholdNum),
        },
      });

      setBankCode(data.vietqr.bankCode);
      setAccountNumber(data.vietqr.accountNumber);
      setAccountName(data.vietqr.accountName);
      setDefaultFee(String(data.shipping.defaultFee));
      setFreeThreshold(
        data.shipping.freeShippingThreshold !== null
          ? String(data.shipping.freeShippingThreshold)
          : '',
      );
      setFeedback({ kind: 'success', text: 'Đã lưu cấu hình cửa hàng.' });
    } catch (error) {
      setFeedback({
        kind: 'error',
        text: error instanceof ApiRequestError ? error.message : 'Lưu cấu hình thất bại.',
      });
    } finally {
      setSaving(false);
    }
  }

  if (settings.status === 'loading') {
    return (
      <div className="page">
        <StateBlock title="Đang tải cài đặt…" />
      </div>
    );
  }

  if (settings.status === 'error' || !settings.data) {
    return (
      <div className="page">
        <StateBlock
          title="Không tải được cài đặt cửa hàng"
          description={settings.error?.message}
          actionLabel="Thử lại"
          onAction={settings.reload}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <h1>Cài đặt cửa hàng</h1>
      <p className="muted">
        Cấu hình tài khoản nhận chuyển khoản VietQR động và chính sách phí vận chuyển mặc định.
      </p>

      <form className="checkout-panel admin-form" onSubmit={handleSubmit}>
        <section>
          <h2>Thông tin VietQR (Chuyển khoản ngân hàng)</h2>
          <div className="form-field">
            <label htmlFor="setting-bank-code">Mã ngân hàng / BIN (vd: VCB, TCB, 970436)</label>
            <input
              id="setting-bank-code"
              type="text"
              maxLength={32}
              value={bankCode}
              onChange={(event) => setBankCode(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="setting-account-number">Số tài khoản</label>
            <input
              id="setting-account-number"
              type="text"
              maxLength={40}
              value={accountNumber}
              onChange={(event) => setAccountNumber(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="setting-account-name">Tên chủ tài khoản</label>
            <input
              id="setting-account-name"
              type="text"
              maxLength={120}
              value={accountName}
              onChange={(event) => setAccountName(event.target.value)}
            />
          </div>
        </section>

        <section>
          <h2>Vận chuyển</h2>
          <div className="form-field">
            <label htmlFor="setting-default-fee">Phí vận chuyển mặc định (VND)</label>
            <input
              id="setting-default-fee"
              type="number"
              min={0}
              step={1000}
              required
              value={defaultFee}
              onChange={(event) => setDefaultFee(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="setting-free-threshold">
              Ngưỡng miễn phí vận chuyển chung (VND — để trống nếu không áp dụng)
            </label>
            <input
              id="setting-free-threshold"
              type="number"
              min={0}
              step={1000}
              value={freeThreshold}
              onChange={(event) => setFreeThreshold(event.target.value)}
            />
          </div>
        </section>

        {feedback ? (
          <p
            className={feedback.kind === 'error' ? 'error-text' : 'success-text'}
            role={feedback.kind === 'error' ? 'alert' : 'status'}
          >
            {feedback.text}
          </p>
        ) : null}

        <button className="button button--primary" type="submit" disabled={saving}>
          {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
        </button>
      </form>
    </div>
  );
}
