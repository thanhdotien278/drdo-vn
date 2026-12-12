import { useEffect, useState } from 'react';
import { fetchPublicSettings, type ShopSettings } from '../api/settings';
import { useToast } from './ui';
import { useAsync } from '../hooks/useAsync';
import { copyText } from '../utils/clipboard';
import { formatVnd } from '../utils/format';
import { buildVietQrUrl } from '../utils/vietqr';

interface VietQrPaymentBoxProps {
  orderNo: string;
  amount: number;
}

export function VietQrPaymentBox({ orderNo, amount }: VietQrPaymentBoxProps) {
  const { showToast } = useToast();
  const [imgFailed, setImgFailed] = useState(false);
  const settings = useAsync<ShopSettings>(async () => (await fetchPublicSettings()).data, []);

  const qrUrl =
    settings.status === 'success' && settings.data
      ? buildVietQrUrl({
          bankCode: settings.data.vietqr.bankCode,
          accountNumber: settings.data.vietqr.accountNumber,
          accountName: settings.data.vietqr.accountName,
          amount,
          orderNo,
        })
      : null;

  useEffect(() => {
    setImgFailed(false);
  }, [qrUrl]);

  if (amount <= 0) {
    return null;
  }

  if (settings.status === 'loading') {
    return (
      <section className="checkout-panel vietqr-box" aria-labelledby="vietqr-heading">
        <h2 id="vietqr-heading">Thanh toán chuyển khoản VietQR</h2>
        <p className="muted">Đang tải thông tin tài khoản ngân hàng…</p>
      </section>
    );
  }

  if (settings.status === 'error' || !settings.data) {
    return (
      <section className="checkout-panel vietqr-box" aria-labelledby="vietqr-heading">
        <h2 id="vietqr-heading">Thanh toán chuyển khoản VietQR</h2>
        <p className="error-text" role="alert">
          Không tải được thông tin chuyển khoản. Vui lòng thử lại.
        </p>
        <button type="button" className="button button--outline" onClick={settings.reload}>
          Thử lại
        </button>
      </section>
    );
  }

  const { bankCode, accountNumber, accountName } = settings.data.vietqr;

  if (!qrUrl) {
    return (
      <section className="checkout-panel vietqr-box" aria-labelledby="vietqr-heading">
        <h2 id="vietqr-heading">Thanh toán chuyển khoản VietQR</h2>
        <p className="muted">
          Cửa hàng chưa cấu hình tài khoản ngân hàng nhận chuyển khoản. Vui lòng liên hệ cửa hàng để
          được hỗ trợ.
        </p>
      </section>
    );
  }

  const roundedAmount = Math.max(0, Math.round(amount));

  async function handleCopy(value: string, label: string) {
    const ok = await copyText(value);
    if (ok) {
      showToast(`Đã sao chép ${label}`, 'success');
    } else {
      showToast('Không thể sao chép. Vui lòng sao chép thủ công.', 'error');
    }
  }

  return (
    <section className="checkout-panel vietqr-box" aria-labelledby="vietqr-heading">
      <h2 id="vietqr-heading">Thanh toán chuyển khoản VietQR (Napas)</h2>
      <p className="muted">
        Quét mã QR bằng ứng dụng ngân hàng hoặc sao chép nhanh thông tin bên dưới.
      </p>

      {!imgFailed ? (
        <div className="vietqr-box__qr">
          <img
            src={qrUrl}
            alt={`Mã VietQR thanh toán đơn hàng ${orderNo}`}
            onError={() => setImgFailed(true)}
          />
        </div>
      ) : (
        <p className="muted">
          Không tải được ảnh mã QR. Bạn vẫn có thể chuyển khoản bằng thông tin bên dưới.
        </p>
      )}

      <div className="vietqr-box__details">
        <div className="vietqr-box__row">
          <div>
            <span className="vietqr-box__label">Ngân hàng</span>
            <p className="vietqr-box__value">
              <strong>{bankCode}</strong>
              {accountName ? ` · ${accountName}` : ''}
            </p>
          </div>
        </div>

        <div className="vietqr-box__row">
          <div>
            <span className="vietqr-box__label">Số tài khoản</span>
            <p className="vietqr-box__value">
              <strong>{accountNumber}</strong>
            </p>
          </div>
          <button
            type="button"
            className="button button--outline button--sm"
            onClick={() => handleCopy(accountNumber, 'số tài khoản')}
          >
            Sao chép
          </button>
        </div>

        <div className="vietqr-box__row">
          <div>
            <span className="vietqr-box__label">Số tiền</span>
            <p className="vietqr-box__value">
              <strong>{formatVnd(roundedAmount)}</strong>
            </p>
          </div>
          <button
            type="button"
            className="button button--outline button--sm"
            onClick={() => handleCopy(String(roundedAmount), 'số tiền')}
          >
            Sao chép
          </button>
        </div>

        <div className="vietqr-box__row">
          <div>
            <span className="vietqr-box__label">Nội dung chuyển khoản</span>
            <p className="vietqr-box__value">
              <strong>{orderNo}</strong>
            </p>
          </div>
          <button
            type="button"
            className="button button--outline button--sm"
            onClick={() => handleCopy(orderNo, 'nội dung chuyển khoản')}
          >
            Sao chép
          </button>
        </div>
      </div>
    </section>
  );
}
