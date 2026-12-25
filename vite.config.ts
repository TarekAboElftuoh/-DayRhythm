import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const isNativeBundle = process.env.NATIVE_APP === 'true';
  const rootDir = import.meta.dirname ?? process.cwd();

  return {
    plugins: [
      // The dev server injects an inline React-refresh script; built pages keep the strict policy.
      {
        name: 'dev-csp',
        apply: 'serve' as const,
        transformIndexHtml: (html: string) => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
      },
      react(),
      tailwindcss(),
      ...(!isNativeBundle
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              includeAssets: [
                'icon.svg',
                'apple-touch-icon.png',
                'pwa-192x192.png',
                'pwa-512x512.png',
                'pwa-maskable-512x512.png',
              ],
              manifest: {
                id: '/',
                name: 'إيقاع اليوم | DayRhythm',
                short_name: 'DayRhythm',
                description:
                  'منظومة شخصية متكاملة لمواقيت الصلاة الفلكية، النوم الليلي، الترطيب، العلاجات، وتقويم جوجل.',
                theme_color: '#000000',
                background_color: '#000000',
                display: 'standalone',
                orientation: 'portrait',
                scope: '/',
                start_url: '/',
                dir: 'rtl',
                lang: 'ar',
                icons: [
                  {
                    src: 'pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: 'pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: 'pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
                shortcuts: [
                  {
                    name: '+1 كوب ماء',
                    short_name: '+1 كوب',
                    description: 'تسجيل كوب ماء فوري في عدّاد الترطيب اليومي',
                    url: '/?action=water',
                    icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
                  },
                  {
                    name: 'وضع اجتماع (صمت)',
                    short_name: 'اجتماع',
                    description: 'تفعيل كتم الصوت مع الاهتزاز وحفظ الإشعارات',
                    url: '/?action=meeting',
                    icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
                  },
                  {
                    name: 'شات Gemini بالصوت',
                    short_name: 'صوت Gemini',
                    description: 'فتح المساعد الشخصي مع الإدخال الصوتي المباشر',
                    url: '/?action=voice',
                    icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
                  },
                ],
              },
              workbox: {
                maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                skipWaiting: true,
                globPatterns: ['**/*.{js,css,html,ico,svg,woff2,ogg}'],
                navigateFallback: '/index.html',
                navigateFallbackDenylist: [/^\/api\//, /^\/ws\//, /^\/__\//, /^\/oauth2callback\.html/],
                runtimeCaching: [
                  {
                    urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith('/sounds/'),
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'dayrhythm-sounds-cache',
                      expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
                      cacheableResponse: { statuses: [0, 200] },
                    },
                  },
                  {
                    urlPattern: /^https:\/\/api\.open-meteo\.com\/.*/i,
                    handler: 'NetworkFirst',
                    options: {
                      cacheName: 'open-meteo-weather-cache',
                      expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 6 },
                      cacheableResponse: { statuses: [0, 200] },
                    },
                  },
                ],
              },
              devOptions: {
                enabled: false,
                type: 'module',
              },
            }),
          ]
        : []),
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            // Match the legacy order for shared transitive dependencies.
            groups: [
              // Firestore is a pure leaf above @firebase/app/component/util/logger, so splitting it
              // avoids circular chunks while keeping both Firebase bundles under 500 kB.
              {
                name: 'vendor-firebase-firestore',
                test: /node_modules[\\/](?:@firebase[\\/](?:firestore|webchannel-wrapper)|firebase[\\/]firestore)[\\/]/,
                priority: 10,
              },
              { name: 'vendor-firebase', test: /node_modules[\\/]@?firebase[\\/]/ },
              { name: 'vendor-icons', test: /node_modules[\\/]lucide-react[\\/]/ },
              { name: 'vendor-motion', test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/ },
              { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: 'vendor-sentry', test: /node_modules[\\/]@sentry[\\/]/ },
              { name: 'vendor-ui', test: /node_modules[\\/]vaul[\\/]/ },
            ],
          },
        },
        // capsule.html = the Windows desktop capsule (rendered by DesktopCapsuleForm.cs in WebView2)
        input: {
          main: path.resolve(rootDir, 'index.html'),
          capsule: path.resolve(rootDir, 'capsule.html'),
          // alert.html = full-screen alert on the secondary monitor (SecondaryScreenAlertForm.cs)
          alert: path.resolve(rootDir, 'alert.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
