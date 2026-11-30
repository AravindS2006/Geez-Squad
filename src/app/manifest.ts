import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Geez Squad',
    short_name: 'Geez Squad',
    description:
      'Your Geez Squad studio in your pocket: check-in, coaching, workouts, nutrition and messages with your coach.',
    lang: 'en-IN',
    dir: 'ltr',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    // Opening the app again focuses the window that is already open instead of a second one.
    launch_handler: { client_mode: ['focus-existing', 'auto'] },
    background_color: '#f7f7f5',
    theme_color: '#f7f7f5',
    categories: ['health', 'fitness', 'lifestyle'],
    prefer_related_applications: false,
    // Lets the page ask whether this app is already installed (getInstalledRelatedApps).
    related_applications: [{ platform: 'webapp', url: '/manifest.webmanifest' }],
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Shown in the richer install dialog on Android and desktop (sample studio data).
    screenshots: [
      {
        src: '/pwa/screen-narrow-dashboard.jpg',
        sizes: '780x1688',
        type: 'image/jpeg',
        form_factor: 'narrow',
        label: 'Your studio at a glance',
      },
      {
        src: '/pwa/screen-narrow-nutrition.jpg',
        sizes: '780x1688',
        type: 'image/jpeg',
        form_factor: 'narrow',
        label: 'Clear calorie tracking',
      },
      {
        src: '/pwa/screen-wide-dashboard.jpg',
        sizes: '1280x800',
        type: 'image/jpeg',
        form_factor: 'wide',
        label: 'Studio overview',
      },
    ],
    shortcuts: [
      {
        name: 'Camera practice',
        url: '/app?view=practice',
        icons: [{ src: '/pwa/icon-192.png', sizes: '192x192' }],
      },
      {
        name: 'Nutrition journal',
        url: '/app?view=nutrition',
        icons: [{ src: '/pwa/icon-192.png', sizes: '192x192' }],
      },
      {
        name: 'Messages',
        url: '/app?view=messages',
        icons: [{ src: '/pwa/icon-192.png', sizes: '192x192' }],
      },
    ],
  };
}
