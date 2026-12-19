import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import ArticleBody, { Toc } from '@/components/ArticleBody';
import Inline from '@/components/Inline';
import DeletePostButton from '@/components/DeletePostButton';
import FollowButton from '@/components/FollowButton';
import { createClient } from '@/lib/supabase/server';
import { VISIBILITY_LABELS, formatDate, imageUrl, isVisibility, normBlocks, normKeywords, normRelated, type FollowState, type Visibility } from '@/lib/types';

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const uid = user?.id ?? null;
  if (!UUID.test(id)) return { post: null, uid, supabase };
  const { data } = await supabase
    .from('posts')
    .select('id, title, target, related_targets, keywords, lead, blocks, cover_path, toc, mode, status, visibility, author_id, published_at, author:profiles(display_name, avatar_url)')
    .eq('id', id)
    .maybeSingle();
  return { post: data as any, uid, supabase };
}

type Supa = Awaited<ReturnType<typeof createClient>>;

async function followState(supabase: Supa, uid: string | null, authorId: string): Promise<FollowState> {
  if (!uid || uid === authorId) return 'none';
  const { data } = await supabase.from('follows').select('status').eq('follower_id', uid).eq('followee_id', authorId).maybeSingle();
  return data?.status === 'approved' ? 'approved' : data?.status === 'pending' ? 'pending' : 'none';
}

/** 読む権限のない限定記事を開いたときの案内(タイトル・本文は出さない) */
async function Gate({ id, uid, supabase }: { id: string; uid: string | null; supabase: Supa }) {
  if (!UUID.test(id)) notFound();
  const { data } = await supabase.rpc('post_gate', { pid: id });
  const g = (Array.isArray(data) ? data[0] : data) as { visibility: string; author_id: string; author_name: string | null } | undefined;
  if (!g || !isVisibility(g.visibility) || g.visibility === 'public') notFound();
  const name = g.author_name || '名前非公開のユーザー';
  const next = `/posts/${id}`;
  const state = await followState(supabase, uid, g.author_id);
  return (
    <div className="gate">
      <span className="badge">{VISIBILITY_LABELS[g.visibility]}</span>
      {g.visibility === 'members' || !uid ? (
        <>
          <h1>この記録はログインした人だけが読めます</h1>
          <p className="sub">{g.visibility === 'followers' ? `${name}さんのフォロワー限定の記録です。ログインしてフォロー申請をしてください。` : 'ログインすると読むことができます。'}</p>
          <Link className="btn primary" href={`/login?next=${encodeURIComponent(next)}`}>ログインする</Link>
        </>
      ) : (
        <>
          <h1>{name}さんのフォロワー限定の記録です</h1>
          <p className="sub">
            {state === 'pending'
              ? 'フォロー申請中です。承認されると読めるようになります。'
              : 'フォロー申請をして、承認されると読めるようになります。'}
          </p>
          <FollowButton authorId={g.author_id} uid={uid} initial={state} next={next} />
        </>
      )}
    </div>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { post } = await load(id);
  if (!post) return { title: '限定公開の記録', robots: { index: false } };
  const limited = post.visibility !== 'public' || post.status !== 'published';
  return {
    title: post.title,
    robots: limited ? { index: false } : undefined,
    description: post.lead || undefined,
    openGraph: post.cover_path ? { images: [imageUrl(post.cover_path)] } : undefined,
  };
}

export default async function PostPage({ params }: Props) {
  const { id } = await params;
  const { post, uid, supabase } = await load(id);
  if (!post) return <Gate id={id} uid={uid} supabase={supabase} />;
  const mine = uid === post.author_id;
  if (post.status !== 'published' && !mine) notFound();
  const blocks = normBlocks(post.blocks);
  const name = post.author?.display_name || '名前非公開のユーザー';
  const vis: Visibility = isVisibility(post.visibility) ? post.visibility : 'public';
  const follow = mine ? 'none' : await followState(supabase, uid, post.author_id);

  return (
    <article className="art">
      {post.cover_path && <figure className="cover"><img src={imageUrl(post.cover_path)} alt="" /></figure>}
      <div className="meta">
        <span className="tag">{post.target}</span>
        {normRelated(post.related_targets, post.target).map((t) => <span key={t} className="tag rel">関連:{t}</span>)}
        {post.mode === 'interview' && <span className="badge">インタビューで作成</span>}
        {post.status !== 'published' && <span className="badge">下書き</span>}
        {vis !== 'public' && <span className="badge">{VISIBILITY_LABELS[vis]}</span>}
      </div>
      <h1>{post.title}</h1>
      <div className="meta">
        {post.author?.avatar_url ? <img className="av" src={post.author.avatar_url} alt="" referrerPolicy="no-referrer" /> : <span className="av" aria-hidden="true">{name.charAt(0)}</span>}
        <strong style={{ color: 'var(--ink)' }}>{name}</strong>
        <span>{formatDate(post.published_at)}</span>
        {!mine && uid && <FollowButton authorId={post.author_id} uid={uid} initial={follow} next={`/posts/${post.id}`} />}
      </div>
      {normKeywords(post.keywords).length > 0 && <p className="kws">{normKeywords(post.keywords).map((k) => '#' + k).join('  ')}</p>}
      {post.lead && <p className="lead"><Inline text={post.lead} /></p>}
      {post.toc && <Toc blocks={blocks} />}
      <ArticleBody blocks={blocks} />
      <div className="art-foot">
        <Link className="btn dark" href="/write">私も記録する</Link>
        {mine && (
          <>
            <Link className="btn ghost" href={`/editor/${post.id}`}>編集</Link>
            <DeletePostButton id={post.id} />
          </>
        )}
      </div>
    </article>
  );
}
