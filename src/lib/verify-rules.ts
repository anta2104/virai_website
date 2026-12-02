/**
 * Luật thuần cho việc xác minh email — tách riêng để test được.
 */

/**
 * Tên miền email dùng một lần phổ biến. Danh sách ngắn, chỉ chặn loại lộ liễu
 * nhất; không thay được việc theo dõi lạm dụng ở khu quản trị.
 */
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'sharklasers.com',
  '10minutemail.com',
  '10minutemail.net',
  'tempmail.com',
  'temp-mail.org',
  'tempmailo.com',
  'yopmail.com',
  'throwawaymail.com',
  'trashmail.com',
  'getnada.com',
  'maildrop.cc',
  'dispostable.com',
  'fakeinbox.com',
  'mohmal.com',
  'emailondeck.com',
  'mintemail.com',
  'tmpmail.org',
  'tmpmail.net',
  'moakt.com',
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@').pop() ?? '';
  return DISPOSABLE_DOMAINS.has(domain);
}

/** "nguyen.minh@gmail.com" → "ng•••••••@gmail.com" */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const shown = local.slice(0, 2);
  return `${shown}${'•'.repeat(Math.max(3, local.length - shown.length))}@${domain}`;
}
