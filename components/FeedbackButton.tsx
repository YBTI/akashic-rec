'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const CATEGORIES = ['不具合', '改善', 'その他'] as const;
type Category = (typeof CATEGORIES)[number];
const MAX = 2000;

/** テスト期間用:どのページからでも不具合・改善要望を送れるボタン */
export default function FeedbackButton() {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [category, setCategory] = useState<Category>('不具合');
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    const onClose = () => { if (state === 'done') { setMessage(''); setState('idle'); } };
    d.addEventListener('close', onClose);
    return () => d.removeEventListener('close', onClose);
  }, [state]);

  const open = () => { if (state === 'error') setState('idle'); dialogRef.current?.showModal(); };
  const close = () => dialogRef.current?.close();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = message.trim();
    if (!text || state === 'sending') return;
    setState('sending');
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('feedback').insert({
      user_id: user?.id ?? null,
      category,
      message: text.slice(0, MAX),
      page: (pathname + window.location.search).slice(0, 500),
      user_agent: navigator.userAgent.slice(0, 500),
    });
    setState(error ? 'error' : 'done');
  }

  return (
    <>
      <button type="button" className="btn sm ghost" onClick={open}>フィードバック</button>
      <dialog ref={dialogRef} className="fbk" aria-labelledby="fbk-title" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        {state === 'done' ? (
          <div className="fbk-body">
            <h2 id="fbk-title">ありがとうございます</h2>
            <p className="fbk-note">いただいた内容は改善に役立てます。</p>
            <div className="fbk-actions"><button type="button" className="btn dark" onClick={close}>閉じる</button></div>
          </div>
        ) : (
          <form className="fbk-body" onSubmit={submit}>
            <h2 id="fbk-title">フィードバックを送る</h2>
            <p className="fbk-note">テスト中です。不具合や「こうだったらいいのに」を気軽にお寄せください。今開いているページの情報も一緒に送られます。</p>
            <div className="fbk-cats" role="radiogroup" aria-label="種類">
              {CATEGORIES.map((c) => (
                <label key={c} className="chip" aria-current={category === c}>
                  <input className="sr" type="radio" name="fbk-cat" value={c} checked={category === c} onChange={() => setCategory(c)} />
                  {c}
                </label>
              ))}
            </div>
            <label className="sr" htmlFor="fbk-msg">内容</label>
            <textarea
              id="fbk-msg"
              className="fbk-text"
              rows={6}
              maxLength={MAX}
              required
              placeholder={category === '不具合' ? '何をしたときに、どうなったか(例:記事化ボタンを押したらエラーが出た)' : '気づいたことを自由にどうぞ'}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <div className="fbk-count">{message.length} / {MAX}</div>
            {state === 'error' && <p className="fbk-err" role="alert">送信できませんでした。時間をおいてもう一度お試しください。</p>}
            <div className="fbk-actions">
              <button type="button" className="btn ghost" onClick={close}>やめる</button>
              <button type="submit" className="btn primary" disabled={!message.trim() || state === 'sending'}>
                {state === 'sending' ? '送信中…' : '送信する'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
