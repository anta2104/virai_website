/** Thông tin thương hiệu dùng chung — đổi ở đây là đổi toàn site. */
export const site = {
  name: 'Virai',
  shortName: 'Virai',
  tagline: 'Review người yêu cũ, có kiểm duyệt',
  description:
    'Chia sẻ trải nghiệm về người yêu cũ một cách văn minh: ẩn danh hoặc để tên, có AI phát hiện miệt thị và chỉ trích quá đà, kèm điểm uy tín cho từng hồ sơ.',
  url: 'https://virai.com.vn',
  locale: 'vi_VN',
  company: 'Công ty Virai',
  companyUrl: 'https://virai.com.vn',
  supportEmail: 'hotro@virai.com.vn',
  /** Email gửi đi qua Resend — domain phải được xác thực trên Resend */
  fromEmail: 'Virai <no-reply@virai.com.vn>',
} as const;

/** Đường dẫn công khai của một hồ sơ. */
export function profilePath(slug: string): string {
  return `/ho-so/${slug}`;
}
