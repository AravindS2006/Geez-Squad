'use client';
import { useSyncExternalStore } from 'react';
import { STUDIO_ZONE, visitorZone } from '@/lib/studio-time';

const subscribe = () => () => {};

/** The visitor's IANA time zone after hydration; the studio's zone during server rendering. */
export function useVisitorZone() {
  return useSyncExternalStore(subscribe, visitorZone, () => STUDIO_ZONE);
}
