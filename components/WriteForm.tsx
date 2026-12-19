'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { TARGETS, normRelated, type Target } from '@/lib/types';
import GenrePicker from './GenrePicker';

export default function WriteForm() {
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState<Target>(TARGETS[0]);
  const [related, setRelated] = useState<Target[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function start(mode: 'interview' | 'text') {
    if (!title.trim()) { setErr('タイトルを入力してください。'); return; }
    setBusy(true); setErr('');
    const supabase = createClient();
    const { data, error } = await supabase
      .from('posts')
      .insert({ title: title.trim(), target, related_targets: normRelated(related, target), mode, blocks: [{ t: 'p', text: '' }] })
      .select('id')
      .single();
    if (error || !data) { setBusy(false); setErr('記録を作成できませんでした。'); return; }
    if (mode === 'interview') {
      await supabase.from('interviews').insert({ post_id: data.id, turns: [] });
      router.push(`/interview/${data.id}`);
    } else {
      router.push(`/editor/${data.id}`);
    }
  }

  return (
    <div className="page">
      <h1>新しい記録を始める</h1>
      <p className="sub">記録のタイトルとジャンルを決めましょう。どちらもあとから変更できます。</p>
      <label className="f" htmlFor="w-title">タイトル</label>
      <input className="in" id="w-title" maxLength={80} aria-describedby="w-title-hint" placeholder="例:受験に落ちた日に聞いた御言葉" value={title} onChange={(e) => setTitle(e.target.value)} />
      <p className="hint" id="w-title-hint">いちばん伝えたい出来事を、具体的な言葉で入れてください。インタビューでは、このタイトルの出来事について質問します。</p>
      <GenrePicker idPrefix="w" target={target} related={related} onTarget={setTarget} onRelated={setRelated} />
      <p className="err" role="alert">{err}</p>
      <div className="choices">
        <button className="choice" disabled={busy} onClick={() => start('interview')}>
          <strong>インタビューで書く</strong>
          <span>AIの質問に答えていくと、記事の下書きができあがります。テキストでも音声でも答えられます。</span>
        </button>
        <button className="choice" disabled={busy} onClick={() => start('text')}>
          <strong>自分で書く</strong>
          <span>最初から自分の言葉で自由に書きます。</span>
        </button>
      </div>
    </div>
  );
}
