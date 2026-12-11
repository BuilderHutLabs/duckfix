import qrcode from 'qrcode-generator';

/** "Kod QR": a link or text, a bank transfer (Polish standard) or a business card. */
export type QrKind = 'text' | 'pay' | 'card';

export interface PayData {
  name: string;
  account: string;
  /** "123,45" or "123.45" zł; empty = no amount. */
  amount: string;
  title: string;
  /** Optional, 10 digits. */
  nip: string;
}

export interface CardData {
  name: string;
  phone: string;
  email: string;
  org: string;
}

/** Polish letters written plainly: ą → a, Ł → L (bank apps read the transfer code reliably then). */
export function plain(s: string): string {
  return s.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** The transfer code keeps 20 signs of the recipient and 32 of the title: longer ones are not cut, they are refused. */
export const PAY_NAME_MAX = 20;
export const PAY_TITLE_MAX = 32;
/** Signs a recipient or title takes in the transfer code (Polish letters written plainly, "|" as "/"). */
export function payLength(v: string): number {
  return plain(v.trim()).length;
}

/**
 * What is wrong with a Polish account number (NRB), typed with or without spaces and "PL": 'digits' when
 * it is not 26 digits, 'sum' when its check digits do not match (IBAN modulo 97), null when it is right.
 */
export function accountProblem(v: string): 'digits' | 'sum' | null {
  const d = v.replace(/^\s*PL/i, '').replace(/[\s-]/g, '');
  if (!/^\d{26}$/.test(d)) return 'digits';
  // PL = 25 21; the check digits go to the end; the whole number mod 97 must be 1
  const n = d.slice(2) + '2521' + d.slice(0, 2);
  let rest = 0;
  for (const c of n) rest = (rest * 10 + Number(c)) % 97;
  return rest === 1 ? null : 'sum';
}

/** A Polish account number (NRB): 26 digits with right check digits; null when not. */
export function normalizeAccount(v: string): string | null {
  return accountProblem(v) === null ? v.replace(/^\s*PL/i, '').replace(/[\s-]/g, '') : null;
}

/** Amount in grosze, up to 9 999,99 zł (6 digits); 0 for empty; null when wrong. */
function grosze(v: string): number | null {
  const t = v.replace(/\s/g, '').replace(',', '.');
  if (!t) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const g = Math.round(Number(t) * 100);
  return g <= 999_999 ? g : null;
}

/**
 * The transfer code of the Polish banks (ZBP): nine fields split by "|" — NIP, country, account,
 * amount in grosze (6 digits), name (20 signs), title (32 signs) and three spare ones. Null when a
 * field is wrong or missing.
 */
export function payPayload(d: PayData): string | null {
  const account = normalizeAccount(d.account);
  const amount = grosze(d.amount);
  const nip = d.nip.replace(/[\s-]/g, '');
  const name = plain(d.name.trim());
  const title = plain(d.title.trim()).replace(/\|/g, '/');
  if (!account || amount === null || !name || (nip && !/^\d{10}$/.test(nip))) return null;
  if (name.length > PAY_NAME_MAX || title.length > PAY_TITLE_MAX) return null;
  return [nip, 'PL', account, String(amount).padStart(6, '0'), name.replace(/\|/g, '/'), title, '', '', ''].join('|');
}

/**
 * A phone as typed: "+48 22 123 45 67", "(22) 123-45-67", with an extension "wew. 89" / "w. 89" / "ext 89" / "x89" / ",89".
 * The main number and the extension are kept apart (digits only, "+" in front); null when it is not a phone.
 */
export function parsePhone(v: string): { main: string; ext: string } | null {
  const t = v.trim();
  if (!t) return { main: '', ext: '' };
  const m = /^(.*?)(?:\s*(?:[,;]|wew\.?|w\.|ext\.?|x|#)\s*(\d{1,6}))?\s*$/i.exec(t)!;
  const head = m[1].trim();
  if (!/^\+?[\d\s().\/-]+$/.test(head)) return null;
  const main = (head.startsWith('+') ? '+' : '') + head.replace(/\D/g, '');
  const digits = main.replace('+', '').length;
  return digits >= 3 && digits <= 15 ? { main, ext: m[2] ?? '' } : null;
}

/**
 * A business card (vCard 3.0); null without a name, without both phone and e-mail, or with a phone that is
 * not one. An extension goes after a comma (a pause): phones dial the main number, then the extension.
 */
export function cardPayload(d: CardData): string | null {
  const name = d.name.trim();
  const tel = parsePhone(d.phone);
  if (!tel) return null;
  const phone = tel.main ? tel.main + (tel.ext ? `,${tel.ext}` : '') : '';
  const email = d.email.trim();
  if (!name || (!phone && !email)) return null;
  const parts = name.split(/\s+/);
  const last = parts.length > 1 ? parts.pop()! : '';
  const esc = (v: string) => v.replace(/([\\;,])/g, '\\$1');
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${esc(last)};${esc(parts.join(' '))};;;`,
    `FN:${esc(name)}`,
    ...(d.org.trim() ? [`ORG:${esc(d.org.trim())}`] : []),
    ...(phone ? [`TEL:${phone}`] : []),
    ...(email ? [`EMAIL:${email}`] : []),
    'END:VCARD',
  ].join('\n');
}

/** UTF-8 bytes of a text as one character each (the QR library reads a byte per character). */
export function utf8Binary(s: string): string {
  return Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join('');
}

/** The code's modules, row by row (true = dark); medium error correction, size chosen to fit. */
export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, 'M');
  q.addData(utf8Binary(text), 'Byte');
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}
