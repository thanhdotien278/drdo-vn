import mongoose, { type ClientSession } from 'mongoose';

// The driver retries the whole callback on TransientTransactionError, but
// only commit on UnknownTransactionCommitResult. Keep external effects out.
export async function withMongoTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      try {
        return await work(session);
      } catch (error) {
        // Some servers return an unlabelled WriteConflict (112).
        if (error instanceof mongoose.mongo.MongoServerError && error.code === 112) {
          error.addErrorLabel('TransientTransactionError');
        }
        throw error;
      }
    });
  } finally {
    await session.endSession();
  }
}
