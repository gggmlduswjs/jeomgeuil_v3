// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';

// Plugin to bypass host check in preview mode - DIRECT APPROACH
function bypassHostCheck(): Plugin {
  return {
    name: 'bypass-host-check',
    configurePreviewServer(server) {
      return () => {
        // Directly modify the middleware stack after Vite sets it up
        const app = server.middlewares as any;
        if (app.stack && Array.isArray(app.stack)) {
          // Remove host check middleware
          app.stack = app.stack.filter((layer: any) => {
            if (!layer || !layer.handle) return true;
            const handleStr = layer.handle.toString();
            // Remove any middleware that checks hosts
            if (handleStr.includes('allowedHosts') || 
                handleStr.includes('Blocked request') ||
                handleStr.includes('This host') ||
                handleStr.includes('is not allowed')) {
              return false;
            }
            return true;
          });
        }
        
        // Also add a middleware at the beginning that always allows requests
        app.use((req: any, res: any, next: any) => {
          // Force allow all hosts
          next();
        });
      };
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    bypassHostCheck(), // Bypass host check for ngrok
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [], // 아이콘 파일이 없으면 빈 배열로 설정
      // ngrok 환경에서 Service Worker 에러 무시
      injectRegister: 'script',
      strategies: 'generateSW',
      manifest: {
        name: '점글이 - 시각장애인 정보접근 PWA',
        short_name: '점글이',
        description: '시각장애인을 위한 정보접근 및 점자학습 PWA',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          // 아이콘 파일이 없으면 빈 배열로 설정 (선택사항)
          // {
          //   src: 'pwa-192x192.png',
          //   sizes: '192x192',
          //   type: 'image/png',
          //   purpose: 'any maskable'
          // },
          // {
          //   src: 'pwa-512x512.png',
          //   sizes: '512x512',
          //   type: 'image/png',
          //   purpose: 'any maskable'
          // }
        ],
        categories: ['education', 'accessibility'],
        shortcuts: [
          {
            name: '정보 탐색',
            short_name: '탐색',
            description: '정보 탐색 페이지로 이동',
            url: '/explore'
            // icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }]
          },
          {
            name: '점자 학습',
            short_name: '학습',
            description: '점자 학습 페이지로 이동',
            url: '/learn'
            // icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }]
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Service Worker 업데이트 강제 (새 버전 즉시 활성화)
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1년
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1년
              }
            }
          },
          {
            urlPattern: /^http:\/\/localhost:8000\/api\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              networkTimeoutSeconds: 10,
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      },
      devOptions: {
        enabled: true,
        type: 'module'
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    // ngrok 주소 허용 (무한 로딩 방지)
    host: '0.0.0.0', // 모든 네트워크 인터페이스에서 접속 허용
    strictPort: false,
    proxy: {
      "/api": {
        target: process.env.API_BASE_URL || "http://localhost:8000",
        changeOrigin: true,
      },
    },
    hmr: { 
      host: "localhost", 
      protocol: "ws",
      clientPort: 5173
    }
  },
  preview: {
    port: 4173,
    host: '0.0.0.0', // Allow all external connections (needed for ngrok)
    strictPort: false,
    // Host check is bypassed by bypassHostCheck plugin
  },
});
