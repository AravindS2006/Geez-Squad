import { createHmac } from 'node:crypto';

/**
 * The front-desk check-in code: four digits that change every studio day (IST). Derived
 * from the server secret, the studio and the day, so it needs no storage and one studio's
 * code says nothing about another's. Server-side only (it needs the auth secret).
 */
export function studioCheckInCode(secret: string, studioId: string, day: string) {
  const digest = createHmac('sha256', secret).update(`check-in:${studioId}:${day}`).digest();
  return String(digest.readUInt32BE(0) % 10_000).padStart(4, '0');
}
