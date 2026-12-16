'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type Props = { userId: string; initialName: string; showingPhoto: boolean; googlePhoto: string | null };
const MAX = 20;

/** 公開ページに出る表示名(仮名可)と写真の表示を本人が決める */
export default function ProfileForm({ userId, initialName, showingPhoto, googlePhoto }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [photo, setPhoto] = useState(showingPhoto);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState('saving');
    const supabase = createClient();
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: name.trim().slice(0, MAX) || null, avatar_url: photo ? googlePhoto : null })
      .eq('id', userId);
    if (error) { setState('error'); return; }
    setState('saved');
    router.refresh();
  }

  return (
    <form className="pf" onSubmit={save}>
      <label className="f" htmlFor="pf-name">表示名(ニックネーム可)</label>
      <input
        className="in"
        id="pf-name"
        maxLength={MAX}
        placeholder="例:ひかり"
        aria-describedby="pf-hint"
        value={name}
        onChange={(e) => { setName(e.target.value); setState('idle'); }}
      />
      <p className="hint" id="pf-hint">公開した記録に、書いた人として表示されます。本名である必要はありません。空欄にすると「名前非公開のユーザー」と表示されます。</p>
      {googlePhoto && (
        <label className="pf-check">
          <input type="checkbox" checked={photo} onChange={(e) => { setPhoto(e.target.checked); setState('idle'); }} />
          Googleアカウントの写真を表示する
        </label>
      )}
      <div className="pf-actions">
        <button className="btn dark sm" disabled={state === 'saving'}>{state === 'saving' ? '保存中…' : '保存する'}</button>
        <span role="status" className={state === 'error' ? 'err' : 'note'}>
          {state === 'saved' ? '保存しました。' : state === 'error' ? '保存できませんでした。もう一度お試しください。' : ''}
        </span>
      </div>
    </form>
  );
}
