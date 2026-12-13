import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { AddressModel } from '../models/Address.js';
import { CouponCustomerUsageModel } from '../models/CouponCustomerUsage.js';
import { LoyaltyLedgerEntryModel } from '../models/LoyaltyLedgerEntry.js';
import { MembershipTierModel } from '../models/MembershipTier.js';
import { OrderModel } from '../models/Order.js';

export interface IndexConflict {
  index: string;
  collection: string;
  key: unknown;
  count: number;
}

interface ConflictSpec {
  index: string;
  collection: string;
  match?: Record<string, unknown>;
  groupId: unknown;
}

const SPECS: ConflictSpec[] = [
  {
    index: 'Address.one_default_per_user',
    collection: AddressModel.collection.collectionName,
    match: { isDefault: true },
    groupId: '$userId',
  },
  {
    index: 'LoyaltyLedgerEntry.redemption_per_order',
    collection: LoyaltyLedgerEntryModel.collection.collectionName,
    match: { kind: 'redemption', orderId: { $ne: null } },
    groupId: '$orderId',
  },
  {
    index: 'MembershipTier.minLifetimePoints',
    collection: MembershipTierModel.collection.collectionName,
    groupId: '$minLifetimePoints',
  },
  {
    index: 'Order.idempotencyKey',
    collection: OrderModel.collection.collectionName,
    match: { idempotencyKey: { $exists: true, $ne: null } },
    groupId: '$idempotencyKey',
  },
  {
    index: 'CouponCustomerUsage.coupon_user',
    collection: CouponCustomerUsageModel.collection.collectionName,
    groupId: { couponId: '$couponId', userId: '$userId' },
  },
];

export async function findUniqueIndexConflicts(
  db = mongoose.connection.db,
): Promise<IndexConflict[]> {
  if (!db) {
    throw new Error('MongoDB connection is not initialized');
  }
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const conflicts: IndexConflict[] = [];

  for (const spec of SPECS) {
    if (!existing.has(spec.collection)) continue;
    const pipeline: Record<string, unknown>[] = [];
    if (spec.match) pipeline.push({ $match: spec.match });
    pipeline.push({ $group: { _id: spec.groupId, count: { $sum: 1 } } });
    pipeline.push({ $match: { count: { $gt: 1 } } });

    const rows = await db.collection(spec.collection).aggregate<{ _id: unknown; count: number }>(pipeline).toArray();
    for (const row of rows) {
      conflicts.push({
        index: spec.index,
        collection: spec.collection,
        key: row._id,
        count: row.count,
      });
    }
  }

  return conflicts;
}

async function main(): Promise<void> {
  await mongoose.connect(env.mongoUri, { autoIndex: false });
  try {
    const conflicts = await findUniqueIndexConflicts();
    if (conflicts.length === 0) {
      console.log(`[check:indexes] PASS (${SPECS.length} unique index constraints checked, 0 conflicts)`);
      return;
    }
    console.error(`[check:indexes] FAIL (${conflicts.length} duplicate group(s) found):`);
    for (const item of conflicts) {
      console.error(`  - ${item.index} (${item.collection}): key=${JSON.stringify(item.key)} count=${item.count}`);
    }
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error('[check:indexes] error:', err);
    process.exit(1);
  });
}
