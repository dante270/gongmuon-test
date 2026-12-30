// 현장 원가 화면 — 투입 · 결제 대기 · 지급 내역 · 자재비 · 월대 장비 · 추가공사 합의액 · 도입 전 이월
//   본사: 등록·수정 / 대표: 보기만(대표 요약) / 소장: 담당 현장의 노무비·장비비·경비와 돌려받을 선지급 경비만
//   계산식은 cost.js. 금액은 모두 공급가액(부가세 별도).
import { S } from '../state.js?v=20261230-6';
import { el, col, stat, table, td, today, dayDiff, dshort, won, num, vatOf, unc, fg, mfull, mlabel, prevMonth, monthEnd, pad, moneyInput, flash, sortBy, openModal, closeModal, downloadCsv, venKey } from '../util.js?v=20261230-6';
import { isHQ, isExec, execMode, allSites, mySites, siteById, siteName, memberByUserId, man } from '../derive.js?v=20261230-6';
import { live, rentAmt, rentalsOf, extraOf, siteCost, siteOutlook, plSig, PL_NOTE, CHG_DONE, KINDS, carryCut, payBase, payDue, livePays, paidRef, refundDone, itemKey, logsOf, safeAmt } from '../cost.js?v=20261230-6';
import { loadCosts, applyFinance, updateFinance, createMaterial, setCostDue, recordPayment, insertRow, updateRow } from '../data.js?v=20261230-6';
import { venIn, liveContracts, dueOf, openSub, run } from './subcon.js?v=20261230-6';
import { render } from '../shell.js?v=20261230-6';
import { openEquipContractModal } from './equip_contract.js?v=20261230-6';

const sum = (list, f) => list.reduce((t, x) => t + (Number(f(x)) || 0), 0);
const b = v => el('b', null, v);
const now = () => new Date().toISOString();
const whoName = uid => (memberByUserId(uid) || {}).name || '';
const btn = (label, cls, fn, more) => el('button', Object.assign({ type: 'button', class: 'btn ' + cls, onclick: e => fn(e.currentTarget) }, more), label);

export async function refreshCosts() {
  try { await loadCosts(); applyFinance(); } catch (e) { flash('현장 원가 자료를 불러오지 못했습니다: ' + ((e && e.message) || e), 'bad'); }
  render();
}
const go = (button, job, msg, after) => run(button, job, msg, after, refreshCosts);

// 접었다 펴는 카드: 다시 그려져도 펼친 상태가 남는다
const foldTip = on => on ? '접기 ▴' : '펼치기 ▾';
const fold = (key, title, ...body) => el('section', { class: 'card', id: 'cost-' + key }, el('details', { open: S.cost.open[key] || null, ontoggle: e => { S.cost.open[key] = e.target.open; e.target.querySelector('.fold-tip').textContent = foldTip(e.target.open); } },
  el('summary', { style: 'justify-content:space-between;gap:12px' }, el('span', null, title), el('span', { class: 'ksub fold-tip', style: 'flex:none;font-weight:500' }, foldTip(S.cost.open[key]))), el('div', { class: 'col', style: 'gap:10px;padding-top:8px' }, ...body)));
// 적던 값이 다시 그려져도 남도록 F에 둔다
const bind = (F, key, node) => { if (F[key] != null) node.value = F[key]; node.addEventListener('input', () => { F[key] = node.value; }); node.addEventListener('change', () => { F[key] = node.value; }); return node; };
const f1 = (label, node, flex) => el('label', { class: 'f', style: flex ? 'flex:' + flex : null }, label, node);
const need = (node, msg) => { flash(msg, 'warn'); node.focus(); };

/* ===================== 결제 대기 · 지급 내역 ===================== */

const paidSums = () => { const m = new Map(); for (const p of livePays()) if (!p.ref_id) { const k = p.site_id + '|' + p.item_key; m.set(k, (m.get(k) || 0) + Number(p.amount)); } return m; };
const cashOf = sid => logsOf(sid).flatMap(l => (l.date <= carryCut(sid, 'ex') ? [] : l.X.filter(x => x.status !== 'rej' && String(x.pay || '').startsWith('현금') && !refundDone(x.id)).map(x => ({ x, date: l.date }))));
const cashText = x => x.cat + (x.memo ? ' · ' + x.memo : '') + (x.status === 'pending' ? ' (경비 확인 대기)' : '');

// 투입됐지만 아직 지급하지 않은 돈
export function payables(ids) {
  const cm = today().slice(0, 7), out = [], paidOf = paidSums(), dues = new Map(S.data.costDues.map(d => [d.site_id + '|' + d.item_key, d.due_date]));
  for (const r of payBase(ids).values()) {
    const key = r.site + '|' + r.ik, paid = paidOf.get(key) || 0, amt = Math.round(r.amt - paid); if (amt <= 0) continue;
    const who = r.kind === 'lab' ? mlabel(r.month) + ' 확정분 · ' + r.ppl.size + '명 (직영·인력사무소)' : (r.vendor || '장비업체') + ' · ' + mlabel(r.month) + (r.rent && r.month === cm ? ' (월대, 오늘까지 일할)' : '');
    out.push({ k: r.kind, key: r.ik, site: r.site, month: r.month, vendor: r.vendor, kind: r.kind === 'lab' ? '노무비' : '장비비', who: who + (paid ? ' · 이미 지급 ' + won(paid) + ', 추가분' : ''), amt, before: paid, due: dues.get(key) || payDue(r.month) });
  }
  for (const sid of ids) {
    for (const { x, date } of cashOf(sid)) out.push({ k: 'ref', id: x.id, site: sid, kind: '경비 (선지급 정산)', who: cashText(x), amt: Number(x.amount) || 0, due: payDue(date) });
    for (const x of S.data.safetyItems) if (x.site_id === sid && safeAmt(x) && !paidRef('safe', x.id) && !(x.spent_date <= carryCut(sid, 'ex'))) out.push({ k: 'safe', id: x.id, key: itemKey('safe', x.id), site: sid, kind: '안전관리비', who: (x.vendor || '거래처 미입력') + ' · ' + x.name, amt: safeAmt(x), due: dues.get(sid + '|' + itemKey('safe', x.id)) || payDue(x.spent_date) });
    for (const x of S.data.materials) if (live(x) && x.site_id === sid && !paidRef('mat', x.id) && !(x.traded_on <= carryCut(sid, 'mat'))) out.push({ k: 'mat', id: x.id, site: sid, kind: '자재비', who: (x.vendor || '거래처 미입력') + ' · ' + x.item, amt: Number(x.amount), due: x.due_date || payDue(x.traded_on) });
  }
  for (const c of liveContracts()) if (ids.includes(c.k.site_id) && c.unpaid > 0) { const d = dueOf(c); out.push({ k: 'out', id: c.id, site: c.k.site_id, kind: '외주비', who: c.v.name + ' · 미지급 기성', amt: c.unpaid, due: d ? d.due : '' }); }
  return out.sort((a, z) => ((a.due || '9999') < (z.due || '9999') ? -1 : (a.due || '9999') > (z.due || '9999') ? 1 : z.amt - a.amt));
}
const claimWait = ids => sum(liveContracts().filter(c => ids.includes(c.k.site_id)), c => sum(c.claims.filter(x => x.status === '청구'), x => x.req_amount));

function payButton(p) {
  if (p.k === 'out') return btn('지급 등록', 'sm', () => openSub(p.id));
  return btn(p.k === 'ref' ? '돌려줌' : '지급 완료', 'sm dark', e => {
    if (!window.confirm(siteName(p.site) + ' · ' + p.kind + ' ' + won(p.amt) + '을 ' + (p.k === 'ref' ? '돌려준 것으로' : '지급 완료로') + ' 기록할까요? 실제 이체는 되지 않습니다.')) return;
    go(e, () => recordPayment({ site: p.site, kind: p.k, month: p.month, vendor: p.vendor, ref: p.id, amount: p.amt, before: p.before }), p.kind + ' ' + won(p.amt) + (p.k === 'ref' ? '을 돌려준 것으로' : ' 지급 완료로') + ' 기록했습니다.');
  });
}
function dueText(p) {
  const d = dayDiff(today(), p.due || today());
  return [p.due ? dshort(p.due) + (d < 0 ? ' · ' + (-d) + '일 지남' : d === 0 ? ' · 오늘' : ' · D-' + d) : '—', 'chip ' + (!p.due ? '' : d < 0 ? 'bad' : d <= 14 ? 'warn' : '')];
}
// 결제 예정일: 누르면 바꿀 수 있다 (외주 기한·선지급 정산은 자동 계산값만)
function dueCell(p) {
  const [txt, cls] = dueText(p);
  if (p.k === 'out' || p.k === 'ref') return el('span', { class: cls }, txt);
  return el('button', { type: 'button', class: cls, style: 'border:0;font:inherit;font-size:12px;font-weight:700;cursor:pointer;min-height:36px', title: '결제 예정일 바꾸기', onclick: () => {
    const i = el('input', { type: 'date', value: p.due });
    openModal('결제 예정일 바꾸기', col(el('div', { class: 'sub' }, siteName(p.site) + ' · ' + p.kind + ' · ' + p.who + ' · ' + won(p.amt)), el('label', { class: 'f', style: 'max-width:240px' }, '결제 예정일', i)),
      [btn('저장', 'pri', e => { if (!i.value) { need(i, '날짜를 골라 주세요.'); return; } go(e, () => (p.k === 'mat' ? updateRow('materials', p.id, { due_date: i.value }) : setCostDue(p.site, p.key, i.value)), '결제 예정일을 ' + dshort(i.value) + '로 바꿨습니다.', closeModal); })]);
  } }, txt, el('span', { 'aria-hidden': 'true' }, ' ✎'));
}

// 지급 내역: 결제 대기에서 처리한 것 + 외주 지급. 취소한 기록도 표시만 바꿔 남긴다.
function payHist(ids, P) {
  const find = (list, id) => list.find(x => x.id === id) || {}, L = [];
  for (const p of S.data.costPays) {
    if (!ids.includes(p.site_id)) continue;
    let kind, who;
    if (p.kind === 'lab') { kind = '노무비'; who = mfull(p.month) + '분'; } else if (p.kind === 'eq') { kind = '장비비'; who = (p.vendor || '장비업체') + ' · ' + mfull(p.month) + '분'; }
    else if (p.kind === 'ref') { kind = '경비 (선지급 정산)'; who = cashText(find(S.data.receipts, p.ref_id)); }
    else { const x = find(p.kind === 'safe' ? S.data.safetyItems : S.data.materials, p.ref_id); kind = p.kind === 'safe' ? '안전관리비' : '자재비'; who = (x.vendor || '거래처 미입력') + ' · ' + (x.name || x.item || ''); }
    L.push({ id: p.id, at: p.paid_on, site: p.site_id, kind, who, amt: Number(p.amount), by: whoName(p.created_by), gone: live(p) ? '' : dshort(p.deleted_at) + (whoName(p.deleted_by) ? ' · ' + whoName(p.deleted_by) : '') });
  }
  for (const c of liveContracts()) if (ids.includes(c.k.site_id)) for (const x of c.pays) L.push({ at: x.paid_on, site: c.k.site_id, kind: '외주비', who: c.v.name + (x.memo ? ' · ' + x.memo : ''), amt: Number(x.amount), by: whoName(x.created_by), open: c.id, gone: '' });
  return sortBy(L.filter(x => !P || String(x.at).startsWith(P)), x => x.at).reverse();
}
const undoPay = (e, id, label) => { if (window.confirm(label + ' 지급을 취소하고 결제 대기로 되돌릴까요? 취소한 기록은 남습니다.')) go(e, () => updateRow('cost_payments', id, { deleted_at: now() }), label + ' 지급을 취소했습니다.'); };

// 확정 취소·금액 정정으로 이미 지급한 금액이 확정분보다 커진 건
function overPaid(ids) {
  const base = payBase(ids, true), L = [], seen = new Map();
  for (const p of livePays()) if (!p.ref_id && ids.includes(p.site_id)) { const k = p.site_id + '|' + p.item_key; if (!seen.has(k)) seen.set(k, { p, amt: 0 }); seen.get(k).amt += Number(p.amount); }
  for (const [k, { p, amt }] of seen) { const x = Math.round(amt - ((base.get(k) || {}).amt || 0)); if (x > 0) L.push(siteName(p.site_id) + ' ' + mlabel(p.month) + ' ' + (p.kind === 'lab' ? '노무비' : '장비비 ' + (p.vendor || '')) + ' ' + won(x)); }
  return L;
}

const payTable = (pays, edit) => (pays.length ? table(['현장', '구분', '내용', '금액', '결제 예정일'].concat(edit ? [''] : []), pays.map(p => { const [t, c] = dueText(p); return el('tr', null, td(siteName(p.site)), td(b(p.kind)), td(p.who), td(won(p.amt), 'n'), td(edit ? dueCell(p) : el('span', { class: c }, t)), edit ? td(payButton(p)) : null); }),
  el('tr', null, td(b('합계')), td(''), td(''), td(b(won(sum(pays, p => p.amt))), 'n'), td(''), edit ? td('') : null), [3]) : el('div', { class: 'empty' }, '결제 대기 중인 금액이 없습니다.'));
const histTable = (hist, edit) => (hist.length ? table(['지급일', '현장', '구분', '내용', '금액', '처리'].concat(edit ? [''] : []), hist.map(x => el('tr', { style: x.gone ? 'opacity:.6' : null }, td(dshort(x.at)), td(siteName(x.site)), td(b(x.kind)), td(x.who), td(x.gone ? el('s', null, won(x.amt)) : won(x.amt), 'n'), td(el('div', null, x.by || '—', x.gone ? el('div', { class: 'ksub' }, '취소 ' + x.gone) : null)),
  edit ? td(x.gone ? '' : x.open ? btn('계약 보기', 'sm', () => openSub(x.open)) : btn(x.kind.startsWith('경비') ? '돌려줌 취소' : '지급 취소', 'sm bad', e => undoPay(e, x.id, siteName(x.site) + ' · ' + x.kind + ' ' + won(x.amt)))) : null)), null, [4])
  : el('div', { class: 'empty' }, '이 기간에 지급한 내역이 없습니다.'));
const histTotal = hist => { const L = hist.filter(x => !x.gone); return L.length + '건 · ' + won(sum(L, x => x.amt)); };

/* ===================== 항목별 세부 내역 ===================== */

const COST_DET = { lab: ['노무비', '근로자', '소속', '공수'], eq: ['장비비', '장비업체', '장비', '일수'], ex: ['경비', '항목', '구분', '건수'], mat: ['자재비', '거래처', '품목', '건수'], out: ['외주비', '협력업체', '공종', '확정 기성'] };
function costDetail(ids, P, kind) {
  const M = new Map();
  for (const sid of ids) siteCost(sid, P, (k, v, id, name, grp, q) => { if (k !== kind) return; const key = sid + '|' + id + '|' + grp, r = M.get(key) || { sid, id, name, grp, q: 0, amt: 0 }; r.q += q || 0; r.amt += v; M.set(key, r); });
  const last = r => (r.id === '~carry' ? 1 : 0), nm = r => (r.grp === '직영' ? '0' : '1') + r.grp + r.name;
  return [...M.values()].sort((a, z) => last(a) - last(z) || (kind === 'lab' ? (nm(a) < nm(z) ? -1 : 1) : z.amt - a.amt));
}
function detailBlock(ids, P, kd, pick) {
  const K = COST_DET[kd], L = costDetail(ids, P, kd), multi = ids.length > 1;
  const grp = new Map(); if (kd === 'lab') for (const r of L) if (r.id !== '~carry') grp.set(r.grp, (grp.get(r.grp) || 0) + r.amt);
  const qt = r => (r.id === '~carry' ? '—' : !r.q ? '월대' : kd === 'lab' ? fg(r.q) : r.q + (kd === 'eq' ? '일' : kd === 'out' ? '회' : '건'));
  const H = (multi ? ['현장'] : []).concat([K[1], K[2], K[3], '금액']);
  return [
    el('div', { class: 'row between', style: 'align-items:center' },
      el('div', { class: 'subtabs', role: 'group', 'aria-label': '세부 항목' }, Object.keys(COST_DET).map(k => el('button', { type: 'button', 'data-det': k, 'aria-pressed': String(k === kd), onclick: () => pick(k) }, COST_DET[k][0]))),
      btn('CSV 다운로드', 'sm', () => downloadCsv('공무온_' + K[0] + '세부_' + (P || '누계') + '_' + today() + '.csv', [H].concat(L.map(r => (multi ? [siteName(r.sid)] : []).concat([r.name, r.grp, r.q || '', Math.round(r.amt)])))), { disabled: L.length ? null : true })),
    grp.size ? el('div', { class: 'ksub' }, '소속별: ' + [...grp].map(([g, v]) => g + ' ' + won(v)).join(' · ') + ' (확인 대기 포함)') : null,
    L.length ? table(H, L.map(r => el('tr', null, multi ? td(siteName(r.sid)) : null, td(b(r.name)), td(r.grp), td(qt(r), 'n'), td(won(r.amt), 'n'))),
      el('tr', null, td(b('합계')), multi ? td('') : null, td(''), td(''), td(b(won(sum(L, r => r.amt))), 'n')), multi ? [3, 4] : [2, 3]) : el('div', { class: 'empty' }, '이 기간에 ' + K[0] + ' 내역이 없습니다.')];
}
const sigEl = o => { const s = plSig(o); return el('span', { class: 'sig ' + s[0] }, el('i'), s[1]); };
const estText = (o, f) => b(f(o.est) + (o.rev ? ' (' + o.rate + '%)' : ''));
const rateOf = o => (o.rev ? Math.round(o.est / o.rev * 1000) / 10 : 0);

/* ===================== 본사 ===================== */

export function viewCost(tabs) { return (isHQ() || (isExec() && execMode() !== 'manager')) ? viewCostHq(tabs) : viewCostMgr(tabs); }

function viewCostHq(tabs) {
  const ro = isExec();   // 대표 · 보기 전용 — 조회·CSV 는 허용, 등록·수정·지급·삭제는 숨김
  const st = S.cost, sites = allSites(), t = today(), cm = t.slice(0, 7);
  if (st.site && !sites.some(s => s.id === st.site)) st.site = '';
  const P = st.P, ids = st.site ? [st.site] : sites.map(s => s.id);
  const rows = ids.map(sid => ({ sid, c: siteCost(sid, P), o: siteOutlook(sid) }));
  const T = {}; for (const k of [...KINDS, 'tot', 'venLab', 'pendLab', 'pendEq']) T[k] = sum(rows, r => r.c[k]);
  const O = {}; for (const k of ['rev', 'left', 'outLeft', 'est']) O[k] = sum(rows, r => r.o[k]);
  O.cost = sum(rows, r => r.o.cost);
  const pays = payables(ids), payT = sum(pays, p => p.amt), wait = T.pendLab + T.pendEq + claimWait(ids);
  const pLabel = P ? mfull(P) : '누계 (착공~오늘)';
  const first = ids.map(id => String(siteById(id).start_date || '').slice(0, 7)).filter(Boolean).sort()[0] || cm;
  const months = []; for (let m = cm, i = 0; i < 6 || (m >= first && i < 60); i++, m = prevMonth(m)) months.push(m);
  const wrap = col();
  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' }, el('h1', { text: '현장 원가' }), el('div', { class: 'sub' }, '노무비·장비비·경비·자재비·외주비를 현장별로 모아 얼마 들어갔고, 얼마 결제해야 하고, 얼마 남았는지 봅니다. 금액은 공급가액(부가세 별도).')),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장', el('select', { id: 'cost-site', onchange: e => { st.site = e.target.value; render(); } }, el('option', { value: '', selected: !st.site }, '전체 현장'), sites.map(s => el('option', { value: s.id, selected: s.id === st.site }, s.name)))),
    el('label', { class: 'f', style: 'flex:0 1 240px; max-width:100%' }, '기간', el('select', { id: 'cost-p', onchange: e => { st.P = e.target.value; render(); } }, el('option', { value: '', selected: !P }, '누계 (착공~오늘)'), months.map(m => el('option', { value: m, selected: m === P }, mfull(m) + (m === cm ? ' (이번 달)' : '')))))));
  if (tabs) wrap.append(tabs);
  wrap.append(el('div', { class: 'stats', id: 'cost-stats' }, stat('투입 합계 · ' + (P ? mlabel(P) : '누계'), man(T.tot)), stat('결제 대기', man(payT)), stat('확인 대기 (미확정)', man(wait)),
    P ? null : stat('도급 (추가공사 포함)', man(O.rev)), P ? null : stat('잔여 (도급 − 투입)', man(O.left)), P ? null : stat('예상 남는 금액' + (O.rev ? ' (' + rateOf(O) + '%)' : ''), man(O.est))));

  // 1) 현장별 투입
  const csv = () => downloadCsv('공무온_현장원가_' + (P || '누계') + '_' + today() + '.csv', [['현장', '기간', '노무비', '장비비', '경비', '자재비', '외주비(확정 기성)', '투입 합계', '도입 전 이월 포함', '도급(추가공사 포함)', '잔여', '외주 계약 잔액', '예상 남는 금액', '예상 이익률(%)'],
    ...rows.map(({ sid, c, o }) => [siteName(sid), pLabel, ...KINDS.map(k => c[k]), c.tot, c.carry, ...(P ? ['', '', '', '', ''] : [o.rev, o.left, o.outLeft, o.est, o.rate])])]);
  wrap.append(el('section', { class: 'card flat', id: 'cost-sites' },
    el('div', { class: 'hd' }, el('div', { class: 'row between', style: 'align-items:center' }, el('div', null, el('h2', { style: 'margin:0' }, '현장별 투입 금액 · ' + pLabel), el('div', { class: 'sub' }, '노무비 = 직영·인력사무소 출역(일당×공수, 확인 대기 포함) · 장비비 = 일대 + 월대 일할 · 경비 = 현장 경비 + 안전관리비 · 외주비 = 확정 기성')), btn('CSV 다운로드', '', csv))),
    table(['현장', '노무비', '장비비', '경비', '자재비', '외주비', '투입 합계'], rows.map(({ sid, c }) => el('tr', { 'data-site-id': sid }, td(el('div', null, b(siteName(sid)), c.carry ? el('div', { class: 'ksub' }, '도입 전 이월 ' + man(c.carry) + ' 포함' + (c.skip ? ' · 기준일 이전 앱 기록 ' + man(c.skip) + ' 제외' : '')) : null)), KINDS.map(k => td(won(c[k]), 'n')), td(b(won(c.tot)), 'n'))),
      rows.length > 1 ? el('tr', null, td(b('합계')), [...KINDS, 'tot'].map(k => td(b(won(T[k])), 'n'))) : null, [1, 2, 3, 4, 5, 6]),
    T.venLab ? el('div', { class: 'ksub', style: 'padding:8px 16px' }, '참고: 업체(세금계산서) 소속 인원 출역 ' + won(T.venLab) + '은 노무비에 넣지 않았습니다. 업체 대금은 외주 계약의 기성으로 잡아 주세요.') : null));
  wrap.append(fold('det', '항목별 세부 내역 (근로자 · 장비업체 · 거래처 · 협력업체별)', ...detailBlock(ids, P, st.det, k => { st.det = k; st.open.det = true; render(); })));

  // 2) 잔여 · 예상 (누계일 때만)
  if (!P) wrap.append(el('section', { class: 'card flat', id: 'cost-outlook' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '실제 계약 금액 대비 잔여 · 예상 손익'), el('div', { class: 'sub' }, PL_NOTE)),
    table(['현장', '실제 계약 금액 (최초+변경)', '실제 투입 금액', '잔여', '외주 계약 잔액', '예상 손익', '신호', '소장에게 보이기'], rows.map(({ sid, o }) => {
      const box = ro ? null : el('input', { type: 'checkbox', checked: o.s.show_pl, style: 'width:20px;min-height:20px', 'aria-label': siteName(sid) + ' 소장에게 도급·예상 남는 금액 보이기', onchange: () => { const on = box.checked; go(box, async () => { const r = await updateFinance(sid, { show_pl: on }); if (!r.ok) box.checked = !on; return r; }, siteName(sid) + ' 소장 화면에 도급·예상 남는 금액을 ' + (on ? '보이게' : '숨기게') + ' 했습니다.'); } });
      return el('tr', null, td(el('div', null, b(siteName(sid)), o.chgAmt ? el('div', { class: 'ksub' }, '추가공사 합의 ' + man(o.chgAmt) + ' 포함') : null)), td(won(o.rev), 'n'), td(won(o.cost), 'n'), td(won(o.left), 'n'), td(won(o.outLeft), 'n'), td(el('span', { style: o.est < 0 ? 'color:var(--bad)' : null }, estText(o, won)), 'n'), td(sigEl(o)),
        td(el('label', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:nowrap' }, box, el('span', { class: 'ksub' }, o.s.show_pl ? '보임' : '숨김'))));
    }), rows.length > 1 ? el('tr', null, td(b('합계')), ['rev', 'cost', 'left', 'outLeft', 'est'].map(k => td(b(won(O[k])), 'n')), td(''), td('')) : null, [1, 2, 3, 4, 5])));

  // 3) 결제 대기 · 지급 내역
  wrap.append(el('section', { class: 'card flat', id: 'cost-pay' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '결제 대기 ' + pays.length + '건 · ' + won(payT)), el('div', { class: 'sub' }, '투입됐지만 아직 지급하지 않은 돈입니다 (기간 선택과 관계없이 전체). 버튼은 지급했다는 기록만 남기고 실제 이체는 하지 않습니다. 결제 예정일 기본값은 다음 달 10일이고, 날짜를 누르면 바꿀 수 있습니다. 외주 기한은 하도급법 60일 참고값입니다.' + (wait ? ' 이 밖에 확인 대기 ' + won(wait) + '(미확정 출역·장비 · 기성 청구)이 확정되면 여기에 더해집니다.' : ''))),
    payTable(pays, !ro)));
  const over = overPaid(ids), hist = payHist(ids, P);
  if (over.length) wrap.append(el('div', { class: 'note warn' }, '이미 지급한 금액이 확정분보다 많은 건이 있습니다. 확정 취소나 금액 정정이 있었는지 확인해 주세요: ' + over.join(' / ')));
  wrap.append(fold('hist', (ro ? '지급 내역 (' : '지급 내역 · 지급 취소 (') + (P ? mfull(P) + ' 지급 ' : '전체 ') + histTotal(hist) + ')', el('div', { class: 'sub' }, '지급 완료·돌려줌으로 기록한 내역입니다. 취소하면 결제 대기로 돌아가고, 취소한 기록은 줄을 그어 남깁니다. 외주비는 계약 창에서 고칩니다. 도입 전 이월 금액은 여기에 나오지 않습니다.'), histTable(hist, !ro)));

  if (sites.length) {
    const mine = st.site ? sites.filter(s => s.id === st.site) : sites;
    wrap.append(matCard(mine, ids, P, pLabel), rentCard(mine, ids), chgCard(mine, ids));
    if (!ro) wrap.append(carryCard(mine));
  }
  const gone = goneCard(ids); if (gone && !ro) wrap.append(gone);
  return wrap;
}

// 현장 고르기: 고치는 중이면 그 현장으로 고정
const sitePick = (F, sites, fixed) => { if (!sites.some(s => s.id === F.site)) F.site = sites[0].id; return el('select', { value: F.site, disabled: fixed ? true : null, onchange: e => { F.site = e.target.value; } }, sites.map(s => el('option', { value: s.id }, s.name))); };
const startEdit = (key, st, field, form, id, values) => { st[form] = values; st[field] = id; st.open[key] = true; render(); const n = document.getElementById('cost-' + key); if (n) n.scrollIntoView({ block: 'start' }); };

function matCard(sites, ids, P, pLabel) {
  const ro = isExec();
  const st = S.cost, me = st.matEdit && S.data.materials.find(x => x.id === st.matEdit && live(x)); if (!me && st.matEdit) { st.matEdit = ''; st.mat = {}; }
  const list = sortBy(S.data.materials.filter(x => live(x) && ids.includes(x.site_id) && (!P || x.traded_on.startsWith(P))), x => x.traded_on).reverse();
  if (ro) {
    // 대표 · 보기 전용 — 자재비 내역만 조회한다
    return fold('mat', '자재비 내역 (' + pLabel + ' ' + list.length + '건 · ' + won(sum(list, x => x.amount)) + ')',
      el('div', { class: 'sub' }, '자재비 등록·수정·지급 처리는 본사가 합니다.'),
      list.length ? table(['거래일', '현장', '거래처', '품목', '공급가', 'VAT', '합계', '지급'], list.map(x => { const p = paidRef('mat', x.id);
        return el('tr', null, td(dshort(x.traded_on)), td(siteName(x.site_id)), td(x.vendor || '거래처 미입력'), td(x.item + (x.memo ? ' · ' + x.memo : '')), td(won(x.amount), 'n'), td(num(vatOf(x.amount)), 'n'), td(won(x.amount + vatOf(x.amount)), 'n'), td(el('span', { class: 'pill ' + (p ? 'confirmed' : 'entered') }, p ? '지급 ' + dshort(p.paid_on) : '미지급'))); }), null, [4, 5, 6])
        : el('div', { class: 'empty' }, '이 기간에 등록된 자재비가 없습니다.'));
  }
  const F = st.mat, f = {
    site: sitePick(F, sites), date: bind(F, 'date', el('input', { id: 'mat-date', type: 'date', value: today() })), vendor: bind(F, 'vendor', venIn({ id: 'mat-vendor', placeholder: '예: 한국레미콘' }, '자재')), item: bind(F, 'item', el('input', { id: 'mat-item', placeholder: '예: 레미콘 25-24-150 (3층 슬래브)' })),
    amount: bind(F, 'amount', moneyInput({ id: 'mat-amount', placeholder: '공급가액' })), due: bind(F, 'due', el('input', { id: 'mat-due', type: 'date' })), memo: bind(F, 'memo', el('input', { placeholder: '비고' })),
    paid: el('input', { id: 'mat-paid', type: 'checkbox', checked: !!F.paid, style: 'width:20px;min-height:20px', onchange: e => { F.paid = e.target.checked; } }) };
  const reset = r => { if (r.ok) { st.mat = { site: F.site }; st.matEdit = ''; render(); } };
  const save = e => {
    const amount = unc(f.amount.value), item = f.item.value.trim();
    if (!item) { need(f.item, '품목을 적어 주세요.'); return; }
    if (!amount) { need(f.amount, '자재비 금액을 적어 주세요.'); return; }
    const row = { site_id: F.site, traded_on: f.date.value || today(), vendor: f.vendor.value.trim() || null, item, amount, due_date: f.due.value || null, memo: f.memo.value.trim() || null };
    if (me) go(e, () => updateRow('materials', me.id, row), '자재비 ' + won(amount) + ' 내역을 고쳤습니다.', reset);
    else go(e, () => createMaterial({ company_id: S.company.id, ...row, paid_on: f.paid.checked ? today() : null }), '자재비 ' + won(amount) + '을 등록했습니다.', reset);
  };
  return fold('mat', '자재비 등록 · 내역 (' + pLabel + ' ' + list.length + '건 · ' + won(sum(list, x => x.amount)) + ')',
    me ? el('div', { class: 'note warn' }, '자재비 내역을 고치는 중입니다: ' + (me.vendor || '거래처 미입력') + ' · ' + me.item) : null,
    el('div', { class: 'row' }, f1('현장', f.site), f1('거래일', f.date), f1('거래처', f.vendor), f1('품목', f.item, '2 1 220px'), f1('금액 (원)', f.amount)),
    el('div', { class: 'row', style: 'align-items:end' }, f1('결제 예정일 (비우면 다음 달 10일)', f.due), f1('비고', f.memo, '2 1 220px'), me ? null : el('label', { class: 'row', style: 'gap:6px;align-items:center;min-height:44px' }, f.paid, '이미 지급함'),
      btn(me ? '수정 저장' : '자재비 저장', 'pri', save, { id: 'mat-save' }), me ? btn('수정 취소', '', () => { st.mat = {}; st.matEdit = ''; render(); }) : null),
    list.length ? table(['거래일', '현장', '거래처', '품목', '공급가', 'VAT', '합계', '지급', ''], list.map(x => { const p = paidRef('mat', x.id), label = siteName(x.site_id) + ' · 자재비 ' + won(x.amount);
      return el('tr', null, td(dshort(x.traded_on)), td(siteName(x.site_id)), td(x.vendor || '거래처 미입력'), td(x.item + (x.memo ? ' · ' + x.memo : '')), td(won(x.amount), 'n'), td(num(vatOf(x.amount)), 'n'), td(won(x.amount + vatOf(x.amount)), 'n'), td(el('span', { class: 'pill ' + (p ? 'confirmed' : 'entered') }, p ? '지급 ' + dshort(p.paid_on) : '미지급')),
        td(p ? btn('지급 취소', 'sm bad', e => undoPay(e, p.id, label)) : el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
          btn('지급 완료', 'sm dark', e => { if (window.confirm(label + '을 지급 완료로 기록할까요? 실제 이체는 되지 않습니다.')) go(e, () => recordPayment({ site: x.site_id, kind: 'mat', ref: x.id, amount: Number(x.amount) }), '지급 완료로 기록했습니다.'); }),
          btn('수정', 'sm', () => startEdit('mat', st, 'matEdit', 'mat', x.id, { site: x.site_id, date: x.traded_on, vendor: x.vendor || '', item: x.item, amount: num(x.amount), due: x.due_date || '', memo: x.memo || '' })),
          btn('삭제', 'sm bad', e => { if (window.confirm(label + ' 내역을 지울까요? 아래 [지운 항목]에서 되살릴 수 있습니다.')) go(e, () => updateRow('materials', x.id, { deleted_at: now() }), '자재비 내역을 지웠습니다.'); })))); }), null, [4, 5, 6])
      : el('div', { class: 'empty' }, '이 기간에 등록된 자재비가 없습니다.'));
}

const eqName = q => (q.kind || '장비') + (q.spec ? ' ' + q.spec : '');
// 작업일보에 월대로 적혔는데 그 현장에 월대 등록이 없는 장비
function rentHints(ids) {
  const M = new Map();
  for (const sid of ids) for (const l of logsOf(sid)) for (const e of l.E) {
    if (!e.monthly || !e.equipment_id || l.off || rentalsOf(sid).some(r => r.equipment_id === e.equipment_id)) continue;
    const k = sid + '|' + e.equipment_id, x = M.get(k); if (!x || l.date < x.date) M.set(k, { sid, eq: e.equipment_id, date: l.date, name: e.name, vendor: e.vendor });
  }
  return [...M.values()];
}
export function rentCard(sites, ids) {
  const ro = isExec();
  const st = S.cost, t = today(), me = st.rentEdit && S.data.rentals.find(x => x.id === st.rentEdit && live(x)); if (!me && st.rentEdit) { st.rentEdit = ''; st.rent = {}; }
  const list = sortBy(S.data.rentals.filter(x => live(x) && ids.includes(x.site_id)), x => x.start_date).reverse();
  if (ro) {
    // 대표 · 보기 전용 — 월대 장비 내역만 조회한다
    const cm0 = t.slice(0, 7);
    return fold('rent', '월대 장비 (' + list.length + '건 · 누계 ' + won(sum(list, x => rentAmt(x, '', t))) + ')',
      el('div', { class: 'sub' }, '월 임차료를 사용일만큼 나누어 매달 장비비에 더합니다 (월 임차료 × 사용일 ÷ 그 달 일수). 월대 등록·수정은 본사가 합니다.'),
      list.length ? table(['현장', '장비', '업체', '월 임차료', '기간', mlabel(cm0) + ' 금액', '누계', ''], list.map(x => el('tr', null, td(siteName(x.site_id)), td(b(x.name)), td(x.vendor || '—'), td(won(x.monthly_rate), 'n'), td(dshort(x.start_date) + '~' + (x.end_date ? dshort(x.end_date) : '사용 중')), td(won(rentAmt(x, cm0 + '-01', t)), 'n'), td(won(rentAmt(x, '', t)), 'n'), td(x.equipment_id ? btn('계약서 보기', 'sm', () => openEquipContractModal(x.equipment_id)) : ''))), null, [3, 5, 6])
        : el('div', { class: 'empty' }, '등록된 월대 장비가 없습니다.'));
  }
  const F = st.rent, eqs = sortBy(S.data.equipment.filter(q => q.active !== false), q => (q.monthly ? '0' : '1') + (q.vendor || '')), hints = me ? [] : rentHints(ids);
  const rate = bind(F, 'rate', moneyInput({ id: 'rent-rate', placeholder: '예: 2,800,000' }));
  const fillRate = () => { const q = eqs.find(x => x.id === F.eq); if (q && Number(q.month_rate)) { rate.value = num(q.month_rate); F.rate = rate.value; } };
  if (!me && !eqs.some(q => q.id === F.eq)) F.eq = '';
  const f = { site: sitePick(F, me ? allSites() : sites, me), eq: el('select', { id: 'rent-eq', value: F.eq || '', disabled: me ? true : null, onchange: e => { F.eq = e.target.value; fillRate(); } }, el('option', { value: '' }, me ? me.name + ' · ' + (me.vendor || '') : '장비를 고르세요'), eqs.map(q => el('option', { value: q.id }, eqName(q) + ' · ' + (q.reg_no || '차량번호 없음') + ' · ' + (q.vendor || '업체') + (q.monthly ? ' · 월대' : '')))),
    start: bind(F, 'start', el('input', { id: 'rent-start', type: 'date' })), end: bind(F, 'end', el('input', { id: 'rent-end', type: 'date' })) };
  const reset = r => { if (r.ok) { st.rent = { site: F.site }; st.rentEdit = ''; render(); } };
  const save = e => {
    const q = eqs.find(x => x.id === F.eq), r = unc(rate.value);
    if (!me && !q) { need(f.eq, '장비를 골라 주세요.'); return; }
    if (!r) { need(rate, '월 임차료를 적어 주세요.'); return; }
    if (!f.start.value) { need(f.start, '임차 시작일을 넣어 주세요.'); return; }
    if (f.end.value && f.end.value < f.start.value) { need(f.end, '종료일이 시작일보다 빠릅니다.'); return; }
    const row = { monthly_rate: r, start_date: f.start.value, end_date: f.end.value || null };
    go(e, () => (me ? updateRow('equipment_rentals', me.id, row) : insertRow('equipment_rentals', { company_id: S.company.id, site_id: F.site, equipment_id: q.id, name: eqName(q), vendor: q.vendor || null, ...row })), (me ? me.name : eqName(q)) + ' 월대 임차를 저장했습니다.', reset);
  };
  const cm = t.slice(0, 7);
  return fold('rent', '월대 장비 (' + list.length + '건 · 누계 ' + won(sum(list, x => rentAmt(x, '', t))) + ')' + (hints.length ? ' · 확인할 장비 ' + hints.length + '대' : ''),
    el('div', { class: 'sub' }, '월 임차료를 사용일만큼 나누어 매달 장비비에 더합니다 (월 임차료 × 사용일 ÷ 그 달 일수). 일대 장비는 작업일보 금액을 씁니다. 임차료가 바뀌면 종료일을 넣고 새로 등록해 주세요.'),
    hints.map(h => el('div', { class: 'note warn' }, siteName(h.sid) + ' · ' + h.name + (h.vendor ? ' (' + h.vendor + ')' : '') + ' — 작업일보에 월대로 적혀 있지만 임차 기간이 등록되지 않아 장비비에 빠져 있습니다. ',
      btn('이 장비 채우기', 'sm', () => { const q = eqs.find(x => x.id === h.eq); st.rent = { site: h.sid, eq: q ? h.eq : '', rate: q && Number(q.month_rate) ? num(q.month_rate) : '', start: h.date }; st.open.rent = true; render(); }))),
    me ? el('div', { class: 'note warn' }, '월대 임차를 고치는 중입니다: ' + me.name) : null,
    el('div', { class: 'row', style: 'align-items:end' }, f1('현장', f.site), f1('장비 (장비 명부에서)', f.eq, '2 1 240px'), f1('월 임차료 (공급가액, 원)', rate), f1('시작일', f.start), f1('종료일 (사용 중이면 비움)', f.end),
      btn(me ? '수정 저장' : '월대 장비 저장', 'pri', save, { id: 'rent-save' }), me ? btn('수정 취소', '', () => { st.rent = {}; st.rentEdit = ''; render(); }) : null),
    list.length ? table(['현장', '장비', '업체', '월 임차료', '기간', mlabel(cm) + ' 금액', '누계', ''], list.map(x => el('tr', null, td(siteName(x.site_id)), td(b(x.name)), td(x.vendor || '—'), td(won(x.monthly_rate), 'n'), td(dshort(x.start_date) + '~' + (x.end_date ? dshort(x.end_date) : '사용 중')), td(won(rentAmt(x, cm + '-01', t)), 'n'), td(won(rentAmt(x, '', t)), 'n'),
      td(el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' }, x.equipment_id ? btn('계약서 보기', 'sm', () => openEquipContractModal(x.equipment_id)) : null,
        btn('수정', 'sm', () => startEdit('rent', st, 'rentEdit', 'rent', x.id, { site: x.site_id, rate: num(x.monthly_rate), start: x.start_date, end: x.end_date || '' })),
        btn('삭제', 'sm bad', e => { if (window.confirm(x.name + ' 월대 임차를 지울까요? 장비비에서 빠집니다. 반납한 장비라면 지우지 말고 종료일을 넣어 주세요.')) go(e, () => updateRow('equipment_rentals', x.id, { deleted_at: now() }), '월대 임차를 지웠습니다.'); }))))), null, [3, 5, 6]) : el('div', { class: 'empty' }, '등록된 월대 장비가 없습니다.'));
}

const CHG_REASON = ['발주처 지시', '현장여건 상이', '설계누락', '기타'], CHG_ST = ['예상', '협의중', ...CHG_DONE];
function chgCard(sites, ids) {
  const ro = isExec();
  const st = S.cost, me = st.chgEdit && S.data.extraWorks.find(x => x.id === st.chgEdit && live(x)); if (!me && st.chgEdit) { st.chgEdit = ''; st.chg = {}; }
  const list = ids.flatMap(id => sortBy(extraOf(id), x => x.created_at).reverse()), done = list.filter(x => CHG_DONE.includes(x.status));
  if (ro) {
    // 대표 · 보기 전용 — 추가공사 내역만 조회한다
    return fold('chg', '추가공사 · 설계변경 (' + list.length + '건 · 도급에 더한 합의액 ' + won(sum(done, x => x.agreed_amt)) + ')',
      el('div', { class: 'sub' }, '추가공사 등록·수정·삭제는 본사가 합니다.'),
      list.length ? table(['현장', '항목', '사유', '예상 금액', '합의 금액', '상태'], list.map(x => el('tr', null, td(siteName(x.site_id)), td(el('div', null, b(x.title), x.memo ? el('div', { class: 'ksub' }, x.memo) : null)), td(x.reason || '—'), td(won(x.est_amt), 'n'), td(won(x.agreed_amt), 'n'), td(el('span', { class: 'chip ' + (CHG_DONE.includes(x.status) ? 'ok' : 'warn') }, x.status)))), null, [3, 4])
        : el('div', { class: 'empty' }, '등록된 추가공사가 없습니다.'));
  }
  const F = st.chg, sel = (key, list) => bind(F, key, el('select', { id: 'chg-' + key }, list.map(v => el('option', { value: v }, v))));
  const f = { site: sitePick(F, me ? allSites() : sites, me), title: bind(F, 'title', el('input', { id: 'chg-title', placeholder: '예: 지하층 배수 보강' })), reason: sel('reason', CHG_REASON), est: bind(F, 'est', moneyInput({ id: 'chg-est', placeholder: '예: 4,200,000' })), agr: bind(F, 'agr', moneyInput({ id: 'chg-agr', placeholder: '예: 3,800,000' })), status: sel('status', CHG_ST), memo: bind(F, 'memo', el('input', { placeholder: '비고' })) };
  const reset = r => { if (r.ok) { st.chg = { site: F.site }; st.chgEdit = ''; render(); } };
  const save = e => {
    const title = f.title.value.trim(), agr = unc(f.agr.value); if (!title) { need(f.title, '추가공사 항목명을 적어 주세요.'); return; }
    if (CHG_DONE.includes(f.status.value) && !agr) { need(f.agr, '합의한 금액을 적어 주세요. 이 금액이 도급에 더해집니다.'); return; }
    const row = { title, reason: f.reason.value, est_amt: unc(f.est.value), agreed_amt: agr, status: f.status.value, memo: f.memo.value.trim() || null };
    go(e, () => (me ? updateRow('extra_works', me.id, row) : insertRow('extra_works', { company_id: S.company.id, site_id: F.site, ...row })), '추가공사를 저장했습니다.', reset);
  };
  return fold('chg', '추가공사 · 설계변경 (' + list.length + '건 · 도급에 더한 합의액 ' + won(sum(done, x => x.agreed_amt)) + ')',
    el('div', { class: 'sub' }, '상태가 "합의"나 "오프라인 정산완료"인 금액만 도급에 더합니다. 그 전까지는 대표 요약의 챙길 일에 "협의 중"으로 나옵니다. 부가세 별도 금액으로 적어 주세요. 소장에게는 보이지 않습니다.'),
    me ? el('div', { class: 'note warn' }, '추가공사를 고치는 중입니다: ' + me.title) : null,
    el('div', { class: 'row' }, f1('현장', f.site), f1('항목명', f.title, '2 1 240px'), f1('사유', f.reason), f1('예상 금액 (원)', f.est), f1('합의 금액 (원)', f.agr)),
    el('div', { class: 'row', style: 'align-items:end' }, f1('진행 상태', f.status), f1('비고', f.memo, '2 1 240px'), btn(me ? '수정 저장' : '추가공사 저장', 'pri', save, { id: 'chg-save' }), me ? btn('수정 취소', '', () => { st.chg = {}; st.chgEdit = ''; render(); }) : null),
    list.length ? table(['현장', '항목', '사유', '예상 금액', '합의 금액', '상태', ''], list.map(x => el('tr', null, td(siteName(x.site_id)), td(el('div', null, b(x.title), x.memo ? el('div', { class: 'ksub' }, x.memo) : null)), td(x.reason || '—'), td(won(x.est_amt), 'n'), td(won(x.agreed_amt), 'n'), td(el('span', { class: 'chip ' + (CHG_DONE.includes(x.status) ? 'ok' : 'warn') }, x.status)),
      td(el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' }, btn('수정', 'sm', () => startEdit('chg', st, 'chgEdit', 'chg', x.id, { site: x.site_id, title: x.title, reason: x.reason || '기타', est: Number(x.est_amt) ? num(x.est_amt) : '', agr: Number(x.agreed_amt) ? num(x.agreed_amt) : '', status: x.status, memo: x.memo || '' })),
        btn('삭제', 'sm bad', e => { if (window.confirm(x.title + ' 기록을 지울까요?')) go(e, () => updateRow('extra_works', x.id, { deleted_at: now() }), '추가공사 기록을 지웠습니다.'); }))))), null, [3, 4]) : el('div', { class: 'empty' }, '등록된 추가공사가 없습니다.'));
}

function carryCard(sites) {
  const st = S.cost; if (!sites.some(s => s.id === st.carrySite)) st.carrySite = sites[0].id;
  const cs = st.carrySite, cr = siteById(cs).carry || {}, m = k => moneyInput({ id: 'carry-' + k, value: cr[k] ? num(cr[k]) : '' });
  const f = { lab: m('lab'), eq: m('eq'), ex: m('ex'), mat: m('mat'), until: el('input', { id: 'carry-until', type: 'date', value: cr.until || '' }) };
  return fold('carry', '도입 전 투입액 (이월) 입력',
    el('div', { class: 'sub' }, '공사 도중에 공무온을 쓰기 시작한 현장은, 그 전까지 들어간 금액을 항목별로 한 번에 넣어 두면 누계에 더해집니다 (지급은 끝난 것으로 봅니다). 금액을 넣은 항목은 기준일까지의 앱 기록을 누계와 결제 대기에서 빼서 두 번 더해지지 않게 합니다. 외주비는 외주 계약에 지난 기성을 등록해 주세요.'),
    el('div', { class: 'row', style: 'align-items:end' }, sites.length > 1 ? f1('현장', el('select', { id: 'carry-site', value: cs, onchange: e => { st.carrySite = e.target.value; render(); } }, sites.map(s => el('option', { value: s.id }, s.name)))) : null,
      f1('노무비', f.lab), f1('장비비', f.eq), f1('경비', f.ex), f1('자재비', f.mat), f1('기준일 (이날까지)', f.until),
      btn('이월 금액 저장', 'dark', e => {
        const v = { carry_lab: unc(f.lab.value), carry_eq: unc(f.eq.value), carry_ex: unc(f.ex.value), carry_mat: unc(f.mat.value) }, tot = v.carry_lab + v.carry_eq + v.carry_ex + v.carry_mat;
        if (tot && !f.until.value) { need(f.until, '기준일을 넣어 주세요. 기준일까지의 기록과 겹치지 않게 계산합니다.'); return; }
        go(e, () => updateFinance(cs, { ...v, carry_until: tot ? f.until.value : null }), siteName(cs) + ' 도입 전 투입액 ' + won(tot) + '을 저장했습니다.');
      }, { id: 'carry-save' })));
}

function goneCard(ids) {
  const pick = (list, t, f) => list.filter(x => !live(x) && ids.includes(x.site_id)).map(x => [t, x, f(x)]);
  const G = [...pick(S.data.materials, 'materials', x => '자재비 ' + x.item + ' ' + won(x.amount)), ...pick(S.data.rentals, 'equipment_rentals', x => '월대 ' + x.name + ' ' + won(x.monthly_rate)), ...pick(S.data.extraWorks, 'extra_works', x => '추가공사 ' + x.title)];
  return G.length ? fold('gone', '지운 항목 ' + G.length + '건', G.map(([t, x, label]) => el('div', { class: 'row', style: 'gap:8px;align-items:center' }, el('span', null, siteName(x.site_id) + ' · ' + label), el('span', { class: 'ksub' }, '지움 ' + dshort(x.deleted_at) + (whoName(x.deleted_by) ? ' · ' + whoName(x.deleted_by) : '')), btn('되살리기', 'sm', e => go(e, () => updateRow(t, x.id, { deleted_at: null }), '되살렸습니다.'))))) : null;
}

/* ===================== 현장소장 ===================== */

function viewCostMgr(tabs) {
  const cm = today().slice(0, 7), wrap = col();
  wrap.append(el('div', null, el('h1', { text: '현장 원가' }), el('div', { class: 'sub' }, '담당 현장에 들어간 노무비·장비비·경비를 봅니다.')));
  if (tabs) wrap.append(tabs);
  wrap.append(el('div', { class: 'note ok' }, '작업일보와 안전관리비에 적은 금액입니다 (보기 전용). 자재비와 지급 처리는 본사가 관리하고, 외주 금액은 [협력업체 금액]에서 봅니다. 금액은 공급가액(부가세 별도).'));
  for (const s of mySites()) {
    const a = siteCost(s.id, ''), m = siteCost(s.id, cm), o = siteOutlook(s.id), cash = cashOf(s.id), D = ['lab', 'eq', 'ex'];
    const label = { lab: '노무비 (직영·인력사무소)', eq: '장비비 (일대 + 월대 일할)', ex: '경비 (현장 경비 + 안전관리비)' };
    wrap.append(el('section', { class: 'card flat', 'data-site-id': s.id },
      el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, s.name), el('div', { class: 'sub' }, a.carry ? '누계에 도입 전 이월 금액이 포함되어 있습니다.' : '누계 = 공무온에 적은 기록의 합계 (도입 전 금액이 있으면 빠져 있습니다)')),
      table(['항목', mfull(cm), '누계'], D.map(k => el('tr', null, td(label[k]), td(won(m[k]), 'n'), td(won(a[k]), 'n'))), el('tr', null, td(b('직영 합계')), td(b(won(sum(D, k => m[k]))), 'n'), td(b(won(sum(D, k => a[k]))), 'n')), [1, 2]),
      el('div', { style: 'padding:10px 16px' },
        el('div', { class: 'stats' }, stat('확인 대기 (미확정 출역·장비)', won(a.pendLab + a.pendEq)), stat('돌려받을 선지급 경비', cash.length + '건 · ' + won(sum(cash, r => r.x.amount)))),
        cash.length ? el('div', { class: 'note warn', style: 'margin-top:10px' }, '돌려받을 선지급 경비 — ' + cash.map(({ x, date }) => dshort(date) + ' ' + cashText(x) + ' ' + won(x.amount)).join(', ')) : null,
        o ? el('div', { class: 'col', style: 'gap:8px;margin-top:10px' }, el('div', { class: 'stats' }, stat('도급 (추가공사 포함)', man(o.rev)), stat('투입 (자재비·외주비 포함)', man(o.cost)), stat('잔여 (도급 − 투입)', man(o.left)), stat('예상 남는 금액' + (o.rev ? ' (' + o.rate + '%)' : ''), man(o.est))), el('div', { class: 'ksub' }, PL_NOTE))
          : el('div', { class: 'ksub', style: 'margin-top:10px' }, '도급금액·예상 남는 금액은 본사 설정에 따라 이 화면에 표시되지 않습니다.'))));
  }
  return wrap;
}

/* ===================== 대표 요약: 현장별 투입 · 결제 · 손익 (보기 전용) ===================== */

export function ceoCostCard() {
  const sites = allSites(), ids = sites.map(s => s.id), pays = payables(ids), t = today();
  const R = sites.map(s => ({ s, o: siteOutlook(s.id), pay: sum(pays.filter(p => p.site === s.id), p => p.amt) }));
  const T = { pay: sum(R, r => r.pay) }; for (const k of ['cost', 'rev', 'left', 'est']) T[k] = sum(R, r => r.o[k]);
  const soon = sum(pays.filter(p => p.due && dayDiff(t, p.due) <= 31), p => p.amt);
  return el('section', { class: 'card flat', id: 'ceo-cost' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '현장별 실제 투입 · 결제 · 손익'), el('div', { class: 'ksub' }, '결제 대기 ' + man(T.pay) + (soon ? ' (한 달 안 기한 ' + man(soon) + ')' : '') + ' · 공급가액 · 보기 전용. 현장을 누르면 세부 내역을 볼 수 있습니다.')),
    R.length ? table(['현장', '실제 투입 금액', '결제 대기', '실제 계약 금액 (최초+변경)', '잔여', '예상 손익', '신호', ''], R.map(({ s, o, pay }) => el('tr', { class: 'click', 'data-site-id': s.id, onclick: () => openSiteCost(s.id) },
      td(el('div', null, b(s.name), el('div', { class: 'ksub' }, KINDS.map((k, i) => ['노무', '장비', '경비', '자재', '외주'][i] + ' ' + man(o.c[k])).join(' · ')))), td(b(man(o.cost)), 'n'), td(man(pay), 'n'), td(man(o.rev), 'n'), td(man(o.left), 'n'), td(el('span', { style: o.est < 0 ? 'color:var(--bad)' : null }, estText(o, man)), 'n'), td(sigEl(o)), td(el('button', { type: 'button', class: 'btn sm', 'aria-label': s.name + ' 원가 세부 보기' }, '보기')))),
      R.length > 1 ? el('tr', null, td(b('합계')), td(b(man(T.cost)), 'n'), td(b(man(T.pay)), 'n'), td(b(man(T.rev)), 'n'), td(b(man(T.left)), 'n'), td(b(man(T.est) + (T.rev ? ' (' + rateOf(T) + '%)' : '')), 'n'), td(''), td('')) : null, [1, 2, 3, 4, 5]) : el('div', { class: 'empty' }, '등록된 현장이 없습니다.'),
    el('div', { class: 'ksub', style: 'padding:8px 16px 12px' }, PL_NOTE));
}
function openSiteCost(sid) {
  const body = el('div', { class: 'col', style: 'gap:16px' }), h3 = t => el('h3', { style: 'margin:0 0 6px' }, t);
  const draw = kd => {
    const ids = [sid], pays = payables(ids), hist = payHist(ids, ''), xs = extraOf(sid);
    body.replaceChildren(
      el('section', null, h3('항목별 투입 (누계)'), el('div', { class: 'col', style: 'gap:10px' }, ...detailBlock(ids, '', kd, draw))),
      el('section', null, h3('추가공사 ' + xs.length + '건'), xs.length ? table(['항목', '예상 금액', '합의 금액', '상태'], xs.map(x => el('tr', null, td(x.title), td(won(x.est_amt), 'n'), td(won(x.agreed_amt), 'n'), td(x.status))), null, [1, 2]) : el('div', { class: 'sub' }, '등록된 추가공사가 없습니다.')),
      el('section', null, h3('결제 대기 ' + pays.length + '건 · ' + won(sum(pays, p => p.amt))), payTable(pays, false)),
      el('section', null, h3('지급 내역 ' + histTotal(hist)), histTable(hist, false)));
  };
  draw('lab');
  openModal(siteName(sid) + ' · 원가 세부 (보기 전용)', body);
}
