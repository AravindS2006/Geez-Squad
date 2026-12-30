/**
 * Server-only authenticated encryption (AES-256-GCM) and revocable-token hashing
 * helpers for external calendar connections and OAuth handshake state.
 *
 * Keys are derived via HKDF-SHA256 with domain-separated `info` labels from
 * `CALENDAR_TOKEN_KEY` (preferred) or `BETTER_AUTH_SECRET` as fallback when no
 * dedicated key is set. Ciphertext uses a versioned envelope (`v1.<iv>.<tag>.<ct>`)
 * and binds Additional Authenticated Data (`purpose:userId:provider`) to prevent
 * cross-user or cross-provider ciphertext substitution.
 */
import 'server-only';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export type CalendarKeyPurpose = 'credentials' | 'state' | 'oauth-handshake' | 'ics-token';

const ENVELOPE_VERSION = 'v1';
const IV_BYTES = 12;
const KEY_BYTES = 32;
const MIN_SECRET_LENGTH = 32;
const HKDF_SALT = Buffer.from('geez-squad:calendar-crypto:salt:v1', 'utf8');

function resolveMasterSecret(): string {
  const dedicated = process.env.CALENDAR_TOKEN_KEY?.trim();
  if (dedicated) {
    if (dedicated.length < MIN_SECRET_LENGTH) {
      throw new Error('CALENDAR_TOKEN_KEY must be at least 32 characters long.');
    }
    return dedicated;
  }
  const fallback = process.env.BETTER_AUTH_SECRET?.trim();
  if (!fallback || fallback.length < MIN_SECRET_LENGTH) {
    throw new Error('Calendar encryption requires CALENDAR_TOKEN_KEY or BETTER_AUTH_SECRET.');
  }
  return fallback;
}

export function isCalendarEncryptionConfigured(): boolean {
  try {
    resolveMasterSecret();
    return true;
  } catch {
    return false;
  }
}

export function usingDedicatedCalendarKey(): boolean {
  const dedicated = process.env.CALENDAR_TOKEN_KEY?.trim();
  return Boolean(dedicated && dedicated.length >= MIN_SECRET_LENGTH);
}

function derivePurposeKey(purpose: CalendarKeyPurpose): Buffer {
  const ikm = Buffer.from(resolveMasterSecret(), 'utf8');
  const info = Buffer.from(`geez-squad:calendar:${purpose}:v1`, 'utf8');
  return Buffer.from(hkdfSync('sha256', ikm, HKDF_SALT, info, KEY_BYTES));
}

export function calendarAad(purpose: CalendarKeyPurpose, userId: string, provider: string): Buffer {
  return Buffer.from(`${purpose}:${userId}:${provider}`, 'utf8');
}

export function sealCalendarJson(
  payload: unknown,
  purpose: Exclude<CalendarKeyPurpose, 'ics-token'>,
  userId: string,
  provider: string,
): string {
  const key = derivePurposeKey(purpose);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(calendarAad(purpose, userId, provider));
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    ENVELOPE_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function unsealCalendarJson<T>(
  envelope: string,
  purpose: Exclude<CalendarKeyPurpose, 'ics-token'>,
  userId: string,
  provider: string,
): T {
  const parts = envelope.split('.');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
    throw new Error('Invalid encrypted calendar envelope.');
  }
  const [, ivPart, tagPart, dataPart] = parts;
  if (!ivPart || !tagPart || !dataPart) {
    throw new Error('Invalid encrypted calendar envelope.');
  }
  const iv = Buffer.from(ivPart, 'base64url');
  const tag = Buffer.from(tagPart, 'base64url');
  const ciphertext = Buffer.from(dataPart, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== 16) {
    throw new Error('Invalid encrypted calendar envelope.');
  }
  const key = derivePurposeKey(purpose);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(calendarAad(purpose, userId, provider));
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

export function sealOAuthHandshake(payload: unknown, provider: string): string {
  const key = derivePurposeKey('oauth-handshake');
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`oauth-handshake:${provider}`, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    ENVELOPE_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function unsealOAuthHandshake<T>(envelope: string, provider: string): T {
  const parts = envelope.split('.');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
    throw new Error('Invalid OAuth handshake state.');
  }
  const [, ivPart, tagPart, dataPart] = parts;
  if (!ivPart || !tagPart || !dataPart) {
    throw new Error('Invalid OAuth handshake state.');
  }
  const iv = Buffer.from(ivPart, 'base64url');
  const tag = Buffer.from(tagPart, 'base64url');
  const ciphertext = Buffer.from(dataPart, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== 16) {
    throw new Error('Invalid OAuth handshake state.');
  }
  const key = derivePurposeKey('oauth-handshake');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(`oauth-handshake:${provider}`, 'utf8'));
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

export function generateRandomToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier, 'ascii').digest('base64url');
  return { verifier, challenge };
}

export function hashIcsSecret(secret: string): string {
  const key = derivePurposeKey('ics-token');
  return createHmac('sha256', key).update(secret, 'utf8').digest('hex');
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyIcsSecret(secret: string, storedHexHash: string): boolean {
  const expected = hashIcsSecret(secret);
  return safeEqualStrings(expected, storedHexHash);
}
