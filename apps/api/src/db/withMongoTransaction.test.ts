import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { withMongoTransaction } from './withMongoTransaction.js';

test('retry conflicts and transient work, but retry only commit for an unknown result', async (t) => {
  // Exercise the real driver retry loop with an empty transaction (no network).
  const client = new mongoose.mongo.MongoClient('mongodb://127.0.0.1');
  const session = client.startSession();
  t.mock.method(mongoose, 'startSession', async () => session);
  const commit = session.commitTransaction.bind(session);
  let commits = 0;
  t.mock.method(session, 'commitTransaction', async () => {
    if (++commits === 1) {
      const error = new mongoose.mongo.MongoServerError({ message: 'unknown' });
      error.addErrorLabel('UnknownTransactionCommitResult');
      throw error;
    }
    await commit();
  });
  let attempts = 0;
  const result = await withMongoTransaction(async () => {
    if (++attempts === 1) throw new mongoose.mongo.MongoServerError({ code: 112 });
    if (attempts === 2) {
      const error = new mongoose.mongo.MongoServerError({ message: 'transient' });
      error.addErrorLabel('TransientTransactionError');
      throw error;
    }
    return attempts;
  });
  assert.equal(result, 3);
  assert.equal(commits, 2);
  assert.ok(session.hasEnded);
  await client.close();
});
