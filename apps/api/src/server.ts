import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/connect.js';
import { formatSafeError } from './utils/logSanitizer.js';

async function main(): Promise<void> {
  await connectDatabase();
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[api] listening on http://localhost:${env.port}`);
    process.send?.('ready');
  });

  let isShuttingDown = false;
  const shutdown = (signal: string): void => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`[api] received ${signal}, shutting down gracefully...`);

    const forceTimer = setTimeout(() => {
      console.error('[api] forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close((closeErr) => {
      if (closeErr) {
        console.error('[api] error closing HTTP server', formatSafeError(closeErr));
      }
      disconnectDatabase()
        .then(() => {
          clearTimeout(forceTimer);
          process.exit(closeErr ? 1 : 0);
        })
        .catch((dbErr: unknown) => {
          console.error('[api] error disconnecting database', formatSafeError(dbErr));
          clearTimeout(forceTimer);
          process.exit(1);
        });
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  console.error('[api] failed to start', formatSafeError(error));
  process.exit(1);
});
