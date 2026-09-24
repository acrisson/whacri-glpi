module.exports = {
  apps: [{name: 'evehx-front', script: 'dist/server.cjs', instances: 1,
    env_production: {NODE_ENV: 'production'}, max_memory_restart: '512M',
  }],
};
