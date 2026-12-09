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
      subtitle: 'Review của học viên về trung tâm lái xe, tiếng Anh, luyện thi, dạy nghề tại TP.HCM, Hà Nội, Đà Nẵng, Hải Phòng.',
    }),
    fonts,
  );

  if (!png) {
    return new Response('Không sinh được ảnh', { status: 500 });
  }

  return ogResponse(png, 86400, 604800);
};
