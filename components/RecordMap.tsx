'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import ArticleBody from './ArticleBody';
import Inline from './Inline';
import { mountRecordMap, type MapApi, type MapPost } from './map/engine';
import { normBlocks, type Block } from '@/lib/types';

const GENRE_NAMES: Record<string, string> = { god: '神様', spirit: '聖霊様', will: '御心', teacher: '先生' };

/** トップページ:記録マップと縦書きカードの一覧(切り替え) */
export default function RecordMap({ posts }: { posts: MapPost[] }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<MapApi | null>(null);
  const [reading, setReading] = useState<MapPost | null>(null);

  useEffect(() => {
    if (!rootRef.current) return;
    const api = mountRecordMap(rootRef.current, posts, (p) => setReading(p));
    apiRef.current = api;
    return () => { api.destroy(); apiRef.current = null; };
  }, [posts]);

  return (
    <div className="rmap" ref={rootRef}>
      <div className="rm-bar">
        <div className="seg" role="group" aria-label="表示の切り替え">
          <button type="button" data-r="vMap" aria-pressed="true">マップ</button>
          <button type="button" data-r="vList" aria-pressed="false">一覧</button>
        </div>
        <label className="rm-search">
          <span className="sr">記録を探す</span>
          <input data-r="q" type="search" placeholder="タイトル・キーワード・名前で探す" autoComplete="off" />
        </label>
      </div>
      <nav className="chips rm-chips" data-r="chips" aria-label="ジャンルで絞り込む" />
      <div className="rm-stage">
        <section className="rm-map" data-r="map" aria-label="記録マップ">
          <svg data-r="svg" role="img" aria-label="神様・聖霊様・御心・先生の記録が点と線でつながり、それぞれの姿を形づくるマップ">
            <g data-r="world" />
          </svg>
          <p className="rm-hint" data-r="hint">ピンチやホイールで拡大・縮小、ドラッグで移動。点に触れると記録が開きます。</p>
          {posts.length === 0 && (
            <div className="rm-empty">
              <p>まだ記録がありません。最初の証を刻みましょう。</p>
              <Link className="btn primary" href="/write">記録を始める</Link>
            </div>
          )}
          <div className="rm-ctrl">
            <button type="button" data-r="zin" aria-label="拡大">＋</button>
            <button type="button" data-r="zout" aria-label="縮小">－</button>
            <button type="button" data-r="zfit" className="fit">全体</button>
          </div>
          <aside className="rm-sheet" data-r="sheet" hidden aria-live="polite">
            <button className="rm-x" type="button" data-r="close" aria-label="閉じる">✕</button>
            <div className="rm-tags" data-r="sTags" />
            <h2 data-r="sTitle" />
            <p className="rm-meta" data-r="sMeta" />
            <p className="rm-kw" data-r="sKw" />
            <button className="btn primary sm rm-read" type="button" data-r="sRead">この記録を読む</button>
            <h3>キーワードでつながっている記録</h3>
            <ul className="rm-rels" data-r="sRels" />
          </aside>
        </section>
        <section className="rm-list" data-r="list" hidden aria-label="記録の一覧">
          <p className="rm-head" data-r="lHead" />
          <div className="kgrid" data-r="cards" />
        </section>
      </div>
      {reading && (
        <Reader
          post={reading}
          onClose={() => setReading(null)}
          onMap={() => { const id = reading.id; setReading(null); apiRef.current?.showOnMap(id); }}
          onAuthor={() => { const p = reading; setReading(null); apiRef.current?.setAuthor(p.authorId, p.author); }}
        />
      )}
    </div>
  );
}

/** 読む画面:本文を横書きで読む(公開範囲は Supabase の閲覧ルールがそのまま効く) */
function Reader({ post, onClose, onMap, onAuthor }: { post: MapPost; onClose: () => void; onMap: () => void; onAuthor: () => void }) {
  const [show, setShow] = useState(false);
  const [body, setBody] = useState<{ lead: string; blocks: Block[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<Element | null>(null);
  const closeCb = useRef(onClose);
  closeCb.current = onClose;

  useEffect(() => {
    backRef.current = document.activeElement;
    requestAnimationFrame(() => setShow(true));
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCb.current(); };
    addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      (backRef.current as HTMLElement | null)?.focus?.();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setBody(null); setFailed(false);
    createClient().from('posts').select('lead, blocks').eq('id', post.id).maybeSingle().then(({ data, error }) => {
      if (!alive) return;
      if (error || !data) setFailed(true);
      else setBody({ lead: data.lead ?? '', blocks: normBlocks(data.blocks) });
    });
    return () => { alive = false; };
  }, [post.id]);

  return (
    <div className={`reader${show ? ' show' : ''}`} role="dialog" aria-modal="true" aria-labelledby="reader-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rbox">
        <header className="rhead">
          <h2 id="reader-title">{post.title}</h2>
          <button ref={closeRef} className="rm-x" type="button" onClick={onClose} aria-label="閉じる">✕</button>
        </header>
        <div className="rbody">
          <div className="rm-tags">
            <span className="tag" style={{ ['--c' as string]: `var(--${post.g})` }}>{GENRE_NAMES[post.g]}</span>
            {post.rel.map((r) => <span key={r} className="tag rel" style={{ ['--c' as string]: `var(--${r})` }}>関連:{GENRE_NAMES[r]}</span>)}
          </div>
          <p className="rm-meta">
            <button className="who" type="button" onClick={onAuthor} aria-label={`${post.author}さんの記録だけを表示`}>{post.author}</button>
            ・{new Date(post.date).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
          {post.kws.length > 0 && <p className="rm-kw">{post.kws.map((k) => '#' + k).join('  ')}</p>}
          <div className="rtext">
            {failed ? <p className="note">本文を読み込めませんでした。</p>
              : !body ? <p className="note">読み込み中…</p>
              : (
                <>
                  {body.lead && <p className="lead"><Inline text={body.lead} /></p>}
                  <ArticleBody blocks={body.blocks} />
                </>
              )}
          </div>
          <div className="rfoot">
            <button className="btn ghost sm" type="button" onClick={onMap}>マップでこの記録を見る</button>
            <Link className="btn dark sm" href={`/posts/${post.id}`}>記事ページを開く</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
