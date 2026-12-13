export interface VietQrParams {
  bankCode: string;
  accountNumber: string;
  accountName?: string;
  amount: number;
  orderNo: string;
  template?: 'compact' | 'compact2' | 'qr_only' | 'print';
}

/**
 * Build a dynamic Napas VietQR image URL using the public img.vietqr.io spec.
 * Returns null when required shop bank settings are missing.
 */
export function buildVietQrUrl(params: VietQrParams): string | null {
  const bankCode = params.bankCode.replace(/[\s-]/g, '');
  const accountNumber = params.accountNumber.replace(/[\s-]/g, '');
  if (!bankCode || !accountNumber) {
    return null;
  }

  const template = params.template ?? 'compact2';
  const amount = Math.max(0, Math.round(params.amount));
  const query = new URLSearchParams();
  if (Number.isFinite(amount) && amount > 0) {
    query.set('amount', String(amount));
  }
  const orderNo = params.orderNo.trim();
  if (orderNo) {
    query.set('addInfo', orderNo);
  }
  const accountName = params.accountName?.trim();
  if (accountName) {
    query.set('accountName', accountName);
  }

  const encodedBank = encodeURIComponent(bankCode);
  const encodedAccount = encodeURIComponent(accountNumber);
  const qs = query.toString();
  return `https://img.vietqr.io/image/${encodedBank}-${encodedAccount}-${template}.png${qs ? `?${qs}` : ''}`;
}
