import crypto from "crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS: crypto.ScryptOptions = { N: 16384, r: 8, p: 1 };
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

const FALSE_ENV_VALUES = new Set(["false", "0", "no", "off"]);

/**
 * Email/password login is enabled by default unless explicitly disabled via
 * EMAIL_PASSWORD_AUTH_ENABLED=false|0|no|off.
 */
export function isEmailPasswordAuthEnabled(): boolean {
  const raw = process.env.EMAIL_PASSWORD_AUTH_ENABLED;
  if (!raw || !raw.trim()) return true;
  return !FALSE_ENV_VALUES.has(raw.trim().toLowerCase());
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  if (!email || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters long`;
  }
  return null;
}

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Generates a unique per-user random salt and derives an scrypt hash.
 */
export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scryptAsync(password, salt);
  return {
    hash: derivedKey.toString("hex"),
    salt,
  };
}

/**
 * Verifies a plaintext password against a stored salted scrypt hash in constant time.
 */
export async function verifyPassword(
  password: string,
  expectedHash: string,
  salt: string
): Promise<boolean> {
  if (!password || !expectedHash || !salt) return false;
  if (password.length > MAX_PASSWORD_LENGTH) return false;

  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (expectedBuf.length !== SCRYPT_KEYLEN) return false;

  const derivedBuf = await scryptAsync(password, salt);
  if (derivedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}
