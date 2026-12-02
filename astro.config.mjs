// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

import cloudflare from '@astrojs/cloudflare';

// https://astro.build/config
export default defineConfig({
  site: 'https://virai.com.vn',
  output: 'server',

  // Chặn CSRF cho form POST (không ảnh hưởng webhook vì webhook gửi JSON)
  security: {
    checkOrigin: true,
  },

  vite: {
    plugins: [tailwindcss()],
  },

  integrations: [
    sitemap({
      // Chỉ những trang giới thiệu đáng cho công cụ tìm kiếm biết. Hồ sơ
      // (/ho-so) cố ý không nằm trong sitemap và mang thẻ noindex: tên người
      // được review không nên xuất hiện trên công cụ tìm kiếm.
      filter: (page) =>
        !/\/(tai-khoan|admin|api|ho-so|viet-review|bao-cao|dang-nhap|dang-ky|dang-xuat|quen-mat-khau|dat-lai-mat-khau)(\/|$)/.test(
          new URL(page).pathname,
        ),
    }),
  ],
  adapter: cloudflare({
    imageService: 'compile',
    // Workers AI (kiểm duyệt review) chỉ chạy được qua kết nối remote. Mặc định tắt để build/dev
    // được khi chưa `wrangler login`; bật bằng: CF_REMOTE=1 npm run dev
    remoteBindings: process.env.CF_REMOTE === '1',
  }),
});
