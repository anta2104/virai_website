import { ImageResponse } from 'workers-og';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** Cache font trong bộ nhớ của isolate để không đọc lại mỗi request. */
const fontCache = new Map<string, ArrayBuffer>();

async function loadFont(env: Env, requestUrl: string, file: string): Promise<ArrayBuffer | null> {
  const cached = fontCache.get(file);
  if (cached) return cached;

  const path = `/fonts/${file}`;
  const attempts: Array<() => Promise<Response>> = [
    () => env.ASSETS.fetch(new URL(path, requestUrl).toString()),
    () => fetch(new URL(path, requestUrl).toString()),
  ];

  for (const attempt of attempts) {
    try {
      const response = await attempt();
      if (response.ok) {
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength > 1000) {
          fontCache.set(file, buffer);
          return buffer;
        }
      }
    } catch {
      // thử cách tiếp theo
    }
  }
  console.error(`Không tải được font ${file} cho OG image`);
  return null;
}

export async function ogFonts(env: Env, requestUrl: string) {
  const [regular, semibold] = await Promise.all([
    loadFont(env, requestUrl, 'BeVietnamPro-Regular.ttf'),
    loadFont(env, requestUrl, 'BeVietnamPro-SemiBold.ttf'),
  ]);

  const fonts: Array<{ name: string; data: ArrayBuffer; weight: 400 | 600; style: 'normal' }> = [];
  if (regular) fonts.push({ name: 'Be Vietnam Pro', data: regular, weight: 400, style: 'normal' });
  if (semibold) fonts.push({ name: 'Be Vietnam Pro', data: semibold, weight: 600, style: 'normal' });
  return fonts;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface SiteOgInput {
  title: string;
  subtitle: string;
  brand: string;
}

export function siteOgHtml(input: SiteOgInput): string {
  // Bảng màu thương hiệu (xem global.css)
  const colors = { bg: '#1a1714', heading: '#f8f3e9', muted: '#cfc3aa', accent: '#e4644a' };
  return `<div style="display:flex;flex-direction:column;width:${OG_WIDTH}px;height:${OG_HEIGHT}px;background:${colors.bg};padding:96px;justify-content:center;font-family:'Be Vietnam Pro';">
  <div style="display:flex;font-size:28px;color:${colors.accent};font-weight:600;letter-spacing:2px;">${escapeHtml(input.brand.toUpperCase())}</div>
  <div style="display:flex;font-size:76px;font-weight:600;color:${colors.heading};margin-top:24px;line-height:1.15;">${escapeHtml(input.title)}</div>
  <div style="display:flex;font-size:34px;color:${colors.muted};margin-top:28px;line-height:1.4;">${escapeHtml(input.subtitle)}</div>
</div>`;
}

/** PNG nhỏ nhất được coi là hợp lệ — nhỏ hơn mức này coi như render lỗi. */
const MIN_VALID_PNG_BYTES = 1000;

/**
 * Sinh ảnh PNG từ HTML.
 *
 * Đọc hết body thay vì trả stream: nếu satori/resvg lỗi giữa đường (ví dụ ảnh
 * nhúng bị hỏng) thì stream chỉ đơn giản kết thúc rỗng, phía gọi sẽ không biết.
 * Trả `null` khi render lỗi để phía gọi có phương án dự phòng.
 */
export async function renderOg(
  html: string,
  fonts: Awaited<ReturnType<typeof ogFonts>>,
): Promise<Uint8Array | null> {
  try {
    const response = new ImageResponse(html, {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      format: 'png',
      fonts: fonts as never,
    });
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength < MIN_VALID_PNG_BYTES) {
      console.error(`Sinh OG image ra ${buffer.byteLength} byte — coi như lỗi`);
      return null;
    }
    return new Uint8Array(buffer);
  } catch (error) {
    console.error('Sinh OG image lỗi:', error);
    return null;
  }
}

/** Đóng gói PNG thành Response kèm header cache. */
export function ogResponse(png: Uint8Array, maxAge = 86400, sMaxAge = 2592000): Response {
  return new Response(png as unknown as BodyInit, {
    status: 200,
    headers: {
      'content-type': 'image/png',
      'content-length': String(png.byteLength),
      'cache-control': `public, max-age=${maxAge}, s-maxage=${sMaxAge}`,
    },
  });
}
