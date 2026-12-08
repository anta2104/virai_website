import type { APIRoute } from 'astro';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '../lib/db';
import { centers } from '../lib/db/schema';
import { env } from '../lib/env';
import { CATEGORY_KEYS, CITY_KEYS, centerPath } from '../lib/centers';
import { site } from '../lib/site';

export const prerender = false;

/** Giới hạn của giao thức sitemap là 50.000 URL mỗi file. */
const MAX_URLS = 45_000;

export const GET: APIRoute = async () => {
  const paths = ['/', '/trung-tam', '/quy-tac', '/dieu-khoan', '/bao-mat'];
  for (const category of CATEGORY_KEYS) {
    paths.push(`/trung-tam?nganh=${category}`);
    for (const city of CITY_KEYS) paths.push(`/trung-tam?nganh=${category}&amp;tp=${city}`);
  }
  const rows = await getDb(env.DB)
    .select({ slug: centers.slug, updatedAt: centers.updatedAt })
    .from(centers)
    .where(eq(centers.status, 'active'))
    .orderBy(desc(centers.reviewCount))
    .limit(MAX_URLS);

  const urls = [
    ...paths.map((path) => `<url><loc>${site.url}${path}</loc></url>`),
    ...rows.map(
      (row) =>
        `<url><loc>${site.url}${centerPath(row.slug)}</loc><lastmod>${new Date(row.updatedAt * 1000).toISOString().slice(0, 10)}</lastmod></url>`,
    ),
  ];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
  );
};
