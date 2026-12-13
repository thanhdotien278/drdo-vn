import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import { AddressModel } from '../models/Address.js';
import { MembershipTierModel } from '../models/MembershipTier.js';
import { findUniqueIndexConflicts } from './checkUniqueIndexes.js';

const dbName = `drdo_test_check_indexes_${new Types.ObjectId()}`;

before(async () => {
  await mongoose.connect(process.env.MONGODB_TEST_URI ?? 'mongodb://127.0.0.1:27017', {
    dbName,
    autoIndex: false,
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('findUniqueIndexConflicts reports 0 conflicts on clean DB and flags duplicates', async () => {
  const db = mongoose.connection.db!;
  assert.deepEqual(await findUniqueIndexConflicts(db), []);

  const userId = new Types.ObjectId();
  await db.collection(AddressModel.collection.collectionName).insertMany([
    { userId, isDefault: true, fullName: 'A' },
    { userId, isDefault: true, fullName: 'B' },
    { userId, isDefault: false, fullName: 'C' },
  ]);
  await db.collection(MembershipTierModel.collection.collectionName).insertMany([
    { code: 'T1', name: 'Tier 1', minLifetimePoints: 100 },
    { code: 'T2', name: 'Tier 2', minLifetimePoints: 100 },
  ]);

  const conflicts = await findUniqueIndexConflicts(db);
  assert.equal(conflicts.length, 2);
  assert.deepEqual(
    conflicts.map((c) => `${c.index}:${c.count}`).sort(),
    ['Address.one_default_per_user:2', 'MembershipTier.minLifetimePoints:2'],
  );
});
