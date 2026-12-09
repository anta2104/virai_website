/**
 * Tải logo của các cơ sở có website (hoặc email theo tên miền riêng) trong data/centers.json.
 * Dùng: node scripts/fetch-logos.mjs <thư mục tải thô> [danh sách host bổ sung .json]
 * Kết quả: <thư mục>/<host>.<đuôi> và <thư mục>/index.json (host → nguồn ảnh).
 * Ảnh thô KHÔNG đưa thẳng lên web: bước sau đổi hết sang PNG (bỏ SVG vì SVG chứa được script).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fixWebsite } from './build-seed.mjs';

const FREE_MAIL = /^(gmail|yahoo|hotmail|outlook|icloud|live|ymail|googlemail)\./i;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';

export function hostOf(item) {
  const raw = String(item.website ?? '').trim();
  const site = fixWebsite(raw);
  if (site) return new URL(site).host.replace(/^www\./, '').toLowerCase();
  const mail = raw.match(/[\w.+-]+@([a-z0-9.-]+\.[a-z]{2,})/i);
  if (mail && !FREE_MAIL.test(mail[1])) return mail[1].toLowerCase();
  return '';
}

const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i')) ?? [])[1] ?? '';

function candidates(html, base) {
  const out = [];
  const push = (kind, href) => {
    if (!href || href.startsWith('data:')) return;
    try { out.push({ kind, url: new URL(href.replace(/&amp;/g, '&'), base).href }); } catch {}
  };
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const src = attr(tag, 'src') || attr(tag, 'data-src') || attr(tag, 'data-lazy-src');
    // Bỏ biểu tượng mạng xã hội (ví dụ "logolinkedin.png") — không phải logo của cơ sở
    if (/facebook|linkedin|youtube|zalo|tiktok|instagram|twitter|messenger|google-?play|app-?store/i.test(src)) continue;
    if (/logo/i.test(attr(tag, 'class') + attr(tag, 'id') + attr(tag, 'alt') + src)) push('img-logo', src);
  }
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of links) if (/apple-touch-icon/i.test(attr(tag, 'rel'))) push('touch-icon', attr(tag, 'href'));
  for (const tag of links) if (/^(shortcut )?icon$/i.test(attr(tag, 'rel'))) push('icon', attr(tag, 'href'));
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) if (/og:image$/i.test(attr(tag, 'property'))) push('og-image', attr(tag, 'content'));
  push('favicon', '/favicon.ico');
  return out.slice(0, 8);
}

async function get(url, ms = Number(process.env.LOGO_TIMEOUT_MS) || 12000) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };

async function one(host, dir) {
  let page;
  for (const origin of [`https://${host}`, `https://www.${host}`, `http://${host}`]) {
    try { page = await get(origin); break; } catch {}
  }
  if (!page) return { host, error: 'không mở được trang' };
  const html = (await page.text()).slice(0, 600_000);
  for (const cand of candidates(html, page.url)) {
    try {
      const res = await get(cand.url);
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      const ext = EXT[type] ?? (cand.url.match(/\.(png|jpe?g|webp|gif|ico)(\?|$)/i)?.[1] ?? '').toLowerCase().replace('jpeg', 'jpg');
      if (!ext || type.includes('svg') || type.includes('html')) continue;
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length < 400 || bytes.length > 3_000_000) continue;
      const file = `${host}.${cand.kind}.${ext}`;
      writeFileSync(join(dir, file), bytes);
      return { host, file, kind: cand.kind, image: cand.url, page: page.url };
    } catch {}
  }
  return { host, error: 'không thấy ảnh dùng được', page: page.url };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) throw new Error('thiếu thư mục đích');
  mkdirSync(dir, { recursive: true });
  const items = JSON.parse(readFileSync(new URL('../data/centers.json', import.meta.url), 'utf8'));
  // ONLY_EXTRA=1: chỉ tải các host trong file bổ sung (không tải lại toàn bộ)
  const hosts = new Set(process.env.ONLY_EXTRA ? [] : items.map(hostOf).filter(Boolean));
  if (process.argv[3]) for (const h of JSON.parse(readFileSync(process.argv[3], 'utf8'))) hosts.add(h);
  const queue = [...hosts];
  const results = [];
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (queue.length) { results.push(await one(queue.pop(), dir)); }
  }));
  results.sort((a, b) => a.host.localeCompare(b.host));
  writeFileSync(join(dir, 'index.json'), JSON.stringify(results, null, 1));
  const ok = results.filter((r) => r.file);
  const kinds = {};
  for (const r of ok) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
  console.log(`host: ${results.length}, có ảnh: ${ok.length}`, kinds);
}
