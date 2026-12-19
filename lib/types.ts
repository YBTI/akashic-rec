export const TARGETS = ['神様', '聖霊様', '御心', '先生'] as const;
export type Target = (typeof TARGETS)[number];

export type BlockType = 'p' | 'h2' | 'h3' | 'q' | 'img';
export type Block =
  | { t: 'p' | 'h2' | 'h3' | 'q'; text: string }
  | { t: 'img'; path: string; cap?: string };

export type Turn = { role: 'user' | 'assistant'; content: string; display?: string };

export const BLOCK_LABELS: Record<Exclude<BlockType, 'img'>, string> = {
  p: '本文',
  h2: '大見出し',
  h3: '小見出し',
  q: '質問(Q)',
};

export const MAX_QUESTIONS = 8;

export function isTarget(v: unknown): v is Target {
  return typeof v === 'string' && (TARGETS as readonly string[]).includes(v);
}

export function normBlocks(raw: unknown): Block[] {
  const out: Block[] = [];
  if (Array.isArray(raw)) {
    for (const b of raw) {
      if (!b || typeof b !== 'object') continue;
      const o = b as Record<string, unknown>;
      if (o.t === 'img' && typeof o.path === 'string') out.push({ t: 'img', path: o.path, cap: String(o.cap ?? '') });
      else if (o.t === 'p' || o.t === 'h2' || o.t === 'h3' || o.t === 'q') out.push({ t: o.t, text: String(o.text ?? '') });
    }
  }
  return out.length ? out : [{ t: 'p', text: '' }];
}

export function imageUrl(path: string) {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/images/${path}`;
}

export function formatDate(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
}

export const VISIBILITIES = ['public', 'members', 'followers'] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: '全体公開',
  members: 'ログインした人のみ',
  followers: 'フォロワーのみ',
};
export function isVisibility(v: unknown): v is Visibility {
  return typeof v === 'string' && (VISIBILITIES as readonly string[]).includes(v);
}

export type FollowState = 'none' | 'pending' | 'approved';

/** 関連ジャンル:メインジャンル以外のジャンルだけを、決まった順で返す */
export function normRelated(raw: unknown, main: string): Target[] {
  const set = new Set(Array.isArray(raw) ? raw : []);
  return TARGETS.filter((t) => t !== main && set.has(t));
}

export const MAX_KEYWORDS = 8;
/** キーワード:前後の空白・記号を除き、重複をなくして最大8つ(各20文字まで) */
export function normKeywords(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[、,，\s]+/) : [];
  const out: string[] = [];
  for (const v of list) {
    const k = String(v ?? '').replace(/^[#＃]+/, '').trim().slice(0, 20);
    if (k && !out.includes(k)) out.push(k);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}
