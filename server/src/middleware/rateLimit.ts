import rateLimit from 'express-rate-limit';
import {
  AUTH_RATE_LIMIT_MAX,
  AUTH_RATE_LIMIT_WINDOW_MS,
  CHAT_RATE_LIMIT_MAX,
  CHAT_RATE_LIMIT_WINDOW_MS,
} from '../config/constants.js';

export function createAuthRateLimiter(max = AUTH_RATE_LIMIT_MAX) {
  return rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    },
  });
}

export function createChatRateLimiter(max = CHAT_RATE_LIMIT_MAX) {
  return rateLimit({
    windowMs: CHAT_RATE_LIMIT_WINDOW_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many chat requests. Please wait a moment and try again.',
      },
    },
  });
}
