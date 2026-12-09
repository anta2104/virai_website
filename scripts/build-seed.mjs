/**
 * Dựng migration nạp danh sách cơ sở từ data/centers.json.
 *
 *   node scripts/build-seed.mjs <số migration> [tên]
 *   ví dụ: node scripts/build-seed.mjs 0016 seed_trung_tam
 *   chỉ một ngành: ONLY_CATEGORY=luyen-thi node scripts/build-seed.mjs 0021 seed_luyen_thi
 *
 * Mỗi dòng của data/centers.json phải có `sourceUrl`: chỉ nạp dữ liệu có nguồn.
 * `id` và `slug` tính từ nội dung (băm) nên chạy lại cho cùng kết quả, và
 * `INSERT OR IGNORE` bỏ qua cơ sở đã có — an toàn khi nạp bổ sung về sau.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CATEGORIES = new Set(['lai-xe', 'tieng-anh', 'day-nghe', 'luyen-thi']);
const CITIES = new Set(['ho-chi-minh', 'ha-noi', 'da-nang', 'hai-phong']);
const ROWS_PER_STATEMENT = 40;

/** Phải khớp với textKey() trong src/lib/centers.ts */
export function textKey(raw) {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ACRONYMS = new Set([
  'GDNN', 'GDTX', 'TNHH', 'MTV', 'TW', 'TP', 'HCM', 'CP', 'THPT', 'ĐH', 'CĐ', 'GTVT', 'IELTS', 'TOEIC', 'TOEFL',
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
]);

/** Có nguyên âm hay không, tính cả nguyên âm có dấu (tách dấu bằng NFD; Đ không phải nguyên âm). */
const hasVowel = (word) => /[AEIOUY]/i.test(word.normalize('NFD'));

/**
 * Tên viết toàn chữ hoa trong nguồn → viết hoa chữ đầu mỗi từ, cho dễ đọc.
 * "TRUNG TÂM GDNN-GDTX QUẬN 11" → "Trung Tâm GDNN-GDTX Quận 11". Tên không phải toàn chữ hoa thì giữ nguyên.
 */
export function calmCaps(name) {
  const letters = name.replace(/[^\p{L}]/gu, '');
  if (letters.length < 8 || letters !== letters.toLocaleUpperCase('vi')) return name;
  return name.replace(/[\p{L}]+/gu, (word) =>
    // Từ không có nguyên âm (TTDN, SHLX, ĐT, XD) gần như chắc chắn là chữ viết tắt
    ACRONYMS.has(word) || !hasVowel(word)
      ? word
      : word === 'VÀ'
        ? 'và'
        : word.charAt(0) + word.slice(1).toLocaleLowerCase('vi'),
  );
}

/** Số điện thoại Việt Nam bị mất số 0 đầu khi nguồn lưu dạng số. */
export function fixPhone(raw) {
  const phone = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return /^[1-9]\d{8}$/.test(phone) ? `0${phone}` : phone;
}

/** Chỉ nhận website thật; nguồn đôi khi điền email vào ô này. */
export function fixWebsite(raw) {
  const value = String(raw ?? '').trim();
  if (!value || /[@\s]/.test(value)) return '';
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return /^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(url) ? url.slice(0, 200) : '';
}

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;

export function toRows(items) {
  const rows = [];
  const skipped = [];
  const seen = new Set();
  for (const item of items) {
    const brand = calmCaps(clean(item.brand, 160));
    const address = clean(item.address, 240);
    const reason = !brand || brand.length < 3
      ? 'thiếu tên'
      : !address || address.length < 6
        ? 'thiếu địa chỉ'
        : !CATEGORIES.has(item.category)
          ? 'sai ngành'
          : !CITIES.has(item.city)
            ? 'sai thành phố'
            : !/^https?:\/\//.test(item.sourceUrl ?? '')
              ? 'thiếu nguồn'
              : null;
    if (reason) {
      skipped.push({ brand, reason });
      continue;
    }
    const brandKey = textKey(brand);
    const addressKey = textKey(address);
    const identity = `${brandKey}|${addressKey}|${item.category}`;
    if (seen.has(identity)) {
      skipped.push({ brand, reason: 'trùng' });
      continue;
    }
    seen.add(identity);
    const hash = createHash('sha256').update(identity).digest('hex');
    const district = clean(item.district, 60);
    const stem = textKey(`${brand} ${district || item.city}`).replace(/ /g, '-').slice(0, 70).replace(/-+$/, '');
    const website = fixWebsite(item.website);
    rows.push({
      id: `seed-${hash.slice(0, 20)}`,
      slug: `${stem || 'trung-tam'}-${hash.slice(20, 26)}`,
      brand,
      brandKey,
      branchName: clean(item.branchName, 80),
      category: item.category,
      city: item.city,
      district,
      ward: clean(item.ward, 60),
      address,
      addressKey,
      phone: clean(fixPhone(item.phone), 40),
      website,
      // Số không kèm cơ quan cấp (vd số quyết định thành lập) thì không trình bày như giấy phép
      licenseNumber: clean(item.licenseIssuer, 120) ? clean(item.licenseNumber, 80) : '',
      licenseIssuer: clean(item.licenseIssuer, 120),
      licenseDate: /^\d{4}-\d{2}-\d{2}$/.test(item.licenseDate ?? '') ? item.licenseDate : '',
      licenseClasses: clean(item.licenseClasses, 300),
      sourceUrl: clean(item.sourceUrl, 400),
      sourceTitle: clean(item.sourceTitle, 200),
      sourceFetchedAt: /^\d{4}-\d{2}-\d{2}$/.test(item.fetchedAt ?? '') ? item.fetchedAt : '',
    });
  }
  return { rows, skipped };
}

const COLUMNS = [
  ['id', 'id'], ['slug', 'slug'], ['brand', 'brand'], ['brand_key', 'brandKey'], ['branch_name', 'branchName'],
  ['category', 'category'], ['city', 'city'], ['district', 'district'], ['ward', 'ward'], ['address', 'address'],
  ['address_key', 'addressKey'], ['phone', 'phone'], ['website', 'website'], ['license_number', 'licenseNumber'],
  ['license_issuer', 'licenseIssuer'], ['license_date', 'licenseDate'], ['license_classes', 'licenseClasses'],
  ['source_url', 'sourceUrl'], ['source_title', 'sourceTitle'], ['source_fetched_at', 'sourceFetchedAt'],
];

export function toSql(rows) {
  const statements = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_STATEMENT) {
    const values = rows
      .slice(i, i + ROWS_PER_STATEMENT)
      .map((row) => `(${COLUMNS.map(([, key]) => quote(row[key])).join(',')},'seed','active')`)
      .join(',\n');
    statements.push(
      `INSERT OR IGNORE INTO \`centers\` (${COLUMNS.map(([column]) => `\`${column}\``).join(',')},\`origin\`,\`status\`) VALUES\n${values};`,
    );
  }
  return statements.join('\n--> statement-breakpoint\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [number, name = 'seed_trung_tam'] = process.argv.slice(2);
  if (!/^\d{4}$/.test(number ?? '')) {
    console.error('Cần số migration 4 chữ số, ví dụ: node scripts/build-seed.mjs 0016');
    process.exit(1);
  }
  // ONLY_CATEGORY=luyen-thi: chỉ ghi một ngành (nạp bổ sung, không lặp lại cả danh sách cũ)
  // ONLY_CITY=da-nang,hai-phong: chỉ ghi các thành phố này
  const only = process.env.ONLY_CATEGORY;
  const onlyCities = process.env.ONLY_CITY ? process.env.ONLY_CITY.split(',') : null;
  const items = JSON.parse(readFileSync(new URL('../data/centers.json', import.meta.url), 'utf8')).filter(
    (item) => (!only || item.category === only) && (!onlyCities || onlyCities.includes(item.city)),
  );
  const { rows, skipped } = toRows(items);
  const file = new URL(`../migrations/${number}_${name}.sql`, import.meta.url);
  writeFileSync(file, `-- Sinh bởi scripts/build-seed.mjs từ data/centers.json. Không sửa tay.\n${toSql(rows)}`);
  const by = {};
  for (const row of rows) by[`${row.category}/${row.city}`] = (by[`${row.category}/${row.city}`] ?? 0) + 1;
  console.log(`Đã ghi ${rows.length} cơ sở vào ${fileURLToPath(file)}`);
  console.log(by);
  if (skipped.length) console.log(`Bỏ qua ${skipped.length} dòng:`, skipped.slice(0, 20));
}
