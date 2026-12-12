import { useEffect, useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../api/client';
import { fetchAdminSettings, updateAdminSettings, type ShopSettings } from '../../api/settings';
import { StateBlock } from '../../components/StateBlock';
import { Button, Input } from '../../components/ui';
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
      const feeTrimmed = defaultFee.trim();
      const feeNum = Number(feeTrimmed);
      const thresholdTrimmed = freeThreshold.trim();
      const thresholdNum = thresholdTrimmed === '' ? null : Number(thresholdTrimmed);
      if (feeTrimmed === '' || !Number.isFinite(feeNum) || !Number.isInteger(feeNum) || feeNum < 0 || feeNum > 5_000_000) {
        setFeedback({
          kind: 'error',
          text: 'Phí vận chuyển mặc định phải là số nguyên từ 0 đến 5.000.000 đ.',
        });
        return;
      }
      if (
        thresholdNum !== null &&
        (!Number.isFinite(thresholdNum) || !Number.isInteger(thresholdNum) || thresholdNum < 0 || thresholdNum > 100_000_000)
      ) {
        setFeedback({
          kind: 'error',
          text: 'Ngưỡng miễn phí vận chuyển phải là số nguyên từ 0 đến 100.000.000 đ.',
        });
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
      <div className="py-4">
        <StateBlock title="Đang tải cài đặt…" />
      </div>
    );
  }

  if (settings.status === 'error' || !settings.data) {
    return (
      <div className="py-4">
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
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-forest-deep m-0 mb-1">
          Cài đặt cửa hàng
        </h1>
        <p className="text-sm text-text-muted m-0">
          Cấu hình tài khoản nhận chuyển khoản VietQR động và chính sách phí vận chuyển mặc định.
        </p>
      </div>

      <form
        className="flex flex-col gap-6 rounded-[14px] border border-border bg-surface p-6 shadow-xs max-w-2xl"
        onSubmit={handleSubmit}
      >
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-semibold text-forest-deep m-0">
            Thông tin VietQR (Chuyển khoản ngân hàng)
          </h2>
          <Input
            id="setting-bank-code"
            label="Mã ngân hàng / BIN (vd: VCB, TCB, 970436)"
            type="text"
            maxLength={32}
            value={bankCode}
            onChange={(event) => setBankCode(event.target.value)}
          />
          <Input
            id="setting-account-number"
            label="Số tài khoản"
            type="text"
            maxLength={40}
            value={accountNumber}
            onChange={(event) => setAccountNumber(event.target.value)}
          />
          <Input
            id="setting-account-name"
            label="Tên chủ tài khoản"
            type="text"
            maxLength={120}
            value={accountName}
            onChange={(event) => setAccountName(event.target.value)}
          />
        </section>

        <hr className="border-border" />

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-semibold text-forest-deep m-0">
            Vận chuyển
          </h2>
          <Input
            id="setting-default-fee"
            label="Phí vận chuyển mặc định (VND)"
            type="number"
            min={0}
            step={1000}
            required
            value={defaultFee}
            onChange={(event) => setDefaultFee(event.target.value)}
          />
          <Input
            id="setting-free-threshold"
            label="Ngưỡng miễn phí vận chuyển chung (VND — để trống nếu không áp dụng)"
            type="number"
            min={0}
            step={1000}
            value={freeThreshold}
            onChange={(event) => setFreeThreshold(event.target.value)}
          />
        </section>

        {feedback ? (
          <p
            className={
              feedback.kind === 'error'
                ? 'text-sm font-medium text-danger m-0'
                : 'rounded-[8px] border border-forest/30 bg-sage-50 px-3.5 py-2.5 text-sm font-medium text-forest-dark m-0'
            }
            role={feedback.kind === 'error' ? 'alert' : 'status'}
          >
            {feedback.text}
          </p>
        ) : null}

        <div className="flex justify-start">
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
          </Button>
        </div>
      </form>
    </div>
  );
}
