import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function forceReloadPlugin(): Plugin {
  return {
    name: 'force-reload',
    configureServer(server) {
      setTimeout(() => {
        server.ws.send({ type: 'full-reload' });
      }, 1500);
    }
  };
}

export default defineConfig(({ mode }) => {
  const plugins: Plugin[] = [forceReloadPlugin(), react()];

  if (mode === 'production') {
    plugins.push(VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: '成长仪表盘',
        short_name: '成长仪表盘',
        description: '可视化自我成长系统',
        theme_color: '#667eea',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '.'
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365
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
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    }));
  }

  return {
    optimizeDeps: {
      enabled: false,
    },
    experimental: {
      optimizeDeps: {
        enabled: false,
      },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      watch: {
        ignored: ['**/MetaGPT/**', '**/pentagi/**', '**/node_modules/**'],
      },
      fs: {
        allow: ['.', 'src', 'public'],
        deny: ['MetaGPT', 'pentagi', '.trae'],
      },
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router')) {
              return 'react-vendor';
            }
          },
        },
      },
    },
    plugins,
  };
})