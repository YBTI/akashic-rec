'use client';
import { TARGETS, normRelated, type Target } from '@/lib/types';

/** メインジャンル(1つ)と関連ジャンル(任意・複数)を選ぶ */
export default function GenrePicker({ idPrefix, target, related, onTarget, onRelated }: {
  idPrefix: string;
  target: Target;
  related: Target[];
  onTarget: (t: Target) => void;
  onRelated: (r: Target[]) => void;
}) {
  const others = TARGETS.filter((t) => t !== target);
  return (
    <>
      <label className="f" htmlFor={`${idPrefix}-target`}>メインジャンル</label>
      <select className="sel" id={`${idPrefix}-target`} value={target}
        onChange={(e) => { const t = e.target.value as Target; onTarget(t); onRelated(normRelated(related, t)); }}>
        {TARGETS.map((t) => <option key={t}>{t}</option>)}
      </select>
      <fieldset className="gpick">
        <legend className="f">関連ジャンル(任意・いくつでも)</legend>
        <div className="gpick-row">
          {others.map((t) => (
            <label key={t} className="gchk">
              <input type="checkbox" checked={related.includes(t)}
                onChange={(e) => onRelated(normRelated(e.target.checked ? [...related, t] : related.filter((r) => r !== t), target))} />
              {t}
            </label>
          ))}
        </div>
        <p className="hint">記録マップでは、メインジャンルの姿の中に記録が刻まれ、関連ジャンルの姿ともつながります。</p>
      </fieldset>
    </>
  );
}
