import { useEffect, useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../api/client';
import {
  fetchAdminSettings,
  updateAdminSettings,
  type AdminShopSettings,
} from '../../api/settings';
import { StateBlock } from '../../components/StateBlock';
import { Button, Input } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AdminSettingsPage() {
  const settings = useAsync<AdminShopSettings>(async () => (await fetchAdminSettings()).data, []);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [defaultFee, setDefaultFee] = useState('30000');
  const [freeThreshold, setFreeThreshold] = useState('');

  const [telegramEnabled, setTelegramEnabled] = useState(true);
  const [telegramChatId, setTelegramChatId] = useState('');
  const [telegramBotToken, setTelegramBotToken] = useState('');
  const [botTokenConfigured, setBotTokenConfigured] = useState(false);
  const [botTokenMasked, setBotTokenMasked] = useState('');
  const [clearBotToken, setClearBotToken] = useState(false);

  const [orderEmailEnabled, setOrderEmailEnabled] = useState(true);
  const [orderEmailFromName, setOrderEmailFromName] = useState('');
  const [orderEmailFromEmail, setOrderEmailFromEmail] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  function applySettingsToForm(data: AdminShopSettings) {
    setBankCode(data.vietqr.bankCode);
    setAccountNumber(data.vietqr.accountNumber);
    setAccountName(data.vietqr.accountName);
    setDefaultFee(String(data.shipping.defaultFee));
    setFreeThreshold(
      data.shipping.freeShippingThreshold !== null
        ? String(data.shipping.freeShippingThreshold)
        : '',
    );
    setTelegramEnabled(data.telegram.enabled);
    setTelegramChatId(data.telegram.chatId);
    setTelegramBotToken('');
    setBotTokenConfigured(data.telegram.botTokenConfigured);
    setBotTokenMasked(data.telegram.botTokenMasked);
    setClearBotToken(false);
    setOrderEmailEnabled(data.orderEmail.enabled);
    setOrderEmailFromName(data.orderEmail.fromName);
    setOrderEmailFromEmail(data.orderEmail.fromEmail);
  }

  useEffect(() => {
    if (!settings.data) return;
    applySettingsToForm(settings.data);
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
      if (
        feeTrimmed === '' ||
        !Number.isFinite(feeNum) ||
        !Number.isInteger(feeNum) ||
        feeNum < 0 ||
        feeNum > 5_000_000
      ) {
        setFeedback({
          kind: 'error',
          text: 'Phí vận chuyển mặc định phải là số nguyên từ 0 đến 5.000.000 đ.',
        });
        return;
      }
      if (
        thresholdNum !== null &&
        (!Number.isFinite(thresholdNum) ||
          !Number.isInteger(thresholdNum) ||
          thresholdNum < 0 ||
          thresholdNum > 100_000_000)
      ) {
        setFeedback({
          kind: 'error',
          text: 'Ngưỡng miễn phí vận chuyển phải là số nguyên từ 0 đến 100.000.000 đ.',
        });
        return;
      }

      const trimmedFromEmail = orderEmailFromEmail.trim();
      if (trimmedFromEmail !== '' && !EMAIL_PATTERN.test(trimmedFromEmail)) {
        setFeedback({
          kind: 'error',
          text: 'Email người gửi xác nhận đơn hàng không hợp lệ.',
        });
        return;
      }

      const trimmedToken = telegramBotToken.trim();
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
        telegram: {
          enabled: telegramEnabled,
          chatId: telegramChatId.trim(),
          ...(clearBotToken ? { clearBotToken: true } : {}),
          ...(trimmedToken !== '' ? { botToken: trimmedToken } : {}),
        },
        orderEmail: {
          enabled: orderEmailEnabled,
          fromName: orderEmailFromName.trim(),
          fromEmail: trimmedFromEmail,
        },
      });

      applySettingsToForm(data);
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
          Cấu hình VietQR, phí vận chuyển, thông báo Telegram Bot và Email xác nhận đơn hàng.
        </p>
      </div>

      <form
        className="flex flex-col gap-6 rounded-[14px] border border-border bg-surface p-6 shadow-xs max-w-2xl"
        onSubmit={handleSubmit}
        noValidate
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

        <hr className="border-border" />

        <section className="flex flex-col gap-4" aria-labelledby="telegram-settings-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="telegram-settings-heading"
              className="font-display text-lg font-semibold text-forest-deep m-0"
            >
              Thông báo Telegram Bot
            </h2>
            <label className="inline-flex items-center gap-2 text-sm font-medium text-text-primary cursor-pointer">
              <input
                id="setting-telegram-enabled"
                type="checkbox"
                checked={telegramEnabled}
                onChange={(event) => setTelegramEnabled(event.target.checked)}
              />
              Bật gửi thông báo Telegram
            </label>
          </div>
          <p className="text-xs text-text-muted m-0">
            Ưu tiên cấu hình lưu trong cơ sở dữ liệu; nếu để trống sẽ dùng biến môi trường máy chủ.
          </p>
          <Input
            id="setting-telegram-chat-id"
            label="Telegram Chat ID / Bot ID"
            type="text"
            maxLength={120}
            placeholder="vd: -1001234567890"
            value={telegramChatId}
            onChange={(event) => setTelegramChatId(event.target.value)}
          />
          <div className="flex flex-col gap-2">
            <Input
              id="setting-telegram-bot-token"
              label="Telegram Bot Token (giữ trống nếu không muốn thay đổi)"
              type="password"
              maxLength={256}
              autoComplete="new-password"
              placeholder={
                botTokenConfigured && !clearBotToken
                  ? `Đã cấu hình (${botTokenMasked}) — nhập token mới để thay thế`
                  : 'Nhập Bot Token (vd: 123456:ABC-DEF...)'
              }
              value={telegramBotToken}
              onChange={(event) => {
                setTelegramBotToken(event.target.value);
                if (event.target.value.trim() !== '') {
                  setClearBotToken(false);
                }
              }}
            />
            {botTokenConfigured ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                <span data-testid="telegram-token-status">
                  {clearBotToken
                    ? 'Token sẽ bị xóa khi nhấn Lưu cấu hình.'
                    : `Trạng thái token: Đã lưu (${botTokenMasked})`}
                </span>
                <button
                  type="button"
                  className="text-xs font-medium text-danger underline bg-transparent border-0 p-0 cursor-pointer"
                  onClick={() => {
                    setClearBotToken((prev) => !prev);
                    setTelegramBotToken('');
                  }}
                >
                  {clearBotToken ? 'Hoàn tác xóa token' : 'Xóa token đã lưu'}
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <hr className="border-border" />

        <section className="flex flex-col gap-4" aria-labelledby="order-email-settings-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="order-email-settings-heading"
              className="font-display text-lg font-semibold text-forest-deep m-0"
            >
              Email xác nhận đơn hàng
            </h2>
            <label className="inline-flex items-center gap-2 text-sm font-medium text-text-primary cursor-pointer">
              <input
                id="setting-order-email-enabled"
                type="checkbox"
                checked={orderEmailEnabled}
                onChange={(event) => setOrderEmailEnabled(event.target.checked)}
              />
              Bật gửi email xác nhận đơn
            </label>
          </div>
          <p className="text-xs text-text-muted m-0">
            Chỉ gửi khi đơn hàng có email liên hệ. Lỗi gửi email không làm gián đoạn đặt/hủy đơn.
          </p>
          <Input
            id="setting-order-email-from-name"
            label="Tên người gửi (From Name)"
            type="text"
            maxLength={120}
            placeholder="vd: DrDo.vn"
            value={orderEmailFromName}
            onChange={(event) => setOrderEmailFromName(event.target.value)}
          />
          <Input
            id="setting-order-email-from-email"
            label="Email người gửi (From Email — để trống nếu dùng mặc định hệ thống)"
            type="email"
            maxLength={160}
            placeholder="vd: no-reply@drdo.vn"
            value={orderEmailFromEmail}
            onChange={(event) => setOrderEmailFromEmail(event.target.value)}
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
