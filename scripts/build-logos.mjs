/**
 * Gắn logo đã tải (scripts/fetch-logos.mjs) vào cơ sở.
 * Dùng: node scripts/build-logos.mjs <thư mục PNG đã soát> <thư mục tải thô có index.json> <số migration> [thêm cột: 1]
 * - chép <host>.png vào public/logos/
 * - ghi data/logos.json (host → nguồn ảnh) để truy được ảnh lấy từ đâu
 * - sinh migration UPDATE centers SET logo = ... theo id
 * data/logo-sites.json: website tìm được cho thương hiệu không có website trong danh sách gốc.
 * data/logo-exclude.json: host bị loại sau khi soát bằng mắt (ảnh không phải logo của cơ sở).
 * data/logo-dark.json: logo chữ trắng, file đặt tên <host>.dark.png để giao diện lót nền tối.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toRows } from './build-seed.mjs';
import { hostOf } from './fetch-logos.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);
const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
const safe = (host) => host.replace(/[^a-z0-9.-]/g, '');

const [pngDir, rawDir, number, addColumn] = process.argv.slice(2);
if (!pngDir || !rawDir || !/^\d{4}$/.test(number ?? '')) throw new Error('Dùng: build-logos.mjs <png> <raw> <số migration> [1]');

const items = read(join(root, 'data/centers.json'), []);
const sites = read(join(root, 'data/logo-sites.json'), []);
const exclude = new Set(read(join(root, 'data/logo-exclude.json'), []));
const dark = new Set(read(join(root, 'data/logo-dark.json'), []));
const fileOf = (host) => `${safe(host)}${dark.has(host) ? '.dark' : ''}.png`;
const index = new Map(read(join(rawDir, 'index.json'), []).map((entry) => [entry.host, entry]));
const siteOf = new Map(sites.filter((s) => s.host).map((s) => [`${s.category}|${s.city}|${s.brand}`, s.host]));

mkdirSync(join(root, 'public/logos'), { recursive: true });
const used = {};
const byHost = new Map();
for (const item of items) {
  const host = hostOf(item) || siteOf.get(`${item.category}|${item.city}|${item.brand}`) || '';
  const entry = index.get(host);
  if (!host || exclude.has(host) || !entry?.file || !existsSync(join(pngDir, `${host}.png`))) continue;
  const { rows } = toRows([item]);
  if (rows.length === 0) continue;
  if (!used[host]) {
    copyFileSync(join(pngDir, `${host}.png`), join(root, 'public/logos', fileOf(host)));
    used[host] = { image: entry.image, page: entry.page, kind: entry.kind, found: hostOf(item) ? 'danh sách gốc' : 'tìm theo tên' };
    byHost.set(host, []);
  }
  byHost.get(host).push(rows[0].id);
}

writeFileSync(join(root, 'data/logos.json'), JSON.stringify(Object.fromEntries(Object.entries(used).sort()), null, 1) + '\n');
const statements = [];
if (addColumn === '1') statements.push("ALTER TABLE `centers` ADD `logo` text DEFAULT '' NOT NULL;");
let count = 0;
for (const [host, ids] of [...byHost].sort()) {
  count += ids.length;
  statements.push(`UPDATE \`centers\` SET \`logo\` = ${quote(`/logos/${fileOf(host)}`)} WHERE \`id\` IN (${ids.map(quote).join(',')});`);
}
const file = join(root, `migrations/${number}_logo_trung_tam.sql`);
writeFileSync(file, `-- Sinh bởi scripts/build-logos.mjs. Không sửa tay.\n${statements.join('\n--> statement-breakpoint\n')}\n`);
console.log(`logo: ${byHost.size} file, gắn cho ${count} cơ sở → ${file}`);
