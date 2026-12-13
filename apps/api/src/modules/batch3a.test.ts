import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import { AddressModel } from '../models/Address.js';
import { AuditLogModel } from '../models/AuditLog.js';
import { BrandModel } from '../models/Brand.js';
import { CartItemModel } from '../models/CartItem.js';
import { CategoryModel } from '../models/Category.js';
import { ProductModel } from '../models/Product.js';
import { ReviewModel } from '../models/Review.js';
import { SiteSettingModel } from '../models/SiteSetting.js';
import { UserModel } from '../models/User.js';
import { WishlistItemModel } from '../models/WishlistItem.js';
import { createAddress, deleteAddress, setDefaultAddress, updateAddress } from './addresses/address.service.js';
import { createAdminProduct, updateAdminProduct } from './admin/products.service.js';
import { setAdminStaffRole, setAdminStaffStatus } from './admin/staff.service.js';
import { deleteAdminBrand, deleteAdminCategory } from './admin/taxonomy.service.js';
import { loadCartItems } from './cart/cart.service.js';
import { deleteMyReview, updateMyReview } from './reviews/review.service.js';
import { deleteReviewForStaff, setReviewStatus } from './reviews/reviewModeration.service.js';
import { updateShopSettings } from './settings/settings.service.js';
import { moveWishlistItemToCart } from './wishlist/wishlist.service.js';

const actor = { userId: String(new Types.ObjectId()), role: 'admin' } as const;
const address = { fullName: 'An', phone: '0900000000', line1: '1', ward: 'A', district: 'B', province: 'C' };
let category: string;
let brand: string;

before(async () => {
  await mongoose.connect(process.env.MONGODB_TEST_URI ?? 'mongodb://127.0.0.1:27017', {
    dbName: 'drdo_test_batch3a_' + new Types.ObjectId(),
  });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  category = (await CategoryModel.create({ name: 'C', slug: 'c' })).id;
  brand = (await BrandModel.create({ name: 'B', slug: 'b' })).id;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

function product(sku: string) {
  return ProductModel.create({ name: sku, slug: sku, sku, price: 10, stockOnHand: 10, category, brand });
}

function oneConflict(results: PromiseSettledResult<unknown>[], statuses = [409]) {
  const failed = results.filter((result) => result.status === 'rejected');
  assert.equal(failed.length, 1);
  assert.ok(statuses.includes(failed[0].reason.status), String(failed[0].reason));
}

test('BE-15 concurrent cross-deactivation and demotion preserve one active admin', async () => {
  const [a, b] = await UserModel.create(['a', 'b'].map((email) => ({
    email, fullName: email, roles: ['admin' as const], passwordHash: 'test',
  })));
  for (const change of [
    (id: string, userId: string) => setAdminStaffStatus(id, { status: 'inactive' }, { userId }),
    (id: string, userId: string) => setAdminStaffRole(id, { role: 'employee' }, { userId }),
  ]) {
    await UserModel.updateMany({}, { status: 'active', roles: ['admin'] });
    oneConflict(await Promise.allSettled([change(a.id, b.id), change(b.id, a.id)]));
    assert.equal(await UserModel.countDocuments({ roles: 'admin', status: 'active' }), 1);
  }
});

const variant = (sku: string) => ({ sku, label: sku, price: 10, stockOnHand: 10 });

test('BE-16 cannot drop or replace a reserved variant, including a reservation racing save', async (t) => {
  const p = await product('A');
  const save = ProductModel.prototype.save;
  t.mock.method(ProductModel.prototype, 'save', async function (this: typeof p, ...args: unknown[]) {
    await ProductModel.updateOne({ _id: p._id }, { $inc: { 'variants.0.stockReserved': 2, stockReserved: 2 } });
    return Reflect.apply(save, this, args);
  }, { times: 1 });
  await assert.rejects(updateAdminProduct(p.id, { variants: [variant('B')] }, actor), { status: 409 });
  await assert.rejects(updateAdminProduct(p.id, {
    variants: [{ ...variant('A'), id: String(new Types.ObjectId()) }],
  }, actor), { status: 409 });
  const saved = await ProductModel.findById(p.id).orFail();
  assert.equal(saved.stockReserved, 2);
  assert.equal(String(saved.variants[0]._id), String(p.variants[0]._id));
});

test('BE-17 rejects foreign, duplicate and implicit duplicate IDs and allocates fresh IDs', async () => {
  const p = await product('C');
  const other = await product('D');
  const id = String(p.variants[0]._id).toUpperCase();
  await assert.rejects(createAdminProduct({
    name: 'Foreign', category, brand, variants: [{ ...variant('Foreign'), id }],
  }, actor), { status: 409 });
  for (const variants of [
    [{ ...variant('C'), id: String(other.variants[0]._id) }],
    [{ ...variant('C'), id }, { ...variant('E'), id: id.toLowerCase() }],
    [variant('C'), { ...variant('E'), id }],
  ]) {
    await assert.rejects(updateAdminProduct(p.id, { variants }, actor), { status: 409 });
  }
  await updateAdminProduct(p.id, { variants: [{ ...variant('C'), id }, variant('E')] }, actor);
  const saved = await ProductModel.findById(p.id).orFail();
  assert.equal(new Set(saved.variants.map((v) => String(v._id))).size, 2);
  saved.variants[1]._id = saved.variants[0]._id;
  await assert.rejects(saved.validate(), /ID/);
});

const approve = (id: string) => setReviewStatus(id, { status: 'approved', revision: 0 }, actor);

test('BE-18 editing and approving the same revision cannot publish unseen content', async () => {
  const p = await product('F');
  const r = await ReviewModel.create({ userId: actor.userId, productId: p.id, rating: 5 });
  oneConflict(await Promise.allSettled([
    updateMyReview(actor.userId, r.id, { comment: 'new', revision: 0 }), approve(r.id),
  ]));
  const saved = await ReviewModel.findById(r.id).orFail();
  assert.ok(saved.status === 'pending' || saved.comment === '');
  assert.equal(saved.__v, 1);
  await assert.rejects(approve(r.id), { status: 409 });
  await assert.rejects(setReviewStatus(r.id, { status: 'approved' }, actor), { status: 400 });
  await assert.rejects(updateMyReview(actor.userId, r.id, { rating: 3, revision: 0 }), { status: 409 });
});

test('BE-19 audit failure rolls back moderation, deletion and settings', async (t) => {
  const p = await product('G');
  const r = await ReviewModel.create({ userId: actor.userId, productId: p.id, rating: 5 });
  t.mock.method(AuditLogModel.collection, 'insertOne', async () => { throw new Error('audit failed'); });
  await assert.rejects(approve(r.id), /audit failed/);
  await assert.rejects(deleteReviewForStaff(r.id, actor), /audit failed/);
  await assert.rejects(updateShopSettings({ shipping: { defaultFee: 123 } }, actor), /audit failed/);
  assert.equal(await SiteSettingModel.countDocuments(), 0);
  assert.equal((await ReviewModel.findById(r.id).orFail()).status, 'pending');
  assert.equal((await ProductModel.findById(p.id).orFail()).ratingCount, 0);
});

test('BE-19 rating write failure rolls back the review and audit', async (t) => {
  const p = await product('H');
  const r = await ReviewModel.create({ userId: actor.userId, productId: p.id, rating: 5 });
  t.mock.method(ProductModel.collection, 'updateOne', async () => { throw new Error('rating failed'); });
  await assert.rejects(approve(r.id), /rating failed/);
  assert.equal(await AuditLogModel.countDocuments({ entityId: r.id }), 0);
  assert.equal((await ReviewModel.findById(r.id).orFail()).status, 'pending');
});

test('BE-20 concurrent approvals then customer edit and deletion keep the aggregate current', async (t) => {
  const p = await product('I');
  const [a, b] = await ReviewModel.create([5, 1].map((rating) => ({
    userId: new Types.ObjectId(), productId: p.id, rating,
  })));
  // Hold the first aggregate until a second approval has committed.
  const write = ProductModel.collection.updateOne.bind(ProductModel.collection);
  let ready!: () => void;
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => { ready = resolve; });
  const released = new Promise<void>((resolve) => { resume = resolve; });
  t.mock.method(ProductModel.collection, 'updateOne', async (...args: Parameters<typeof write>) => {
    ready();
    await released;
    return write(...args);
  }, { times: 1 });
  const first = approve(a.id);
  await Promise.race([paused, first]);
  try {
    await approve(b.id);
  } finally {
    resume();
    await first;
  }
  const rated = await ProductModel.findById(p.id).orFail();
  assert.deepEqual([rated.ratingAverage, rated.ratingCount], [3, 2]);
  await Promise.all([
    updateMyReview(String(a.userId), a.id, { rating: 3 }),
    deleteMyReview(String(b.userId), b.id),
  ]);
  const empty = await ProductModel.findById(p.id).orFail();
  assert.deepEqual([empty.ratingAverage, empty.ratingCount], [0, 0]);
});

test('BE-21 reselecting default through either endpoint persists the flag', async () => {
  const user = await UserModel.create({ email: 'c', fullName: 'C', passwordHash: 'test' });
  const a = await createAddress(user.id, address);
  await setDefaultAddress(user.id, a.id);
  assert.equal((await AddressModel.findById(a.id).orFail()).isDefault, true);
  await updateAddress(user.id, a.id, { isDefault: true });
  assert.equal((await AddressModel.findById(a.id).orFail()).isDefault, true);
});

test('BE-22 concurrent first addresses, switches and deletion keep exactly one default', async (t) => {
  const user = await UserModel.create({ email: 'd', fullName: 'D', passwordHash: 'test' });
  const userId = user.id;
  const defaults = () => AddressModel.countDocuments({ userId, isDefault: true });
  const [a, b] = await Promise.all([createAddress(userId, address), createAddress(userId, address)]);
  assert.equal(await defaults(), 1);
  await Promise.all([setDefaultAddress(userId, a.id), setDefaultAddress(userId, b.id)]);
  assert.equal(await defaults(), 1);
  await setDefaultAddress(userId, a.id);
  await updateAddress(userId, a.id, { isDefault: false });
  t.mock.method(AddressModel.collection, 'findOneAndUpdate', async () => {
    throw new Error('promotion failed');
  }, { times: 1 });
  await assert.rejects(deleteAddress(userId, b.id), /promotion failed/);
  assert.equal((await AddressModel.findById(b.id).orFail()).isDefault, true);
  await deleteAddress(userId, b.id);
  assert.equal((await AddressModel.findById(a.id).orFail()).isDefault, true);
  await assert.rejects(AddressModel.create({ ...address, userId, isDefault: true }), { code: 11000 });
});

test('BE-26 category assignment on create and brand reassignment race soft deletion', async () => {
  const c = await CategoryModel.create({ name: 'CC', slug: 'cc' });
  const b = await BrandModel.create({ name: 'BB', slug: 'bb' });
  const p = await product('J');
  oneConflict(await Promise.allSettled([
    createAdminProduct({ name: 'K', sku: 'K', price: 10, category: c.id, brand }, actor),
    deleteAdminCategory(c.id, actor),
  ]), [400, 409]);
  oneConflict(await Promise.allSettled([
    updateAdminProduct(p.id, { brand: b.id }, actor), deleteAdminBrand(b.id, actor),
  ]), [400, 409]);
  assert.equal((await CategoryModel.findById(c.id).orFail()).isDeleted, !(await ProductModel.exists({ category: c.id })));
  assert.equal((await BrandModel.findById(b.id).orFail()).isDeleted, !(await ProductModel.exists({ brand: b.id })));
});

test('BE-30 duplicate moves claim one wishlist row and increment once', async (t) => {
  const p = await product('L');
  const userId = actor.userId;
  await WishlistItemModel.create({ userId, productId: p.id });
  const move = () => moveWishlistItemToCart(userId, p.id);
  // Fail DTO construction after the cart write to verify both collections roll back.
  t.mock.method(CartItemModel.collection, 'find', () => { throw new Error('cart read failed'); }, { times: 1 });
  await assert.rejects(move(), /cart read failed/);
  assert.equal(await WishlistItemModel.countDocuments({ userId }), 1);
  assert.equal(await CartItemModel.countDocuments(), 0);
  oneConflict(await Promise.allSettled([move(), move()]), [404]);
  assert.deepEqual((await loadCartItems(userId)).map((item) => item.qty), [1]);
  assert.equal(await WishlistItemModel.countDocuments({ userId }), 0);
});
