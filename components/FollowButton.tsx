'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { FollowState } from '@/lib/types';

type Props = {
  authorId: string;
  /** null = 未ログイン */
  uid: string | null;
  initial: FollowState;
  /** 未ログイン時にログイン後戻ってくるページ */
  next: string;
};

/** 承認制フォロー:申請 → 投稿者が承認するとフォロワーになる */
export default function FollowButton({ authorId, uid, initial, next }: Props) {
  const router = useRouter();
  const [state, setState] = useState<FollowState>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (!uid) return <Link className="btn sm" href={`/login?next=${encodeURIComponent(next)}`}>ログインしてフォロー申請</Link>;
  if (uid === authorId) return null;

  async function request() {
    setBusy(true); setErr('');
    const { error } = await createClient().from('follows').insert({ follower_id: uid, followee_id: authorId });
    setBusy(false);
    if (error) { setErr('申請できませんでした。'); return; }
    setState('pending');
  }

  async function cancel() {
    const msg = state === 'approved' ? 'フォローを解除しますか?フォロワー限定の記事は読めなくなります。' : 'フォロー申請を取り消しますか?';
    if (!window.confirm(msg)) return;
    setBusy(true); setErr('');
    const { error } = await createClient().from('follows').delete().eq('follower_id', uid).eq('followee_id', authorId);
    setBusy(false);
    if (error) { setErr('操作できませんでした。'); return; }
    setState('none');
    router.refresh();
  }

  return (
    <span className="follow">
      {state === 'none' && <button className="btn sm" onClick={request} disabled={busy}>フォロー申請</button>}
      {state === 'pending' && <button className="btn sm ghost" onClick={cancel} disabled={busy}>承認待ち(取り消す)</button>}
      {state === 'approved' && <button className="btn sm ghost" onClick={cancel} disabled={busy}>フォロー中</button>}
      {err && <span className="err" role="alert">{err}</span>}
    </span>
  );
}
