'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export type FollowPerson = { id: string; name: string | null; avatar: string | null; status: 'pending' | 'approved' };
type Props = { uid: string; followers: FollowPerson[]; following: FollowPerson[] };

function Person({ p }: { p: FollowPerson }) {
  const name = p.name || '名前非公開のユーザー';
  return (
    <span className="fm-person">
      {p.avatar ? <img className="av" src={p.avatar} alt="" referrerPolicy="no-referrer" /> : <span className="av" aria-hidden="true">{name.charAt(0)}</span>}
      <strong>{name}</strong>
    </span>
  );
}

/** マイページ:フォロー申請の承認・フォロワー管理・フォロー中の管理 */
export default function FollowManager({ uid, followers, following }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');

  async function run(key: string, fn: () => PromiseLike<{ error: unknown }>, confirmMsg?: string) {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusy(key); setErr('');
    const { error } = await fn();
    setBusy(null);
    if (error) { setErr('操作できませんでした。もう一度お試しください。'); return; }
    router.refresh();
  }

  const supabase = createClient();
  const requests = followers.filter((f) => f.status === 'pending');
  const approved = followers.filter((f) => f.status === 'approved');
  const approve = (id: string) => run(`a-${id}`, () => supabase.from('follows').update({ status: 'approved' }).eq('follower_id', id).eq('followee_id', uid));
  const removeFollower = (id: string, msg: string) => run(`r-${id}`, () => supabase.from('follows').delete().eq('follower_id', id).eq('followee_id', uid), msg);
  const unfollow = (id: string, msg: string) => run(`u-${id}`, () => supabase.from('follows').delete().eq('follower_id', uid).eq('followee_id', id), msg);

  return (
    <div className="fm">
      <p className="err" role="alert">{err}</p>

      <h3>フォロー申請{requests.length > 0 && <span className="fm-count">{requests.length}</span>}</h3>
      {requests.length ? requests.map((p) => (
        <div className="row" key={p.id}>
          <div className="t"><Person p={p} /></div>
          <button className="btn primary sm" disabled={busy !== null} onClick={() => approve(p.id)}>承認</button>
          <button className="btn ghost sm" disabled={busy !== null} onClick={() => removeFollower(p.id, 'この申請を断りますか?相手には通知されません。')}>断る</button>
        </div>
      )) : <p className="note">届いている申請はありません。</p>}

      <h3>フォロワー({approved.length})</h3>
      {approved.length ? approved.map((p) => (
        <div className="row" key={p.id}>
          <div className="t"><Person p={p} /></div>
          <button className="btn ghost sm" disabled={busy !== null} onClick={() => removeFollower(p.id, 'このフォロワーを外しますか?フォロワー限定の記録は読めなくなります。相手には通知されません。')}>外す</button>
        </div>
      )) : <p className="note">まだフォロワーはいません。</p>}

      <h3>フォロー中({following.length})</h3>
      {following.length ? following.map((p) => (
        <div className="row" key={p.id}>
          <div className="t"><Person p={p} />{p.status === 'pending' && <span>承認待ち</span>}</div>
          <button className="btn ghost sm" disabled={busy !== null}
            onClick={() => unfollow(p.id, p.status === 'pending' ? 'フォロー申請を取り消しますか?' : 'フォローを解除しますか?')}>
            {p.status === 'pending' ? '取り消す' : '解除'}
          </button>
        </div>
      )) : <p className="note">フォローしている人はいません。記録のページからフォロー申請できます。</p>}
    </div>
  );
}
