import type { APIRoute } from 'astro';
import { ogFonts, ogResponse, renderOg, siteOgHtml } from '../lib/og';
import { site } from '../lib/site';
import { env } from '../lib/env';

/** Ảnh chia sẻ mặc định của site. */
export const GET: APIRoute = async ({ request }) => {
  const fonts = await ogFonts(env, request.url);

  const png = await renderOg(
    siteOgHtml({
      brand: site.name,
      title: 'Người ấy từng yêu ra sao?',
      subtitle: 'Tra điểm uy tín và review người yêu cũ, có kiểm duyệt miệt thị và chỉ trích quá đà.',
    }),
    fonts,
  );

  if (!png) {
    return new Response('Không sinh được ảnh', { status: 500 });
  }

  return ogResponse(png, 86400, 604800);
};
