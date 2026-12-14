import { defineConfig } from 'vite';

// 相对路径基准：同时兼容根路径（Cloudflare Pages / EdgeOne Pages / Vercel）
// 与子路径部署（GitHub Pages /portfolio/）。
export default defineConfig({
  base: './',
});
