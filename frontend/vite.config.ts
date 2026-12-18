import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { makthSeoPlugin } from './seo/plugin';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', 'VITE_');

  return {
    plugins: [react(), makthSeoPlugin(env.VITE_SITE_URL)],
    // Single .env at the monorepo root. Only VITE_*-prefixed vars are exposed to
    // client code (Vite's default envPrefix) — never widen that, backend secrets
    // live in the same file.
    envDir: '..',
    resolve: {
      alias: {
        '@': '/src',
        '@components': '/src/components',
        '@hooks': '/src/hooks',
        '@types': '/src/types',
        '@utils': '/src/utils',
      },
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
      },
    },
  };
});
