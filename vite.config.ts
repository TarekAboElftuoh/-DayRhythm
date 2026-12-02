import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const isNativeBundle = process.env.NATIVE_APP === 'true';
  const rootDir = import.meta.dirname ?? process.cwd();

  return {
    plugins: [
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
                maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                skipWaiting: true,
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,wav}'],
                navigateFallback: '/index.html',
                navigateFallbackDenylist: [/^\/api\//, /^\/ws\//, /^\/__\//],
                runtimeCaching: [
                  {
                    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'google-fonts-cache',
                      expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                      cacheableResponse: { statuses: [0, 200] },
                    },
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'gstatic-fonts-cache',
                      expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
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
                enabled: true,
                type: 'module',
              },
            }),
          ]
        : []),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
            if (/node_modules\/(@?firebase)\//.test(id)) return 'vendor-firebase';
            if (/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return 'vendor-motion';
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
            if (id.includes('node_modules/@google/genai')) return 'vendor-ai';
            return undefined;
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
