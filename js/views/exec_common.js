// 대표(exec)·본사 화면 공통 — 시제품(app.html v4.18) 의 secHead · jumpChips · 공기/공정률 막대 · 현장바(sitebar) DOM 을 그대로 옮긴 모음.
import { el, dlabel, dshort, num, today } from '../util.js?v=20261231-3';
import { sitePeriod, siteDone, siteDoneDate, siteKind, safetyManaged, siteById, siteName } from '../derive.js?v=20261231-3';

/* 시제품 secHead(num, title, sub, right) */
export const secHead = (n, title, sub, right, id) => el('div', { class: 'sechead', id: id || null },
  el('span', { class: 'secbar', 'aria-hidden': 'true' }),
  el('span', { class: 'secnum' }, String(n)),
  el('div', { class: 'sectitle' }, el('h2', { class: 'sech2' }, title), sub ? el('span', { class: 'secsub' }, sub) : null),
  right ? el('div', { class: 'secright' }, right) : null);

/* 섹션 바로가기 칩 — 모바일에서 노출(PC 는 탭 드롭다운), 누르면 해당 섹션으로 스크롤 */
export function jumpTo(id) {
  const t = document.getElementById(id); if (!t) return;
  try { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { t.scrollIntoView(); }
  for (const b of document.querySelectorAll('.jumpchips button')) b.setAttribute('aria-pressed', String(b.dataset.jump === id));
}
export const jumpChips = items => el('div', { class: 'jumpchips', role: 'navigation', 'aria-label': '섹션 바로가기' },
  items.map(([id, label, n]) => el('button', { type: 'button', 'data-jump': id, 'aria-pressed': 'false', onclick: () => jumpTo(id) },
    n ? el('i', null, String(n)) : null, label)));

/* 시제품 periodBadgeHTML · periodCompare · periodBarHTML */
export const periodBadge = p => el('span', { class: 'ddayb ' + p.cls }, p.badge);
export function periodCompare(p, progress) {
  const prog = +progress || 0;
  if (p.done) return { gap: 0, txt: '공기 100% · 준공 완료' + (prog ? ' · 공정률 ' + prog + '%' : ''), cls: 'ok' };
  if (!p.has) return { gap: 0, txt: '공정률 ' + prog + '% · 기간 미입력', cls: '' };
  if (p.state === 'pre') return { gap: 0, txt: '착공 전 · 공정률 ' + prog + '%', cls: '' };
  const gap = Math.round(prog - Math.round(p.elapsedPct)), ab = Math.abs(gap);
  if (gap === 0) return { gap, txt: '공정률 = 공기 경과 (' + Math.round(prog) + '%)', cls: 'ok' };
  if (gap < 0) return { gap, txt: '공정률이 공기보다 ' + ab + '%p 뒤처짐', cls: gap <= -15 ? 'bad' : 'warn' };
  return { gap, txt: '공정률이 공기보다 ' + ab + '%p 앞섬', cls: 'ok' };
}
export function periodBar(pp, progress) {
  const prog = Math.max(0, Math.min(100, +progress || 0));
  const cmp = periodCompare(pp, prog);
  const el2 = Math.max(0, Math.min(100, +pp.elapsedPct || 0));
  return el('div', { class: 'ec-prog' },
    el('div', { class: 'ec-pbar time' }, el('span', { class: 'lb' }, '공기 경과'), el('span', { class: 'tr' }, el('i', { style: 'width:' + el2.toFixed(1) + '%' })), el('span', { class: 'val' }, Math.round(el2) + '%')),
    el('div', { class: 'ec-pbar prog' }, el('span', { class: 'lb' }, '공정률'), el('span', { class: 'tr' }, el('i', { style: 'width:' + prog.toFixed(1) + '%' })), el('span', { class: 'val' }, prog + '%')),
    el('div', { class: 'ec-gap ' + cmp.cls }, cmp.txt));
}

/* 시제품 sitebarHTML — 현장 선택 칩 + 민간/관급 + 착공~준공 + D-day + 공기 경과 + 도급액
   현재 현장을 S.site 를 보는 화면에서 S.<key> 로 골라 쓰도록 onPick(sid) 를 받는다. */
export function siteBarHTML(sites, curId, onPick, opts = {}) {
  const cur = siteById(curId) || sites[0] || {};
  const p = sitePeriod(cur);
  const kind = siteKind(cur);
  const job = el('span', { class: 'sitejob', id: 'sitejob' },
    el('span', { class: 'chip ' + (kind === '관급' ? 'or' : ''), id: 'site-kind-chip' }, kind),
    safetyManaged(cur) ? null : el('span', { class: 'chip', id: 'site-safety-chip' }, '안전관리비 미적용'),
    el('span', { class: 'sitedates' },
      el('span', { class: 'sd-lbl' }, '착공'), el('b', null, cur.start_date || '미입력'), el('span', { class: 'sd-t' }, '~'),
      el('span', { class: 'sd-lbl' }, p.done ? '준공완료' : '준공'), el('b', null, (p.done && p.doneDate ? p.doneDate : (cur.end_date || '미입력')))),
    periodBadge(p),
    (p.has || p.done) ? el('span', { class: 'elapb' }, p.elapTxt) : null,
    opts.mgrTxt ? el('span', { class: 'ksub' }, opts.mgrTxt) : el('span', { class: 'ksub' }, '도급 ' + eok(cur.amount) + '원'));
  const chips = opts.locked ? el('span', { class: 'sitchip', 'aria-pressed': 'true' }, el('b', null, cur.name || '')) : sites.map(s => el('button', {
    type: 'button', class: 'sitchip', 'data-site': s.id, 'aria-pressed': String(s.id === curId), onclick: () => onPick && onPick(s.id) }, el('b', null, s.name)));
  return el('div', { class: 'sitebar', id: 'sitebar' }, ...(Array.isArray(chips) ? chips : [chips]), job);
}
export const eok = n => (Math.round((Number(n) || 0) / 1e8 * 10) / 10) + '억';
export { sitePeriod, siteDone, siteDoneDate, siteKind, safetyManaged };
