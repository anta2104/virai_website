/**
 * Chạy sau `astro build`.
 *
 * Adapter Cloudflare chỉ export `fetch`, không export `scheduled`, nên Cron Trigger
 * không gọi được gì. Ta bọc entry của Astro bằng một entry nhỏ có thêm `scheduled`,
 * handler này gọi thẳng vào route /api/queue/run trong cùng Worker (hàng đợi AI
 * và thư báo review mới).
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SERVER_DIR = path.resolve('dist/server');
const CONFIG_PATH = path.join(SERVER_DIR, 'wrangler.json');
const WRAPPER_NAME = 'cron-entry.mjs';

const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
const astroEntry = config.main;
if (!astroEntry) throw new Error('Không tìm thấy "main" trong dist/server/wrangler.json');

if (astroEntry !== WRAPPER_NAME) {
  const wrapper = `// Tự sinh bởi scripts/postbuild.mjs — đừng sửa tay.
import astroWorker from './${astroEntry}';

export default {
  fetch: astroWorker.fetch,

  /** Cron Trigger: chấm các bài đang chờ AI, rồi gửi thư cho người theo dõi. */
  async scheduled(event, env, ctx) {
    // Request nội bộ, không ra khỏi Worker. Khoá khớp với src/pages/api/queue/run.ts
    const secret = env.QUEUE_SECRET || env.SESSION_SECRET || '';
    const request = new Request('https://cron.internal/api/queue/run', {
      headers: { authorization: 'Bearer ' + secret },
    });
    const task = astroWorker
      .fetch(request, env, ctx)
      .then((response) => response.text())
      .then((body) => console.log('[cron] hàng đợi AI:', body))
      .catch((error) => console.error('[cron] lỗi:', error));
    ctx.waitUntil(task);
  },
};
`;
  await writeFile(path.join(SERVER_DIR, WRAPPER_NAME), wrapper, 'utf8');
  config.main = WRAPPER_NAME;
}

await writeFile(CONFIG_PATH, JSON.stringify(config), 'utf8');
console.log(`[postbuild] main=${config.main}`);
