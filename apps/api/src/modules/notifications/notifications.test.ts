import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_NOTIFICATIONS ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_notifications';

let server: Server;
let baseUrl: string;
let productId = '';

async function api(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: response.status, body };
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 40));
}

before(async () => {
  const { connectDatabase } = await import('../../db/connect.js');
  const { createApp } = await import('../../app.js');
  const { BrandModel } = await import('../../models/Brand.js');
  const { CategoryModel } = await import('../../models/Category.js');
  const { ProductModel } = await import('../../models/Product.js');
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderItemModel } = await import('../../models/OrderItem.js');
  const { OrderStatusEventModel } = await import('../../models/OrderStatusEvent.js');

  await connectDatabase(TEST_MONGO_URI);
  await Promise.all([
    BrandModel.deleteMany({}).exec(),
    CategoryModel.deleteMany({}).exec(),
    ProductModel.deleteMany({}).exec(),
    SiteSettingModel.deleteMany({}).exec(),
    OrderModel.deleteMany({}).exec(),
    OrderItemModel.deleteMany({}).exec(),
    OrderStatusEventModel.deleteMany({}).exec(),
  ]);

  const [brand, category] = await Promise.all([
    BrandModel.create({ name: 'DrDo Lab', slug: 'drdo-lab-notif', isActive: true }),
    CategoryModel.create({ name: 'Serum', slug: 'serum-notif', isActive: true }),
  ]);

  const product = await ProductModel.create({
    name: 'Serum Phục Hồi B5',
    slug: 'serum-phuc-hoi-b5-notif',
    sku: 'SERUM-B5-30ML-NOTIF',
    price: 350_000,
    stockOnHand: 50,
    brand: brand._id,
    category: category._id,
    isActive: true,
  });
  productId = String(product._id);

  const app = createApp();
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

beforeEach(async () => {
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  const { clearSentEmails } = await import('../../utils/mailer.js');
  const { clearSentTelegramMessages, setTelegramFetchForTest } = await import('./telegram.service.js');

  clearSentEmails();
  clearSentTelegramMessages();
  setTelegramFetchForTest(null);

  await SiteSettingModel.findOneAndUpdate(
    { key: 'default' },
    {
      $set: {
        vietqrBankCode: 'VCB',
        vietqrAccountNumber: '0123456789',
        vietqrAccountName: 'DRDO SKINCARE',
        defaultShippingFee: 30_000,
        freeShippingThreshold: null,
        telegramEnabled: true,
        telegramBotToken: '111222333:TEST-BOT-SECRET-TOKEN',
        telegramChatId: '-100555666',
        orderEmailEnabled: true,
        orderEmailFromName: 'DrDo Care',
        orderEmailFromEmail: 'care@drdo.vn',
      },
    },
    { upsert: true },
  ).exec();
});

after(async () => {
  const { setTelegramFetchForTest } = await import('./telegram.service.js');
  setTelegramFetchForTest(null);
  const { disconnectDatabase } = await import('../../db/connect.js');
  if (server) {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
  await disconnectDatabase();
});

test('AC-1 & AC-2: Checkout sends Telegram + VietQR Email when contactEmail present, skips Email when empty, and sends Telegram on self-cancel', async () => {
  const { getSentEmails, clearSentEmails } = await import('../../utils/mailer.js');
  const { getSentTelegramMessages, clearSentTelegramMessages } = await import('./telegram.service.js');

  // 1. Bank transfer order with contactEmail
  const res1 = await api('POST', '/api/orders', {
    body: {
      items: [{ productId, qty: 1 }],
      paymentMethod: 'bank_transfer',
      contactEmail: 'khach@example.com',
      shipping: {
        fullName: 'Nguyen Van A',
        phone: '0901234567',
        line1: '123 Le Loi',
        province: 'TP.HCM',
        district: 'Quan 1',
        ward: 'Ben Nghe',
      },
    },
  });
  assert.equal(res1.status, 201);
  const order1 = res1.body.data as { orderNo: string; totals: { grandTotal: number } };

  await flushMicrotasks();

  const telegrams1 = getSentTelegramMessages();
  assert.equal(telegrams1.length, 1);
  assert.equal(telegrams1[0].chatId, '-100555666');
  assert.ok(telegrams1[0].text.includes(order1.orderNo));
  assert.ok(telegrams1[0].text.includes('0901234567'));
  assert.ok(telegrams1[0].text.includes('VietQR'));

  const emails1 = getSentEmails();
  assert.equal(emails1.length, 1);
  assert.equal(emails1[0].to, 'khach@example.com');
  assert.equal(emails1[0].from, 'DrDo Care <care@drdo.vn>');
  assert.ok(emails1[0].text.includes(order1.orderNo));
  assert.ok(emails1[0].text.includes('Serum Phục Hồi B5'));
  assert.ok(emails1[0].text.includes('VCB'));
  assert.ok(emails1[0].text.includes('0123456789'));

  // 2. COD order without contactEmail -> Telegram only, no Email
  clearSentEmails();
  clearSentTelegramMessages();

  const res2 = await api('POST', '/api/orders', {
    body: {
      items: [{ productId, qty: 1 }],
      paymentMethod: 'cod',
      shipping: {
        fullName: 'Nguyen Van B',
        phone: '0907654321',
        line1: '456 Nguyen Hue',
        province: 'TP.HCM',
        district: 'Quan 1',
        ward: 'Ben Nghe',
      },
    },
  });
  assert.equal(res2.status, 201);
  const order2 = res2.body.data as { orderNo: string };
  await flushMicrotasks();

  assert.equal(getSentTelegramMessages().length, 1);
  assert.equal(getSentEmails().length, 0);

  // 3. Guest self-cancel pending order -> Telegram cancel alert with reason
  clearSentTelegramMessages();
  const cancelRes = await api('POST', '/api/orders/lookup/cancel', {
    body: {
      orderNo: order2.orderNo,
      shippingPhone: '0907654321',
      reason: 'Đổi ý không mua nữa',
    },
  });
  assert.equal(cancelRes.status, 200);
  await flushMicrotasks();

  const cancelMsgs = getSentTelegramMessages();
  assert.equal(cancelMsgs.length, 1);
  assert.ok(cancelMsgs[0].text.includes(order2.orderNo));
  assert.ok(cancelMsgs[0].text.includes('0907654321'));
  assert.ok(cancelMsgs[0].text.includes('Đổi ý không mua nữa'));
});

test('AC-3: Telegram/Email failures never break checkout or self-cancel and logs redact secrets', async () => {
  const { setTelegramFetchForTest } = await import('./telegram.service.js');
  const { setEmailErrorForTest } = await import('../../utils/mailer.js');

  const loggedErrors: string[] = [];
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    loggedErrors.push(args.map((a) => String(a)).join(' '));
  };

  try {
    setTelegramFetchForTest(async () => {
      throw new Error('connect ETIMEDOUT https://api.telegram.org/bot111222333:TEST-BOT-SECRET-TOKEN/sendMessage');
    });
    setEmailErrorForTest(new Error('Resend 503 EMAIL_SERVICE_UNAVAILABLE'));

    const res = await api('POST', '/api/orders', {
      body: {
        items: [{ productId, qty: 1 }],
        paymentMethod: 'cod',
        contactEmail: 'resilience@example.com',
        shipping: {
          fullName: 'Nguyen Van C',
          phone: '0911223344',
          line1: '789 Tran Hung Dao',
          province: 'TP.HCM',
          district: 'Quan 5',
          ward: 'Phuong 1',
        },
      },
    });
    assert.equal(res.status, 201);
    const created = res.body.data as { orderNo: string };
    await flushMicrotasks();

    const cancelRes = await api('POST', '/api/orders/lookup/cancel', {
      body: {
        orderNo: created.orderNo,
        shippingPhone: '0911223344',
        reason: 'Test resilience',
      },
    });
    assert.equal(cancelRes.status, 200);
    await flushMicrotasks();

    assert.ok(loggedErrors.length >= 2, 'Both Telegram and Email errors should be logged');
    const combinedLogs = loggedErrors.join('\n');
    assert.ok(combinedLogs.includes('Order confirmation email failed'));
    assert.equal(
      combinedLogs.includes('111222333:TEST-BOT-SECRET-TOKEN'),
      false,
      'Logs must never expose Telegram bot token',
    );
  } finally {
    console.error = origConsoleError;
    setTelegramFetchForTest(null);
    setEmailErrorForTest(null);
  }
});

test('Settings toggle: disabling Telegram or orderEmail skips sending without failing checkout', async () => {
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  const { getSentEmails } = await import('../../utils/mailer.js');
  const { getSentTelegramMessages } = await import('./telegram.service.js');

  await SiteSettingModel.updateOne(
    { key: 'default' },
    { $set: { telegramEnabled: false, orderEmailEnabled: false } },
  ).exec();

  const res = await api('POST', '/api/orders', {
    body: {
      items: [{ productId, qty: 1 }],
      paymentMethod: 'cod',
      contactEmail: 'disabled@example.com',
      shipping: {
        fullName: 'Nguyen Van D',
        phone: '0922334455',
        line1: '100 Hai Ba Trung',
        province: 'TP.HCM',
        district: 'Quan 1',
        ward: 'Da Kao',
      },
    },
  });
  assert.equal(res.status, 201);
  await flushMicrotasks();

  assert.equal(getSentTelegramMessages().length, 0);
  assert.equal(getSentEmails().length, 0);
});
