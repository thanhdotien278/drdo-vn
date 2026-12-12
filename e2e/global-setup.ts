import { execSync } from 'node:child_process';

export default async function globalSetup() {
  const e2eMongoUri = process.env.MONGODB_E2E_URI ?? 'mongodb://127.0.0.1:27017/drdo_e2e';
  execSync('npm run seed', {
    stdio: 'inherit',
    env: {
      ...process.env,
      MONGODB_URI: e2eMongoUri,
    },
  });
}
