/**
 * The anonymous daily visitor key for site traffic. A keyed one-way hash of the studio, the
 * caller's address and browser, salted with the studio day: the same person on the same day
 * counts once, the key cannot be turned back into an address, and a new day gives a new key,
 * so nobody can be followed across days. The address itself is never stored.
 */
import { createHmac } from 'node:crypto';

export function dailyVisitorKey(
  secret: string,
  day: string,
  studioId: string,
  address: string,
  userAgent: string,
) {
  return createHmac('sha256', `${secret}:site-visitor:${day}`)
    .update(`${studioId}\n${address}\n${userAgent}`)
    .digest('base64url')
    .slice(0, 22);
}
