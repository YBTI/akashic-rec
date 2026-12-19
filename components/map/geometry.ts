// 記録マップの姿(神様・聖霊様・御心の道・先生)と、記録を置く「姿の目」を作る
import { Delaunay, extent, polygonArea, polygonContains } from 'd3';
import SHAPES from './shapes.json';

export type Pt = [number, number];
export type GenreId = 'god' | 'spirit' | 'will' | 'teacher';
type Seg = [Pt, Pt];
type SegIndex = { m: Map<number, Seg[]>; C: number };
export type Slot = { x: number; y: number; kind: 0 | 1 | 2; pri: number };
export type Edge = [number, number] & { detail?: boolean };
export type Level = { s: number; slots: Slot[]; tris: { v: [number, number, number]; m: number; b: number }[]; edges: Edge[] };
export type Genre = {
  id: GenreId; name: string; color: string;
  polys: Pt[][]; lines: Pt[][]; edgePts: Pt[]; hub: Pt;
  bbox: [[number, number], [number, number]];
  segIdx: SegIndex; polyIdx: SegIndex[]; lineIdx: SegIndex;
  levels: Level[];
};

export const W = 1000, H = 1660;
export const HALO = SHAPES.god.halo as [number, number, number];

// 御心:先生の頭の上で一点に収束し、神様・聖霊様のほうへラッパのように広がる一本道
export const ROAD = { top: 592, bot: 1042, halfTop: 150, cx: 500 };
const roadHalf = (f: number) => ROAD.halfTop * Math.pow(1 - f, 1.35);

export function makeRng(n: number) {
  let sd = n;
  return () => {
    sd = (sd + 0x6d2b79f5) | 0;
    let t = Math.imul(sd ^ (sd >>> 15), 1 | sd);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (n: number) => ((Math.sin(n * 12.9898) * 43758.5453) % 1 + 1) % 1;

function smooth(pts: Pt[], per: number): Pt[] {
  const n = pts.length, out: Pt[] = [];
  const at = (i: number) => pts[(i + n) % n];
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      const c = (k: 0 | 1) => .5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  return out;
}

function roadShape(): { polys: Pt[][]; lines: Pt[][] } {
  const { top, bot, cx, halfTop } = ROAD, R = makeRng(5), N = 9, steps = 24;
  const Y = (f: number) => top + (bot - top) * f;
  const right: Pt[] = [], left: Pt[] = [];
  for (let i = 0; i <= steps; i++) { const f = i / steps; right.push([cx + roadHalf(f), Y(f)]); left.push([cx - roadHalf(f), Y(f)]); }
  // 上の端:光が立ちのぼるように、長さの違う炎の舌を並べる
  const crown: Pt[] = [];
  const bx = (u: number) => cx - halfTop + u * 2 * halfTop;
  for (let i = 0; i < N; i++) {
    const um = (i + .5) / N;
    const len = 30 + 42 * (1 - Math.abs(um - .5) * 2) + R() * 20;
    crown.push([bx(um) + (bx(um) - cx) * .12, top - len]);
    if (i < N - 1) crown.push([bx((i + 1) / N), top - 4 - R() * 8]);
  }
  const poly: Pt[] = [[cx - halfTop, top], ...crown, ...right, ...left.slice(0, -1).reverse().slice(0, -1)];
  const lines: Pt[][] = [];
  // 遠近感のある横の目地(先生に近いほど詰まる)
  for (let i = 1; i < 9; i++) { const f = 1 - Math.pow(.8, i * 1.15), h = roadHalf(f); lines.push([[cx - h, Y(f)], [cx + h, Y(f)]]); }
  // 中央線と左右の車線(すべて先端の一点に集まる)
  lines.push([[cx, top - 30], [cx, bot]]);
  for (const r of [-.5, .5]) { const l: Pt[] = []; for (let i = 0; i <= steps; i++) { const f = i / steps; l.push([cx + r * roadHalf(f), Y(f)]); } lines.push(l); }
  return { polys: [poly], lines };
}

function distSeg(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
// 線分を格子に振り分けて、近くの線分だけを調べる
function segIndex(segs: Seg[], C = 24): SegIndex {
  const m = new Map<number, Seg[]>();
  for (const sg of segs) {
    const [a, b] = sg;
    for (let x = Math.floor(Math.min(a[0], b[0]) / C); x <= Math.floor(Math.max(a[0], b[0]) / C); x++)
      for (let y = Math.floor(Math.min(a[1], b[1]) / C); y <= Math.floor(Math.max(a[1], b[1]) / C); y++) {
        const k = x * 4096 + y; const list = m.get(k); if (list) list.push(sg); else m.set(k, [sg]);
      }
  }
  return { m, C };
}
function within(p: Pt, { m, C }: SegIndex, thr: number) {
  const r = Math.ceil(thr / C), cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C);
  for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++)
    for (const [a, b] of m.get(x * 4096 + y) || []) if (distSeg(p, a, b) < thr) return true;
  return false;
}
const inside = (g: Genre, p: Pt) => g.polys.some((poly) => polygonContains(poly, p));
const near = (g: Genre, p: Pt, s: number) => inside(g, p) || within(p, g.segIdx, s * .3);
function walk(path: Pt[], closed: boolean, s: number, push: (p: Pt) => void) {
  let carry = 0;
  const n = closed ? path.length : path.length - 1;
  for (let i = 0; i < n; i++) {
    const a = path[i], b = path[(i + 1) % path.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = carry;
    while (d < len) { push([a[0] + (b[0] - a[0]) * d / len, a[1] + (b[1] - a[1]) * d / len]); d += s; }
    carry = d - len;
  }
}
function sample(g: Genre, s: number, R: () => number) {
  const out: { x: number; y: number; kind: 0 | 1 | 2 }[] = [], C = s * .55, cells = new Map<number, { x: number; y: number }[]>();
  const key = (x: number, y: number) => x * 4096 + y;
  const far = (p: Pt, min: number) => {
    const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C);
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++)
      for (const q of cells.get(key(x, y)) || []) if (Math.hypot(q.x - p[0], q.y - p[1]) < min) return false;
    return true;
  };
  const add = (p: Pt, kind: 0 | 1 | 2) => {
    const o = { x: p[0], y: p[1], kind }; out.push(o);
    const k = key(Math.floor(p[0] / C), Math.floor(p[1] / C)); const list = cells.get(k); if (list) list.push(o); else cells.set(k, [o]);
  };
  // 輪郭
  g.polys.forEach((poly, i) => walk(poly, true, s * .72, (p) => {
    if (g.polys.some((o, j) => j !== i && polygonContains(o, p) && !within(p, g.polyIdx[j], s * .3))) return;
    if (far(p, s * .5)) add(p, 0);
  }));
  // 内側の線(道の目地・鞄など)と、参考画像の濃淡の境目(フード・衣のひだ・髪・顔など)
  g.lines.forEach((l) => walk(l, false, s * .78, (p) => { if (inside(g, p) && !within(p, g.segIdx, s * .4) && far(p, s * .55)) add(p, 1); }));
  for (const p of g.edgePts) if (inside(g, p) && !within(p, g.segIdx, s * .45) && far(p, s * .62)) add(p, 1);
  // 内側をうめる点
  const [[x0, x1], [y0, y1]] = g.bbox;
  let row = 0;
  for (let y = y0 + s / 2; y < y1; y += s * .87, row++) for (let x = x0 + (row % 2 ? s / 2 : 0); x < x1; x += s) {
    const p: Pt = [x + (R() - .5) * s * .35, y + (R() - .5) * s * .35];
    if (inside(g, p) && !within(p, g.segIdx, s * .5) && !within(p, g.lineIdx, s * .48) && far(p, s * .55)) add(p, 2);
  }
  return out;
}

const BASE_RES: Record<GenreId, number> = { god: 620, spirit: 620, will: 380, teacher: 620 };

/** 姿の目を作る。L が1増えるごとに目の数は倍になる(記録が目より多くなったら細かくする) */
export function level(g: Genre, L: number): Level {
  if (g.levels[L]) return g.levels[L];
  const target = BASE_RES[g.id] * 2 ** L;
  const area = g.polys.reduce((a, p) => a + Math.abs(polygonArea(p)), 0);
  let s = Math.sqrt(area / target);
  let best: { s: number; pts: ReturnType<typeof sample> } | null = null;
  for (let i = 0; i < 6; i++) {
    const pts = sample(g, s, makeRng(7 + L));
    if (!best || Math.abs(pts.length - target) < Math.abs(best.pts.length - target)) best = { s, pts };
    if (Math.abs(pts.length - target) < target * .02) break;
    s *= Math.pow(pts.length / target, .5);
  }
  const R = makeRng(99 + L);
  const slots: Slot[] = best!.pts
    .map((p) => ({ ...p, pri: p.kind === 0 ? R() * .55 : p.kind === 1 ? .12 + R() * .55 : .38 + R() * .62 }))
    .sort((a, b) => a.pri - b.pri);
  // 姿の目どうしを三角形でつなぐ(形の外にはみ出す三角形は使わない)
  const pts: Pt[] = slots.map((p) => [p.x, p.y]);
  const t = Delaunay.from(pts).triangles;
  s = best!.s;
  const tris: Level['tris'] = [], seen = new Set<number>(), edges: Edge[] = [];
  const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  for (let i = 0; i < t.length; i += 3) {
    const ia = t[i], ib = t[i + 1], ic = t[i + 2], a = pts[ia], b = pts[ib], c = pts[ic];
    if (Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1])) > s * 2.1) continue;
    if (!near(g, [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], s) || !near(g, mid(a, b), s) || !near(g, mid(b, c), s) || !near(g, mid(c, a), s)) continue;
    tris.push({ v: [ia, ib, ic], m: Math.max(ia, ib, ic), b: Math.floor(hash(ia * 7 + ib * 13 + ic * 31) * 5) });
    for (const [u, v] of [[ia, ib], [ib, ic], [ic, ia]]) {
      const k = u < v ? u * 1e5 + v : v * 1e5 + u;
      if (seen.has(k)) continue;
      seen.add(k);
      const e = [u, v] as Edge;
      // 輪郭どうし・内側の線どうしを結ぶ短い線は、姿の筋として少し明るく描く
      e.detail = slots[u].kind === slots[v].kind && slots[u].kind < 2 && Math.hypot(pts[u][0] - pts[v][0], pts[u][1] - pts[v][1]) < s * 1.05;
      edges.push(e);
    }
  }
  return (g.levels[L] = { s, slots, tris, edges });
}

type ShapeDef = { box: number[]; ring: number[][]; edges: number[][]; hub: number[]; sharp?: boolean; lines?: number[][][] };
const placeXY = (pts: number[][], b: number[]): Pt[] => pts.map(([u, v]) => [b[0] + u * b[2], b[1] + v * b[3]]);

export function buildGenres(): Genre[] {
  const defs: { id: GenreId; name: string }[] = [
    { id: 'god', name: '神様' }, { id: 'spirit', name: '聖霊様' }, { id: 'will', name: '御心' }, { id: 'teacher', name: '先生' },
  ];
  return defs.map(({ id, name }) => {
    let polys: Pt[][], lines: Pt[][], edgePts: Pt[] = [], hub: Pt;
    if (id === 'will') { ({ polys, lines } = roadShape()); hub = [500, 800]; }
    else {
      const S = (SHAPES as unknown as Record<string, ShapeDef>)[id];
      polys = [placeXY(S.sharp ? S.ring : smooth(S.ring as Pt[], 3), S.box)];
      lines = (S.lines || []).map((l) => placeXY(l, S.box));
      edgePts = placeXY(S.edges, S.box);
      hub = [S.hub[0], S.hub[1]];
    }
    const all = polys.flat();
    const ring = (poly: Pt[]) => poly.map((a, i): Seg => [a, poly[(i + 1) % poly.length]]);
    return {
      id, name, color: `var(--${id})`, polys, lines, edgePts, hub,
      bbox: [extent(all, (p) => p[0]) as [number, number], extent(all, (p) => p[1]) as [number, number]],
      segIdx: segIndex(polys.flatMap(ring)),
      polyIdx: polys.map((poly) => segIndex(ring(poly))),
      lineIdx: segIndex(lines.flatMap((l) => l.slice(1).map((b, i): Seg => [l[i], b]))),
      levels: [],
    };
  });
}

export const TARGET_TO_GENRE: Record<string, GenreId> = { '神様': 'god', '聖霊様': 'spirit', '御心': 'will', '先生': 'teacher' };
