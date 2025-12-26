export const securityConfig = {
  // Rate limiting configuration
  rateLimit: {
    short: {
      ttl: parseInt(process.env.RATE_LIMIT_SHORT_TTL || '1000', 10),
      limit: parseInt(process.env.RATE_LIMIT_SHORT_LIMIT || '10', 10),
    },
    medium: {
      ttl: parseInt(process.env.RATE_LIMIT_MEDIUM_TTL || '60000', 10),
      limit: parseInt(process.env.RATE_LIMIT_MEDIUM_LIMIT || '100', 10),
    },
    long: {
      ttl: parseInt(process.env.RATE_LIMIT_LONG_TTL || '900000', 10),
      limit: parseInt(process.env.RATE_LIMIT_LONG_LIMIT || '1000', 10),
    },
  },

  // CORS configuration
  cors: {
    origin: true, // Allow all origins
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
    ],
    exposedHeaders: ['Access-Control-Allow-Origin'],
    optionsSuccessStatus: 200, // Some legacy browsers (IE11, various SmartTVs) choke on 204
    preflightContinue: false,
  },

  // Helmet CSP configuration
  csp: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },

  // Validation configuration
  validation: {
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    disableErrorMessages: process.env.NODE_ENV === 'production',
  },

  // Logging configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    enableConsole: process.env.ENABLE_CONSOLE_LOGGING !== 'false',
    enableFile: process.env.ENABLE_FILE_LOGGING !== 'false',
    logDir: process.env.LOG_DIRECTORY || 'logs',
  },
};
