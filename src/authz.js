// ログイン許可判定（純粋関数）。
// 社内ドメインのほか、個別に許可したアドレス（ホワイトリスト）も通す。
// ドメインだけでは Google アカウントを持てない取引先ドメインなどを扱えないため。

export const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

export const normalizeDomain = (value) =>
  normalizeEmail(value).replace(/^@/, '');

export const parseAllowlist = (value) =>
  String(value || '')
    .split(',')
    .map(normalizeEmail)
    .filter(Boolean);

/**
 * @param {string} email 判定するメールアドレス
 * @param {{ domain?: string, allowlist?: string[] | string }} options
 *   domain: 許可するドメイン（`@` 有無どちらでも可） / allowlist: 個別許可アドレス
 * @returns {boolean} 設定が空なら true（未設定時の従来挙動を保つ）
 */
export function isAllowedEmail(email, { domain, allowlist } = {}) {
  const normalized = normalizeEmail(email);
  const safeDomain = normalizeDomain(domain);
  const allowed = Array.isArray(allowlist) ? allowlist.map(normalizeEmail) : parseAllowlist(allowlist);

  if (!safeDomain && allowed.length === 0) return true;
  if (!normalized) return false;

  if (allowed.includes(normalized)) return true;
  if (safeDomain && normalized.endsWith(`@${safeDomain}`)) return true;
  return false;
}

/** 拒否メッセージ用の説明文（ドメインと個別許可の両方を示す） */
export function describePolicy({ domain, allowlist } = {}) {
  const safeDomain = normalizeDomain(domain);
  const allowed = Array.isArray(allowlist) ? allowlist.map(normalizeEmail) : parseAllowlist(allowlist);
  const parts = [];
  if (safeDomain) parts.push(`@${safeDomain} ドメイン`);
  if (allowed.length > 0) parts.push(`許可済みアカウント ${allowed.length}件`);
  return parts.join(' または ');
}
