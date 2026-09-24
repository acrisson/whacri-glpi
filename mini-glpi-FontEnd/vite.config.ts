import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: ['app.whacri.com'],
      host: host || "localhost",
      port: 3000,
      strictPort: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      // Evita observar artefatos gerados durante a compilacao desktop.
      watch: process.env.DISABLE_HMR === 'true'
        ? null
        : {
            ignored: [
              '**/.data/**',
              '**/dist/**',
              '**/src-tauri/**'
            ],
          },
    },
     envPrefix: ["VITE_", "TAURI_ENV_*"],
     build: {
    target:
      process.env.TAURI_ENV_PLATFORM === "windows"
        ? "chrome105"
        : "safari13",
  },
  };
});
