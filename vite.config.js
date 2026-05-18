import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Vite is the build tool. It runs a fast dev server (npm run dev)
// and bundles the app for production (npm run build → /dist).
// Plugins teach Vite how to handle JSX (react) and Tailwind classes (tailwindcss).
export default defineConfig({
  plugins: [react(), tailwindcss()],
});
