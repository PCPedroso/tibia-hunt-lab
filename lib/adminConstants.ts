export const ROOT_ADMIN_EMAILS = [
  'pclpedroso@gmail.com',
  'pclpmarketing@gmail.com',
] as const;

const EMAIL_DOC_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const norm = normalizeEmail(email);
  return norm.length >= 3 && norm.length <= 254 && EMAIL_DOC_REGEX.test(norm);
}

export function isRootAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const norm = normalizeEmail(email);
  return (ROOT_ADMIN_EMAILS as readonly string[]).includes(norm);
}
