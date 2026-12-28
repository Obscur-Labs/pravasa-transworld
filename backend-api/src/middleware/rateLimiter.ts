import rateLimit from 'express-rate-limit';

// Per-IP ceilings. Kept loose because an office NAT puts many customers behind one IP;
// the per-email resend cooldown and per-code attempt cap in auth.controller are the real
// protection, and they live in the database so they hold across server instances.
const limiter = (limit: number, message: string) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    message: { success: false, message },
    standardHeaders: true,
    legacyHeaders: false,
  });

export const otpSendLimiter = limiter(20, 'Too many OTP requests from this network. Please try again in a few minutes.');
export const otpVerifyLimiter = limiter(50, 'Too many verification attempts from this network. Please try again in a few minutes.');
export const adminLoginLimiter = limiter(30, 'Too many sign-in attempts from this network. Please try again in a few minutes.');
export const inquiryLimiter = limiter(30, 'Too many requests from this network. Please try again in a few minutes.');

// Reviews: 3 a day per network keeps spam out of the moderation queue.
export const reviewLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: 3,
  message: { success: false, message: 'You can send up to 3 reviews a day.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Per signed-in customer: looking up other customers' applications is capped so passport
// numbers and dates of birth can't be guessed at.
export const parentLookupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => String((req as { user?: { _id: unknown } }).user?._id ?? 'anonymous'),
  message: { success: false, message: 'Too many lookups. Please try again in an hour.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Per signed-in customer: chat messages, bookings, and files which cost storage.
const chatLimiter = (limit: number, minutes: number, message: string) => rateLimit({
  windowMs: minutes * 60 * 1000,
  limit,
  keyGenerator: (req) => String((req as { user?: { _id: unknown } }).user?._id ?? 'anonymous'),
  message: { success: false, message },
  standardHeaders: true,
  legacyHeaders: false,
});
export const bookingLimiter = chatLimiter(20, 60, 'Too many requests. Please write to us in the chat.');
export const chatTextLimiter = chatLimiter(60, 10, 'Too many messages. Please wait a few minutes.');
export const chatFileLimiter = chatLimiter(60, 60, 'Too many files. Please try again in an hour.');

// Per signed-in admin (runs after adminProtect), to keep the Groq quota from being drained.
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  keyGenerator: (req) => String((req as { admin?: { _id: unknown } }).admin?._id ?? 'anonymous'),
  message: { success: false, message: 'Too many AI requests. Please wait a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});
