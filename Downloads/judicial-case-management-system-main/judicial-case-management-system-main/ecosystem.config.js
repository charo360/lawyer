module.exports = {
  apps: [
    {
      name: 'judicial-cms',
      script: './dist/src/main.js',
      cwd: '/home/deploy/judicial-case-management-system',

      // Cluster configuration - Use 1 for single instance
      instances: 1, // Start with 1 instance, increase to 2-4 once Redis is confirmed working
      exec_mode: 'cluster',

      // Environment variables
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
      },

      // Graceful shutdown settings for WebSocket
      kill_timeout: 5000,
      listen_timeout: 50000,

      // Auto-restart configuration
      max_restarts: 10,
      min_uptime: '10s',

      // Logging
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,

      // Memory management
      max_memory_restart: '1G',

      // Watch for changes (disable in production)
      watch: false,
    },
  ],
};
