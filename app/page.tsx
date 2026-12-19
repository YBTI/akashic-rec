import Link from 'next/link';
import RecordMap from '@/components/RecordMap';
import { TARGET_TO_GENRE } from '@/components/map/geometry';
import type { MapPost } from '@/components/map/engine';
import { createClient } from '@/lib/supabase/server';
import { normKeywords, normRelated } from '@/lib/types';

// 記録マップに載せる記録の上限(新しい順)
const MAP_LIMIT = 2000;

type Row = {
  id: string; title: string; target: string; related_targets: string[] | null; keywords: string[] | null;
  published_at: string | null; author_id: string; author: { display_name: string | null } | null;
};

export default async function Home() {
  const supabase = await createClient();
  // 公開範囲(ログインした人のみ・フォロワーのみ)は Supabase の閲覧ルールで、見られる記録だけが返る
  const { data, error } = await supabase
    .from('posts')
    .select('id, title, target, related_targets, keywords, published_at, author_id, author:profiles(display_name)')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(MAP_LIMIT);
  const posts: MapPost[] = ((data ?? []) as unknown as Row[])
    .filter((r) => TARGET_TO_GENRE[r.target])
    .map((r) => ({
      id: r.id,
      title: r.title || '(無題)',
      g: TARGET_TO_GENRE[r.target],
      rel: normRelated(r.related_targets, r.target).map((t) => TARGET_TO_GENRE[t]),
      kws: normKeywords(r.keywords),
      author: r.author?.display_name || '名前非公開のユーザー',
      authorId: r.author_id,
      date: r.published_at ?? '',
    }));

  return (
    <>
      <section className="hero">
        <h1 className="tagline">あの人がいた証を、<br />ここに刻む。</h1>
        <p className="intro">Akashic REC(アカシックレコード)は、あなたを救ってくれた存在との経験を、インタビュー形式で記録して残す場所です。</p>
      </section>
      {error ? <p className="note">記録を読み込めませんでした。時間をおいて再読み込みしてください。</p> : <RecordMap posts={posts} />}
      <Link className="btn primary fab" href="/write">書く</Link>
    </>
  );
}
