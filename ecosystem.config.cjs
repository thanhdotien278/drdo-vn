module.exports = {
  apps: [
    {
      name: 'drdo-api',
      cwd: './apps/api',
      script: 'dist/server.js',
      exec_mode: 'cluster',
      instances: 1,
      wait_ready: true,
      listen_timeout: 10000,
      kill_timeout: 12000,
      max_memory_restart: '512M',
      env_production: {
        NODE_ENV: 'production',
        PORT: 4005,
      },
    },
  ],
};
