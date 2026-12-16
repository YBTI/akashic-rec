import Link from 'next/link';
import { redirect } from 'next/navigation';
import DeletePostButton from '@/components/DeletePostButton';
import ProfileForm from '@/components/ProfileForm';
import FollowManager, { type FollowPerson } from '@/components/FollowManager';
import { createClient } from '@/lib/supabase/server';
import { VISIBILITY_LABELS, formatDate, isVisibility } from '@/lib/types';

export const metadata = { title: 'マイページ' };

export default async function MePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/me');
  const [{ data: profile }, { data: posts }, { data: fws }, { data: fwg }] = await Promise.all([
    supabase.from('profiles').select('display_name, avatar_url').eq('id', user.id).maybeSingle(),
    supabase.from('posts').select('id, title, target, mode, status, visibility, updated_at, published_at').eq('author_id', user.id).order('updated_at', { ascending: false }),
    supabase.from('follows').select('follower_id, status, p:profiles!follows_follower_id_fkey(display_name, avatar_url)').eq('followee_id', user.id).order('created_at', { ascending: false }),
    supabase.from('follows').select('followee_id, status, p:profiles!follows_followee_id_fkey(display_name, avatar_url)').eq('follower_id', user.id).order('created_at', { ascending: false }),
  ]);
  const person = (id: string, status: string, p: any): FollowPerson => ({
    id, status: status === 'approved' ? 'approved' : 'pending', name: p?.display_name ?? null, avatar: p?.avatar_url ?? null,
  });
  const followers = (fws ?? []).map((f: any) => person(f.follower_id, f.status, f.p));
  const following = (fwg ?? []).map((f: any) => person(f.followee_id, f.status, f.p));
  const drafts = (posts ?? []).filter((p) => p.status === 'draft');
  const published = (posts ?? []).filter((p) => p.status === 'published');

  return (
    <div className="page">
      <h1>マイページ</h1>
      <p className="sub">{profile?.display_name || '表示名が未設定です'}</p>

      <h2 className="sec-h">プロフィール</h2>
      <ProfileForm
        userId={user.id}
        initialName={profile?.display_name ?? ''}
        showingPhoto={!!profile?.avatar_url}
        googlePhoto={(user.user_metadata?.avatar_url as string | undefined) ?? null}
      />

      <h2 className="sec-h"><span className="dot blink" aria-hidden="true" />記録中の下書き</h2>
      {drafts.length ? drafts.map((d) => (
        <div className="row" key={d.id}>
          <div className="t"><strong>{d.title || '無題の下書き'}</strong><span>{d.target} / {formatDate(d.updated_at)}</span></div>
          <Link className="btn ghost sm" href={d.mode === 'interview' ? `/interview/${d.id}` : `/editor/${d.id}`}>続ける</Link>
          <DeletePostButton id={d.id} small />
        </div>
      )) : <p className="note">記録途中の下書きはありません。</p>}

      <h2 className="sec-h"><span className="dot" aria-hidden="true" />刻まれた記録</h2>
      {published.length ? published.map((p) => (
        <div className="row" key={p.id}>
          <div className="t"><Link href={`/posts/${p.id}`}><strong>{p.title}</strong></Link><span>{p.target} / {isVisibility(p.visibility) ? VISIBILITY_LABELS[p.visibility] : '全体公開'} / {formatDate(p.published_at)}</span></div>
          <Link className="btn ghost sm" href={`/editor/${p.id}`}>編集</Link>
        </div>
      )) : <p className="note">まだ公開した記録はありません。</p>}

      <h2 className="sec-h">フォロー</h2>
      <FollowManager uid={user.id} followers={followers} following={following} />

      <div style={{ marginTop: 28, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Link className="btn primary" href="/write">新しい記録を始める</Link>
        <form action="/auth/signout" method="post"><button className="btn ghost">ログアウト</button></form>
      </div>
    </div>
  );
}
