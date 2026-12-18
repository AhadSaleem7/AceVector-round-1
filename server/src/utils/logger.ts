import pino from 'pino';

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'password',
      'passwordHash',
      'token',
      'MONGODB_URI',
      'JWT_SECRET',
      'GEMINI_API_KEY',
      'GOOGLE_SERVICE_ACCOUNT_B64',
    ],
    censor: '[REDACTED]',
  },
});
