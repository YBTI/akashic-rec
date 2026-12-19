// 記録マップと縦書き一覧の動き(d3)。RecordMap.tsx の中の要素を data-r 属性で探して動かす
import { extent, pointer, select as d3select, zoom as d3zoom, zoomIdentity, type Selection, type ZoomTransform } from 'd3';
import { HALO, H, ROAD, W, buildGenres, hash, level, makeRng, type Genre, type GenreId, type Level, type Pt } from './geometry';

export type MapPost = {
  id: string; title: string; g: GenreId; rel: GenreId[]; kws: string[];
  author: string; authorId: string; date: string;
};
type Node = MapPost & { x: number; y: number; n: number };
type G = Genre & { lv: Level; vis: Node[]; posts: Node[] };
type AnySel = Selection<any, any, any, any>;

export type MapApi = {
  destroy(): void;
  showOnMap(id: string): void;
  setAuthor(id: string | null, name?: string): void;
};

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (iso: string) => {
  const d = new Date(iso);
  return isNaN(+d) ? '' : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
};
const f1 = (v: number) => Math.round(v * 10) / 10;

export function mountRecordMap(root: HTMLElement, posts: MapPost[], onRead: (p: MapPost) => void): MapApi {
  const $ = <T extends HTMLElement = HTMLElement>(k: string) => root.querySelector(`[data-r="${k}"]`) as T;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const cleanups: (() => void)[] = [];

  const GEN = buildGenres() as G[];
  const GI = Object.fromEntries(GEN.map((g) => [g.id, g])) as Record<GenreId, G>;
  // 古い記録から順に、輪郭→内側の線→内側の順で姿の目に置く
  posts.forEach((p, n) => {
    const g = GI[p.g];
    if (g) (g.posts ||= []).push({ ...p, n, x: 0, y: 0 });
  });
  for (const g of GEN) { g.posts ||= []; g.posts.sort((a, b) => a.date.localeCompare(b.date)); }

  // ---------- 描画 ----------
  const svgEl = $('svg') as unknown as SVGSVGElement;
  const svg = d3select(svgEl), world = d3select($('world') as unknown as SVGGElement);
  const defs = svg.insert('defs', ':first-child');
  const L: Record<string, AnySel> = {};
  ['decor', 'ghost', 'scaf', 'mesh', 'sel', 'nodes', 'labels'].forEach((k) => (L[k] = world.append('g').attr('class', 'L-' + k)));

  // 装飾:神様の光輪と、道の始まりの光、道から散っていく光の粒
  ([['rmGod', 'var(--god)'], ['rmSp', 'var(--spirit)']] as const).forEach(([id, c]) => {
    const rg = defs.append('radialGradient').attr('id', id);
    rg.append('stop').attr('offset', 0).style('stop-color', c).attr('stop-opacity', .3);
    rg.append('stop').attr('offset', 1).style('stop-color', c).attr('stop-opacity', 0);
  });
  L.decor.append('ellipse').attr('cx', 420).attr('cy', ROAD.top).attr('rx', 220).attr('ry', 80).style('fill', 'url(#rmGod)');
  L.decor.append('ellipse').attr('cx', 580).attr('cy', ROAD.top).attr('rx', 220).attr('ry', 80).style('fill', 'url(#rmSp)');
  L.decor.append('circle').attr('cx', HALO[0]).attr('cy', HALO[1]).attr('r', HALO[2]).style('fill', 'none').style('stroke', 'var(--god)')
    .attr('stroke-opacity', .55).attr('stroke-width', 1.5).attr('vector-effect', 'non-scaling-stroke').attr('stroke-dasharray', '2 5');
  {
    const R = makeRng(21);
    for (let i = 0; i < 190; i++) {
      const side = R() < .5 ? -1 : 1, t = Math.pow(R(), .8);
      const bx = ROAD.cx + side * R() * ROAD.halfTop, by = ROAD.top - 20 - R() * 30;
      const x = bx + side * t * (120 + R() * 140), y = by - t * (90 + R() * 160);
      L.decor.append('circle').attr('cx', x.toFixed(1)).attr('cy', y.toFixed(1)).attr('r', (1 + R() * 2.2 * (1 - t)).toFixed(2))
        .style('fill', t > .55 ? (side < 0 ? 'var(--god)' : 'var(--spirit)') : 'var(--will)').attr('fill-opacity', (.75 * (1 - t) + .12).toFixed(2));
    }
  }
  for (const g of GEN) {
    L.ghost.append('path').attr('d', g.polys.map((poly) => 'M' + poly.map((p) => p.map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join(''))
      .style('fill', g.color).attr('fill-opacity', .025).style('stroke', g.color).attr('stroke-opacity', .2).attr('stroke-dasharray', '3 6')
      .attr('vector-effect', 'non-scaling-stroke').attr('class', 'gg gg-' + g.id);
  }

  let active: 'all' | GenreId = 'all', author: { id: string; name: string } | null = null, query = '';
  let selected: Node | null = null, view: 'map' | 'list' = 'map', T: ZoomTransform = zoomIdentity;
  let VIS: Node[] = [];
  const byId = new Map<string, Node>();

  function layoutNodes() {
    VIS = GEN.flatMap((g) => {
      const vis = g.posts;
      // 記録が姿の目より多くなったら、目を倍に細かくする
      let lv = 0; while (level(g, lv).slots.length < vis.length) lv++;
      g.lv = level(g, lv);
      vis.forEach((p, i) => { p.x = g.lv.slots[i].x; p.y = g.lv.slots[i].y; });
      g.vis = vis;
      return vis;
    });
    byId.clear();
    VIS.forEach((p) => byId.set(p.id, p));
  }
  const seg = (pts: { x: number; y: number }[], u: number, v: number) => `M${f1(pts[u].x)},${f1(pts[u].y)}L${f1(pts[v].x)},${f1(pts[v].y)}`;

  function render() {
    layoutNodes();
    const meshRows: any[] = [], triRows: any[] = [], scafRows: any[] = [];
    for (const g of GEN) {
      const { slots, edges, tris, s } = g.lv, m = g.vis.length;
      const lit: string[] = [], half: string[] = [], dark: string[] = [], detail: string[] = [];
      for (const e of edges) {
        const lo = Math.min(e[0], e[1]), hi = Math.max(e[0], e[1]);
        (hi < m ? lit : lo < m ? half : e.detail ? detail : dark).push(seg(slots, e[0], e[1]));
      }
      scafRows.push({ g, cls: 'scaf', d: dark.join(''), w: .5, o: .09 }, { g, cls: 'scaf', d: detail.join(''), w: .8, o: .34 });
      meshRows.push({ g, d: half.join(''), w: .7, o: .24 }, { g, d: lit.join(''), w: .9, o: .62 });
      const bk: string[][] = [[], [], [], [], []];
      for (const t of tris) if (t.m < m) bk[t.b].push(`M${t.v.map((i) => f1(slots[i].x) + ',' + f1(slots[i].y)).join('L')}Z`);
      bk.forEach((list, b) => triRows.push({ g, b, d: list.join('') }));
      const r = Math.min(1.5, s * .13);
      scafRows.push({ g, cls: 'dot', d: slots.slice(m).map((p) => `M${f1(p.x - r)},${f1(p.y)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`).join(''), dot: true });
    }
    L.scaf.selectAll('path').data(scafRows).join('path').attr('class', (d: any) => d.cls + ' m-' + d.g.id).attr('d', (d: any) => d.d)
      .style('fill', (d: any) => (d.dot ? d.g.color : 'none')).attr('fill-opacity', .32).style('stroke', (d: any) => (d.dot ? null : d.g.color))
      .attr('stroke-opacity', (d: any) => d.o).attr('stroke-width', (d: any) => d.w).attr('vector-effect', 'non-scaling-stroke');
    L.mesh.selectAll('path.tri').data(triRows).join('path').attr('class', (d: any) => 'tri m-' + d.g.id).attr('d', (d: any) => d.d)
      .style('fill', (d: any) => d.g.color).attr('fill-opacity', (d: any) => .05 + d.b * .045);
    L.mesh.selectAll('path.edges').data(meshRows).join('path').attr('class', (d: any) => 'edges m-' + d.g.id).style('fill', 'none').style('stroke', (d: any) => d.g.color)
      .attr('stroke-opacity', (d: any) => d.o).attr('stroke-width', (d: any) => d.w).attr('vector-effect', 'non-scaling-stroke').attr('d', (d: any) => d.d);
    L.nodes.selectAll('circle.node').data(VIS, (d: any) => d.id).join((en: any) => en.append('circle').attr('class', 'node'))
      .attr('cx', (d: Node) => d.x).attr('cy', (d: Node) => d.y).style('fill', (d: Node) => GI[d.g].color).style('stroke', 'var(--bg)')
      .attr('stroke-width', 1).attr('vector-effect', 'non-scaling-stroke');
    L.labels.selectAll('text').data(VIS, (d: any) => d.id).join('text').attr('class', 'lbl').attr('x', (d: Node) => d.x).attr('y', (d: Node) => d.y)
      .text((d: Node) => (d.title.length > 16 ? d.title.slice(0, 16) + '…' : d.title));
    applyFilter(); onZoom(T); drawSel(); renderList();
  }

  // ---------- 拡大縮小 ----------
  const zoom = d3zoom<SVGSVGElement, unknown>().scaleExtent([.18, 18]).clickDistance(6)
    .on('zoom', (e) => { T = e.transform; onZoom(T, false); if (e.sourceEvent) $('hint').style.opacity = '0'; });
  svg.call(zoom).on('dblclick.zoom', null);
  let lastK = 0;
  function onZoom(t: ZoomTransform, force = true) {
    world.attr('transform', t.toString());
    if (!force && t.k === lastK) return;
    lastK = t.k;
    const k = t.k, sr = Math.min(7, 2.4 + 1.7 * k);
    L.nodes.selectAll('circle.node').attr('r', (d: any) => Math.min(sr / k, GI[d.g as GenreId].lv.s * .36) + (d === selected ? 3 / k : 0));
    L.labels.selectAll('text').classed('on', (d: any) => GI[d.g as GenreId].lv.s * k >= 30 || d === selected)
      .attr('font-size', 12.5 / k).attr('dx', (sr + 4) / k).attr('dy', 4.2 / k).style('stroke-width', 3 / k);
  }
  const box = () => svgEl.getBoundingClientRect();
  function fitTo(x0: number, y0: number, x1: number, y1: number, dur = 650) {
    const r = box(), pad = 16;
    if (!r.width || !r.height) return;
    const k = Math.min((r.width - pad * 2) / (x1 - x0), (r.height - pad * 2) / (y1 - y0));
    const t = zoomIdentity.translate(r.width / 2, r.height / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    svg.transition().duration(reduce.matches ? 0 : dur).call(zoom.transform as any, t);
  }
  const fitAll = (d?: number) => fitTo(20, 30, W - 20, H - 40, d);
  function flyTo(x: number, y: number, k: number) {
    const r = box(), sheetH = $('sheet').hidden ? 0 : Math.min(r.height * .62, 520);
    const t = zoomIdentity.translate(r.width / 2, (r.height - sheetH) / 2).scale(k).translate(-x, -y);
    svg.transition().duration(reduce.matches ? 0 : 750).call(zoom.transform as any, t);
  }
  $('zin').onclick = () => svg.transition().duration(250).call(zoom.scaleBy as any, 1.6);
  $('zout').onclick = () => svg.transition().duration(250).call(zoom.scaleBy as any, 1 / 1.6);
  $('zfit').onclick = () => { setActive('all'); fitAll(); };

  // ---------- 選択 ----------
  svg.on('click', (e) => {
    const [x, y] = T.invert(pointer(e));
    let best: Node | null = null, bd = Infinity;
    for (const p of VIS) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
    if (best && bd * T.k < 26) select(best, false); else select(null);
  });
  function related(p: Node) {
    return VIS.filter((o) => o !== p && o.kws.some((k) => p.kws.includes(k)))
      .map((o) => ({ o, s: o.kws.filter((k) => p.kws.includes(k)).length + (o.g === p.g ? .5 : 0) + (p.rel.includes(o.g) ? .3 : 0) }))
      .sort((a, b) => b.s - a.s).slice(0, 6).map((r) => r.o);
  }
  const tagsHtml = (p: Node) => `<span class="tag" style="--c:${GI[p.g].color}">${esc(GI[p.g].name)}</span>`
    + p.rel.map((r) => `<span class="tag rel" style="--c:${GI[r].color}">関連:${esc(GI[r].name)}</span>`).join('');
  function select(p: Node | null, fly = true) {
    selected = p;
    if (!p) { $('sheet').hidden = true; drawSel(); onZoom(T); return; }
    $('sTags').innerHTML = tagsHtml(p);
    $('sTitle').textContent = p.title;
    $('sMeta').innerHTML = `<button class="who" type="button" data-author="${esc(p.authorId)}" aria-label="${esc(p.author)}さんの記録だけを表示">${esc(p.author)}</button>・${fmt(p.date)}`;
    $('sKw').textContent = p.kws.map((k) => '#' + k).join('  ');
    const rel = related(p);
    $('sRels').innerHTML = rel.length
      ? rel.map((o) => `<li><button type="button" data-id="${esc(o.id)}"><i style="--c:${GI[o.g].color}"></i><span>${esc(o.title)}</span></button></li>`).join('')
      : '<li class="meta">まだありません</li>';
    $('sheet').hidden = false;
    drawSel(); onZoom(T);
    if (fly) flyTo(p.x, p.y, Math.max(T.k, 34 / GI[p.g].lv.s));
  }
  $('sRels').onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-id]'); if (b) select(byId.get(b.dataset.id!) ?? null); };
  $('close').onclick = () => select(null);
  $('sRead').onclick = () => { if (selected) onRead(selected); };
  function drawSel() {
    const p = selected && byId.get(selected.id) === selected ? selected : null;
    const lines: { a: Node; b: Pt; c: string; dash: string | null }[] = p ? related(p).map((o) => ({ a: p, b: [o.x, o.y] as Pt, c: GI[o.g].color, dash: null })) : [];
    if (p) for (const r of p.rel) lines.push({ a: p, b: GI[r].hub, c: GI[r].color, dash: '4 5' });
    L.sel.selectAll('path').data(lines).join('path').style('fill', 'none').attr('vector-effect', 'non-scaling-stroke').attr('stroke-width', 1.8)
      .style('stroke', (d: any) => d.c).attr('stroke-opacity', .95).attr('stroke-dasharray', (d: any) => d.dash)
      .attr('d', (d: any) => `M${d.a.x},${d.a.y}L${d.b}`);
    L.nodes.selectAll('circle.node').style('stroke', (d: any) => (d === p ? 'var(--sel)' : 'var(--bg)')).attr('stroke-width', (d: any) => (d === p ? 2.5 : 1));
  }

  // ---------- 絞り込み・検索 ----------
  const match = (p: Node) => (!author || p.authorId === author.id)
    && (active === 'all' || p.g === active || p.rel.includes(active))
    && (!query || p.title.includes(query) || p.kws.some((k) => k.includes(query)) || GI[p.g].name.includes(query) || p.author.includes(query));
  function applyFilter() {
    for (const g of GEN) world.selectAll('.m-' + g.id + ',.gg-' + g.id).classed('dim', active !== 'all' && g.id !== active);
    L.nodes.selectAll('circle.node').classed('dim', (d: any) => !match(d));
    L.labels.selectAll('text').classed('dim', (d: any) => !match(d));
  }
  function setActive(id: 'all' | GenreId, fly = false) {
    active = id;
    root.querySelectorAll<HTMLElement>('[data-r="chips"] .chip[data-id]').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.id === id)));
    applyFilter(); renderList();
    if (fly && view === 'map') {
      if (id === 'all') fitAll();
      else { const [[x0, x1], [y0, y1]] = GI[id].bbox; fitTo(x0 - 30, y0 - 60, x1 + 30, y1 + 40); }
    }
  }
  function renderChips() {
    $('chips').innerHTML = (author ? `<button class="chip who-chip" type="button" data-clear="1" aria-label="${esc(author.name)}さんでの絞り込みを解除">${esc(author.name)}さんの記録 ✕</button>` : '')
      + `<button class="chip" type="button" data-id="all" aria-pressed="${active === 'all'}">すべて</button>`
      + GEN.map((g) => `<button class="chip" type="button" data-id="${g.id}" aria-pressed="${active === g.id}" style="--c:${g.color}"><i></i>${g.name}</button>`).join('');
  }
  $('chips').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.chip');
    if (!b) return;
    if (b.dataset.clear) setAuthor(null); else setActive(b.dataset.id as 'all' | GenreId, true);
  };
  // 投稿者で絞り込む:その人の記録だけを明るくして、記録のある範囲に寄る
  function setAuthor(id: string | null, name?: string) {
    if (id) {
      const someone = VIS.find((p) => p.authorId === id);
      author = { id, name: name || someone?.author || '名前非公開のユーザー' };
    } else author = null;
    renderChips(); applyFilter(); renderList();
    if (view !== 'map') return;
    if (!author) { fitAll(); return; }
    const mine = VIS.filter(match);
    if (!mine.length) return;
    const [x0, x1] = extent(mine, (p) => p.x) as [number, number], [y0, y1] = extent(mine, (p) => p.y) as [number, number];
    select(null);
    fitTo(x0 - 60, y0 - 60, x1 + 60, y1 + 60);
  }
  $('sMeta').onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-author]'); if (b) setAuthor(b.dataset.author!); };
  const q = $<HTMLInputElement>('q');
  q.oninput = () => { query = q.value.trim(); applyFilter(); renderList(); };
  q.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    const hit = VIS.find(match);
    if (hit) { setView('map'); select(hit); }
  };

  // ---------- 一覧:縦書きのタイトルカードを、右上から隙間なく積む ----------
  let listDirty = true;
  const SIZES = [[1.0, 400], [1.4, 400], [2.0, 500]];
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('on'); io!.unobserve(e.target); } }), { threshold: .1 })
    : null;
  cleanups.push(() => io?.disconnect());
  function renderList() {
    const rows = VIS.filter(match).sort((a, b) => b.date.localeCompare(a.date));
    $('lHead').textContent = `${author ? author.name + 'さんの' : ''}${rows.length}件の記録(新しい順)`;
    if (view !== 'list') { listDirty = true; return; }
    listDirty = false;
    const small = $('list').clientWidth < 480;
    $('cards').innerHTML = rows.map((p) => {
      const [fs, fw] = SIZES[Math.floor(hash(p.n * 3.1 + 1) * 3)];
      const pad = `padding-top:${15 + Math.floor(hash(p.n * 5.7 + 2) * 20)}px;padding-bottom:${15 + Math.floor(hash(p.n * 7.3 + 3) * 20)}px`;
      return `<button class="kcard" type="button" data-id="${esc(p.id)}" style="--c:${GI[p.g].color};font-size:${small ? fs * .85 : fs}rem;font-weight:${fw};${pad};transition-delay:${(hash(p.n * 9.1 + 4) * .5).toFixed(2)}s" aria-label="${esc(p.title)}(${esc(GI[p.g].name)})"><i aria-hidden="true"></i>${esc(p.title)}</button>`;
    }).join('');
    layoutList();
    const cards = [...$('cards').children];
    if (!io || reduce.matches) { cards.forEach((c) => c.classList.add('on')); return; }
    io.disconnect();
    cards.forEach((c) => io.observe(c));
  }
  function layoutList() {
    const grid = $('cards'), W0 = grid.getBoundingClientRect().width;
    if (!W0) return;
    const gap = W0 < 480 ? 15 : 25, unit = 5, cols = Math.floor(W0 / unit), top = new Array(cols).fill(0);
    const cards = [...grid.children] as HTMLElement[], size = cards.map((c) => [c.offsetWidth, c.offsetHeight]);
    const pos = size.map(([w, hgt]) => {
      const cw = Math.min(Math.ceil((w + gap) / unit), cols);
      let best = Infinity, col = 0;
      for (let i = 0; i <= cols - cw; i++) { let m = 0; for (let j = 0; j < cw; j++) if (top[i + j] > m) m = top[i + j]; if (m < best) { best = m; col = i; } }
      for (let j = 0; j < cw; j++) top[col + j] = best + hgt + gap;
      return [Math.max(0, W0 - col * unit - w), best];
    });
    cards.forEach((c, i) => { c.style.left = pos[i][0] + 'px'; c.style.top = pos[i][1] + 'px'; });
    grid.style.height = Math.max(0, ...top) + 40 + 'px';
  }
  let listW = 0;
  const lro = new ResizeObserver(() => { const w = $('list').clientWidth; if (view === 'list' && Math.abs(w - listW) > 20) { listW = w; renderList(); } });
  lro.observe($('list'));
  cleanups.push(() => lro.disconnect());
  $('cards').onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-id]'); const p = b && byId.get(b.dataset.id!); if (p) onRead(p); };

  function setView(v: 'map' | 'list') {
    view = v;
    $('vMap').setAttribute('aria-pressed', String(v === 'map'));
    $('vList').setAttribute('aria-pressed', String(v === 'list'));
    $('map').hidden = v !== 'map'; $('list').hidden = v !== 'list';
    if (v === 'list' && listDirty) renderList();
    if (v === 'map') requestAnimationFrame(() => { if (box().width !== lastW) { lastW = box().width; fitAll(0); } });
  }
  $('vMap').onclick = () => setView('map');
  $('vList').onclick = () => setView('list');

  renderChips();
  render();
  requestAnimationFrame(() => fitAll(0));
  let lastW = box().width;
  const ro = new ResizeObserver(() => { const w = box().width; if (w && Math.abs(w - lastW) > 40) { lastW = w; fitAll(0); } });
  ro.observe(svgEl);
  cleanups.push(() => ro.disconnect());

  return {
    destroy() { cleanups.forEach((f) => f()); svg.on('.zoom', null).on('click', null); svg.interrupt(); },
    showOnMap(id) {
      const p = byId.get(id);
      if (!p) return;
      setView('map');
      requestAnimationFrame(() => select(p));
    },
    setAuthor,
  };
}
