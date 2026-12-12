import { sendEmail } from '../../utils/mailer.js';
import type { OrderDetailDto } from '../orders/order.dto.js';
import { getNotificationRuntimeConfig } from '../settings/settings.service.js';
import { redactTelegramSecrets, sendTelegramMessage } from './telegram.service.js';

const PAYMENT_METHOD_LABELS: Record<OrderDetailDto['paymentMethod'], string> = {
  cod: 'Thanh toán khi nhận hàng (COD)',
  bank_transfer: 'Chuyển khoản ngân hàng (VietQR)',
};

function formatVnd(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} đ`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildNewOrderTelegramText(order: OrderDetailDto): string {
  return [
    `[Đơn hàng mới] ${order.orderNo}`,
    `Tổng tiền: ${formatVnd(order.totals.grandTotal)}`,
    `Thanh toán: ${PAYMENT_METHOD_LABELS[order.paymentMethod]}`,
    `SĐT nhận hàng: ${order.shipping.phone}`,
  ].join('\n');
}

function buildCancelOrderTelegramText(order: OrderDetailDto, reason?: string): string {
  const lines = [
    `[Khách tự hủy đơn] ${order.orderNo}`,
    `SĐT nhận hàng: ${order.shipping.phone}`,
  ];
  const cleanReason = reason?.trim();
  if (cleanReason) {
    lines.push(`Lý do: ${cleanReason}`);
  }
  return lines.join('\n');
}

async function dispatchNewOrderNotifications(order: OrderDetailDto): Promise<void> {
  const config = await getNotificationRuntimeConfig();

  // 1. Telegram internal alert (best-effort)
  try {
    await sendTelegramMessage(buildNewOrderTelegramText(order), config.telegram);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[notifications] Telegram new-order alert failed for ${order.orderNo}: ${redactTelegramSecrets(msg)}`);
  }

  // 2. Customer confirmation email (best-effort, only when contactEmail exists)
  const contactEmail = order.shipping.contactEmail?.trim();
  if (!contactEmail || !config.orderEmail.enabled) {
    return;
  }

  try {

    const itemLinesText = order.items
      .map(
        (item) =>
          `- ${item.name} (${item.variantLabel}) x${item.qty}: ${formatVnd(item.lineTotal)}`,
      )
      .join('\n');

    const itemRowsHtml = order.items
      .map(
        (item) =>
          `<li>${escapeHtml(item.name)} (${escapeHtml(item.variantLabel)}) x${item.qty}: <strong>${escapeHtml(formatVnd(item.lineTotal))}</strong></li>`,
      )
      .join('');

    let vietqrText = '';
    let vietqrHtml = '';

    if (order.paymentMethod === 'bank_transfer') {
      const { bankCode, accountNumber, accountName } = config.vietqr;
      if (bankCode && accountNumber) {
        vietqrText = [
          '',
          'Thông tin chuyển khoản VietQR:',
          `- Ngân hàng: ${bankCode}`,
          `- Số tài khoản: ${accountNumber}`,
          ...(accountName ? [`- Chủ tài khoản: ${accountName}`] : []),
          `- Số tiền: ${formatVnd(order.totals.grandTotal)}`,
          `- Nội dung chuyển khoản: ${order.orderNo}`,
        ].join('\n');

        vietqrHtml = [
          '<h3>Thông tin chuyển khoản VietQR</h3>',
          '<ul>',
          `<li>Ngân hàng: <strong>${escapeHtml(bankCode)}</strong></li>`,
          `<li>Số tài khoản: <strong>${escapeHtml(accountNumber)}</strong></li>`,
          ...(accountName ? [`<li>Chủ tài khoản: <strong>${escapeHtml(accountName)}</strong></li>`] : []),
          `<li>Số tiền: <strong>${escapeHtml(formatVnd(order.totals.grandTotal))}</strong></li>`,
          `<li>Nội dung chuyển khoản: <strong>${escapeHtml(order.orderNo)}</strong></li>`,
          '</ul>',
        ].join('');
      } else {
        vietqrText = `\nVui lòng thanh toán chuyển khoản với nội dung: ${order.orderNo}`;
        vietqrHtml = `<p>Vui lòng thanh toán chuyển khoản với nội dung: <strong>${escapeHtml(order.orderNo)}</strong></p>`;
      }
    }

    const subject = `[DrDo.vn] Xác nhận đơn hàng ${order.orderNo}`;
    const text = [
      `Cảm ơn bạn đã đặt hàng tại DrDo.vn!`,
      `Mã đơn hàng: ${order.orderNo}`,
      `Phương thức thanh toán: ${PAYMENT_METHOD_LABELS[order.paymentMethod]}`,
      '',
      'Danh sách sản phẩm:',
      itemLinesText,
      '',
      `Tổng thanh toán: ${formatVnd(order.totals.grandTotal)}`,
      vietqrText,
    ]
      .filter((part, idx, arr) => !(part === '' && arr[idx - 1] === ''))
      .join('\n');

    const html = [
      `<p>Cảm ơn bạn đã đặt hàng tại <strong>DrDo.vn</strong>!</p>`,
      `<p>Mã đơn hàng: <strong>${escapeHtml(order.orderNo)}</strong><br/>`,
      `Phương thức thanh toán: ${escapeHtml(PAYMENT_METHOD_LABELS[order.paymentMethod])}</p>`,
      `<h3>Danh sách sản phẩm</h3>`,
      `<ul>${itemRowsHtml}</ul>`,
      `<p>Tổng thanh toán: <strong>${escapeHtml(formatVnd(order.totals.grandTotal))}</strong></p>`,
      vietqrHtml,
    ].join('');

    await sendEmail({
      from: config.orderEmail.from,
      to: contactEmail,
      subject,
      text,
      html,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[notifications] Order confirmation email failed for ${order.orderNo}: ${redactTelegramSecrets(msg)}`);
  }
}

async function dispatchOrderCancelledNotifications(
  order: OrderDetailDto,
  reason?: string,
): Promise<void> {
  try {
    await sendTelegramMessage(buildCancelOrderTelegramText(order, reason));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[notifications] Telegram cancel alert failed for ${order.orderNo}: ${redactTelegramSecrets(msg)}`);
  }
}

export function notifyNewOrder(order: OrderDetailDto): void {
  void dispatchNewOrderNotifications(order).catch((error) => {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[notifications] Unexpected error in notifyNewOrder: ${redactTelegramSecrets(msg)}`);
  });
}

export function notifyCustomerOrderCancelled(order: OrderDetailDto, reason?: string): void {
  void dispatchOrderCancelledNotifications(order, reason).catch((error) => {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[notifications] Unexpected error in notifyCustomerOrderCancelled: ${redactTelegramSecrets(msg)}`);
  });
}
