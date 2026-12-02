import { site } from './site';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendResult {
  ok: boolean;
  id?: string;
  error?: string;
}

/** Gửi email qua Resend REST API (không cần SDK, chạy được trên Workers). */
export async function sendEmail(env: Env, message: EmailMessage): Promise<SendResult> {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    return { ok: false, error: 'RESEND_API_KEY chưa được cấu hình' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: site.fromEmail,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });

    const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!response.ok) {
      return { ok: false, error: body.message ?? `Resend trả về ${response.status}` };
    }
    return { ok: true, id: body.id };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Bố cục email chung: bảng đơn giản, không phụ thuộc ảnh ngoài. */
function layout(options: { heading: string; body: string; ctaLabel?: string; ctaHref?: string; footerNote?: string }): string {
  const cta =
    options.ctaLabel && options.ctaHref
      ? `<tr><td style="padding:8px 0 4px;">
           <a href="${options.ctaHref}" style="display:inline-block;background:#5a36ea;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:600;font-size:15px;">${escapeHtml(options.ctaLabel)}</a>
         </td></tr>`
      : '';

  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f4f4f8;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#3a3a4e;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d9d9e3;border-radius:16px;">
    <tr><td style="padding:28px 28px 8px;">
      <p style="margin:0;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;color:#5a36ea;font-weight:600;">${escapeHtml(site.name)}</p>
      <h1 style="margin:12px 0 0;font-size:24px;line-height:1.3;color:#121221;font-weight:600;">${escapeHtml(options.heading)}</h1>
    </td></tr>
    <tr><td style="padding:8px 28px 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="font-size:15px;line-height:1.7;">${options.body}</td></tr>
        ${cta}
      </table>
    </td></tr>
    <tr><td style="padding:16px 28px 24px;border-top:1px solid #e9e9f0;font-size:12px;color:#6a6a80;">
      ${options.footerNote ? `<p style="margin:0 0 8px;">${options.footerNote}</p>` : ''}
      <p style="margin:0;">${escapeHtml(site.name)} — vận hành bởi ${escapeHtml(site.company)}.</p>
    </td></tr>
  </table>
</body></html>`;
}

/** Email chứa link đặt lại mật khẩu. */
export function passwordResetEmail(input: {
  userName: string;
  resetUrl: string;
  /** Link sống bao nhiêu phút, để nói rõ trong thư */
  minutesValid: number;
}): EmailMessage {
  const body = `
    <p style="margin:0 0 14px;">Chào ${escapeHtml(input.userName)},</p>
    <p style="margin:0 0 14px;">Có người vừa yêu cầu đặt lại mật khẩu cho tài khoản này. Nếu là bạn, bấm nút bên dưới để chọn mật khẩu mới.</p>
    <p style="margin:0 0 14px;">Link chỉ dùng được <strong>một lần</strong> và hết hạn sau ${input.minutesValid} phút.</p>
    <p style="margin:0 0 14px;">Nếu không phải bạn yêu cầu thì cứ bỏ qua thư này — mật khẩu hiện tại vẫn giữ nguyên, không có gì thay đổi.</p>
  `;

  return {
    to: '',
    subject: `Đặt lại mật khẩu ${site.name}`,
    html: layout({
      heading: 'Đặt lại mật khẩu',
      body,
      ctaLabel: 'Chọn mật khẩu mới',
      ctaHref: input.resetUrl,
      footerNote: 'Nút không bấm được? Dán đường dẫn này vào trình duyệt:<br>' + escapeHtml(input.resetUrl),
    }),
    text: [
      `Chào ${input.userName},`,
      '',
      'Có người vừa yêu cầu đặt lại mật khẩu cho tài khoản này. Nếu là bạn, mở link sau để chọn mật khẩu mới:',
      '',
      input.resetUrl,
      '',
      `Link chỉ dùng được một lần và hết hạn sau ${input.minutesValid} phút.`,
      'Nếu không phải bạn yêu cầu thì cứ bỏ qua thư này — mật khẩu hiện tại vẫn giữ nguyên.',
      '',
      `${site.name} — vận hành bởi ${site.company}.`,
    ].join('\n'),
  };
}

/** Email chứa mã OTP xác minh địa chỉ email. */
export function verificationCodeEmail(input: {
  userName: string;
  code: string;
  minutesValid: number;
}): EmailMessage {
  const body = `
    <p style="margin:0 0 14px;">Chào ${escapeHtml(input.userName)},</p>
    <p style="margin:0 0 14px;">Mã xác minh email của bạn là:</p>
    <p style="margin:0 0 14px;font-size:32px;font-weight:700;letter-spacing:8px;color:#121221;font-family:'Courier New',monospace;">${escapeHtml(input.code)}</p>
    <p style="margin:0 0 14px;">Mã hết hạn sau ${input.minutesValid} phút. Không chia sẻ mã này với ai.</p>
    <p style="margin:0 0 14px;">Nếu bạn không yêu cầu mã thì cứ bỏ qua thư này.</p>
  `;

  return {
    to: '',
    subject: `${input.code} là mã xác minh ${site.name}`,
    html: layout({ heading: 'Xác minh email', body }),
    text: [
      `Chào ${input.userName},`,
      '',
      `Mã xác minh email của bạn là: ${input.code}`,
      `Mã hết hạn sau ${input.minutesValid} phút. Không chia sẻ mã này với ai.`,
      'Nếu bạn không yêu cầu mã thì cứ bỏ qua thư này.',
      '',
      `${site.name} — vận hành bởi ${site.company}.`,
    ].join('\n'),
  };
}

/** Thư báo hồ sơ đang theo dõi có review mới. Không chép nội dung review vào thư. */
export function newReviewEmail(input: { userName: string; profileName: string; profileUrl: string }): EmailMessage {
  const body = `
    <p style="margin:0 0 14px;">Chào ${escapeHtml(input.userName)},</p>
    <p style="margin:0 0 14px;">Hồ sơ <strong>${escapeHtml(input.profileName)}</strong> mà bạn theo dõi vừa có một review mới được đăng.</p>
    <p style="margin:0 0 14px;">Review là trải nghiệm một phía của người viết. Bạn đọc với sự dè dặt nhé.</p>
  `;
  return {
    to: '',
    subject: `Hồ sơ ${input.profileName} có review mới`,
    html: layout({
      heading: 'Có review mới',
      body,
      ctaLabel: 'Xem hồ sơ',
      ctaHref: input.profileUrl,
      footerNote: 'Bạn nhận thư này vì đang theo dõi hồ sơ. Bỏ theo dõi ở trang Tài khoản → Hồ sơ theo dõi.',
    }),
    text: [
      `Chào ${input.userName},`,
      '',
      `Hồ sơ ${input.profileName} mà bạn theo dõi vừa có một review mới được đăng.`,
      `Xem tại: ${input.profileUrl}`,
      '',
      'Bỏ theo dõi ở trang Tài khoản → Hồ sơ theo dõi.',
      `${site.name} — vận hành bởi ${site.company}.`,
    ].join('\n'),
  };
}
