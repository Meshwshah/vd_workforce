/**
 * Web Crypto utilities for Cloudflare Workers & Node.js environments.
 * Uses native Web Crypto (crypto.subtle) without any external native dependencies.
 */

const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEYLEN_BYTES = 64; // 512 bits
const SALT_BYTES = 16;

/**
 * Convert ArrayBuffer or Uint8Array to lowercase hex string.
 */
export function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Convert hex string to Uint8Array.
 */
export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new Error("Invalid hex string length");
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Constant-time string equality check to prevent timing attacks.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Hash a password using PBKDF2-HMAC-SHA-512 with 100,000 iterations.
 * Format: `pbkdf2_sha512$100000$<salt_hex>$<hash_hex>`
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);

  const encoder = new TextEncoder();
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-512",
    },
    passwordKey,
    PBKDF2_KEYLEN_BYTES * 8,
  );

  const saltHex = toHex(salt);
  const hashHex = toHex(derivedBits);

  return `pbkdf2_sha512$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

/**
 * Verify a password against a stored PBKDF2-HMAC-SHA-512 hash.
 */
export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4) {
    return false;
  }

  const [algorithm, iterationsStr, saltHex, originalHashHex] = parts;
  if (!algorithm || !iterationsStr || !saltHex || !originalHashHex) {
    return false;
  }
  if (algorithm !== "pbkdf2_sha512") {
    return false;
  }

  const iterations = parseInt(iterationsStr, 10);
  if (isNaN(iterations) || iterations < 1000) {
    return false;
  }

  try {
    const salt = fromHex(saltHex);
    const encoder = new TextEncoder();
    const passwordKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      { name: "PBKDF2" },
      false,
      ["deriveBits"],
    );

    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: salt,
        iterations: iterations,
        hash: "SHA-512",
      },
      passwordKey,
      PBKDF2_KEYLEN_BYTES * 8,
    );

    const computedHashHex = toHex(derivedBits);
    return timingSafeEqual(computedHashHex, originalHashHex);
  } catch (_err) {
    return false;
  }
}

/**
 * Generate a cryptographically secure random session token (32 bytes = 64 hex chars).
 */
export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

/**
 * Compute SHA-256 hash of a bearer token secret for storage/lookup.
 * Raw session tokens are NEVER stored in the database.
 */
export async function hashToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return toHex(hashBuffer);
}

/**
 * Generate a random hex salt of specified byte length.
 */
export function generateSalt(bytes = 16): string {
  const salt = new Uint8Array(bytes);
  crypto.getRandomValues(salt);
  return toHex(salt);
}

/**
 * Generate an unbiased cryptographically secure numeric OTP of specified length.
 * Range for 6 digits: 100000 to 999999.
 */
export function generateSecureOtp(length = 6): string {
  if (length < 4 || length > 10) {
    throw new Error("OTP length must be between 4 and 10 digits");
  }
  const min = Math.pow(10, length - 1);
  const max = Math.pow(10, length);
  const range = max - min; // e.g. 900,000 for length 6

  const uint32 = new Uint32Array(1);
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - (maxUint32 % range);

  let val: number;
  do {
    crypto.getRandomValues(uint32);
    val = uint32[0]!;
  } while (val >= limit);

  return (min + (val % range)).toString();
}

/**
 * Compute SHA-256 hash of (salt + ":" + otp) for secure verification.
 * Raw OTP is NEVER stored in the database.
 */
export async function hashOtp(otp: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${otp}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return toHex(hashBuffer);
}

/**
 * Verify candidate OTP against stored salt and hash using timing-safe comparison.
 */
export async function verifyOtpHash(
  otp: string,
  salt: string,
  expectedHash: string,
): Promise<boolean> {
  const computedHash = await hashOtp(otp, salt);
  return timingSafeEqual(computedHash, expectedHash);
}

/**
 * Compute keyed HMAC-SHA-256 hex digest for sensitive identity deduplication (e.g. Aadhaar).
 * Native Web Crypto API execution; zero external runtime dependencies.
 */
export async function computeHmacSha256(
  data: string,
  secretKey: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(data),
  );
  return toHex(signature);
}



/**
 * Compute SHA-256 hash of (salt + ":" + pin) for secure employee PIN verification.
 * Raw PIN is NEVER stored in the database.
 */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`vd_pin:${salt}:${pin}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return toHex(hashBuffer);
}

/**
 * Verify candidate PIN against stored salt and hash using timing-safe comparison.
 */
export async function verifyPinHash(
  pin: string,
  salt: string,
  expectedHash: string,
): Promise<boolean> {
  const computedHash = await hashPin(pin, salt);
  return timingSafeEqual(computedHash, expectedHash);
}
