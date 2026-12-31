// 협력업체(외주) 계약 · 변경 · 기성 · 지급 · 계약서 파일 + 거래처 명부
//   본사: 등록·수정 / 대표: 보기만 / 소장: 담당 현장의 업체별 계약금액·지급액·잔액만 (서버가 그 값만 보낸다)
//   금액은 모두 공급가액(부가세 별도). 계약금액은 변경계약 반영 후 금액.
import { S } from '../state.js?v=20261231-7';
import { el, col, stat, table, td, today, addD, dayDiff, dshort, dlabel, won, num, unc, moneyInput, flash, sortBy, openModal, closeModal, downloadCsv, venKey } from '../util.js?v=20261231-7';
import { live, rentAmt } from '../cost.js?v=20261231-7';
import { isHQ, isExec, execMode, allSites, mySites, siteName, memberByUserId, man } from '../derive.js?v=20261231-7';
import { loadSubs, createSubContract, uploadSubFile, addSubChange, insertRow, updateRow, getSignedUrl } from '../data.js?v=20261231-7';
import { BUCKET } from '../config.js?v=20261231-7';
import { render, reloadNow } from '../shell.js?v=20261231-7';
import { secHead, siteBarHTML } from './exec_common.js?v=20261231-7';

const sum = (list, f) => list.reduce((t, x) => t + (Number(f(x)) || 0), 0);
const vatOf = n => Math.floor((n || 0) * 0.1);
const whoName = uid => (memberByUserId(uid) || {}).name || '';
const digits = s => String(s || '').replace(/\D/g, '');
const bizFmt = s => { const d = digits(s); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5) : ''; };

/* ===================== 계산 ===================== */

function groupBy(list) {
  const m = new Map();
  for (const x of list) { if (!m.has(x.contract_id)) m.set(x.contract_id, []); m.get(x.contract_id).push(x); }
  return id => m.get(id) || [];
}

// 계약마다 변경·기성·지급·파일을 묶고 합계를 낸다.
function contracts() {
  const D = S.data, ven = new Map(D.vendors.map(v => [v.id, v]));
  const ch = groupBy(D.subChanges), cl = groupBy(D.subClaims), py = groupBy(D.subPays), fl = groupBy(D.subFiles);
  return D.subs.map(k => {
    const claims = sortBy(cl(k.id).filter(live), c => c.no), pays = sortBy(py(k.id).filter(live), p => p.paid_on);
    const changes = ch(k.id), amt = Number(k.amount) || 0;
    const conf = sum(claims, c => (c.status === '확정' ? c.conf_amount : 0)), paid = sum(pays, p => p.amount);
    return {
      id: k.id, k, v: ven.get(k.vendor_id) || { name: '(업체)' }, amt, conf, paid, claims, pays, changes, unpaid: Math.max(0, conf - paid),  // 선급금이 있는 계약은 0원
      files: fl(k.id).filter(live), orig: changes.length ? Number(changes[0].amount_before) : amt,
      rate: amt ? Math.round(conf / amt * 1000) / 10 : 0,
      wait: claims.some(c => c.status === '청구' || c.status === '상신'),
      gone: { claims: cl(k.id).filter(c => !live(c)), pays: py(k.id).filter(p => !live(p)), files: fl(k.id).filter(f => !live(f)) },
    };
  });
}
export const liveContracts = () => sortBy(contracts().filter(c => live(c.k)), c => c.k.site_id + c.k.created_at);
const totals = list => ({ amt: sum(list, c => c.amt), conf: sum(list, c => c.conf), paid: sum(list, c => c.paid), unpaid: sum(list, c => c.unpaid) });

// 지급기한(참고): 아직 다 지급하지 않은 가장 오래된 확정 기성의 확정일 + 60일
export function dueOf(c) {
  let cum = 0;
  for (const x of c.claims) {
    if (x.status !== '확정') continue;
    cum += Number(x.conf_amount) || 0;
    if (cum > c.paid) { const due = addD(x.confirmed_on, 60); return { no: x.no, due, d: dayDiff(today(), due), unpaid: c.unpaid }; }
  }
  return null;
}
function dueChip(c) {
  const x = dueOf(c); if (!x) return el('span', { class: 'ksub' }, '—');
  return el('span', { class: 'chip ' + (x.d < 0 ? 'bad' : x.d <= 14 ? 'warn' : ''), title: x.no + '회 기성 확정일부터 60일 · 기한 ' + dshort(x.due) }, x.d < 0 ? (-x.d) + '일 지남' : 'D-' + x.d);
}
const period = k => (k.start_date || k.end_date ? (k.start_date ? dshort(k.start_date) : '') + '~' + (k.end_date ? dshort(k.end_date) : '') : '');
// 원 단위 금액 묶음: 넓은 화면은 나란히, 휴대폰은 한 줄에 하나씩 (금액이 잘리거나 밀리지 않게)
const sums = pairs => el('div', { style: 'display:flex;flex-wrap:wrap;gap:2px 28px' }, pairs.map(([k, v]) => el('div', { style: 'flex:1 1 200px;display:flex;justify-content:space-between;gap:10px;padding:5px 0;white-space:nowrap' }, el('span', { class: 'sub' }, k), el('b', null, v))));

/* ===================== 저장 공통 ===================== */

// 저장하는 동안 버튼을 잠그고, 끝나면 바뀐 자료(기본: 외주)만 다시 불러와 화면을 새로 그린다.
export async function run(btn, job, okMsg, after, refresh = refreshSubs) {
  btn.disabled = true;
  let res;
  try { res = await job(); } catch (e) { res = { ok: false, message: (e && e.message) || String(e) }; }
  if (!res.ok) { btn.disabled = false; flash(res.message, 'bad'); if (!res.saved) return; }
  else flash(okMsg);
  await refresh();
  if (after) after(res);
}
export async function refreshSubs() {
  try { await loadSubs(); } catch (e) { flash('외주 자료를 불러오지 못했습니다: ' + ((e && e.message) || e), 'bad'); }
  render();
}

const FILE_ACCEPT = '.pdf,.hwp,.hwpx,.doc,.docx,image/*';
function filePick(label, onFile) {
  const inp = el('input', { type: 'file', accept: FILE_ACCEPT, 'aria-label': label, onchange: e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { flash('파일이 20MB보다 큽니다. 용량을 줄여 다시 올려 주세요.', 'warn'); return; }
    onFile(f, inp);
  } });
  return el('label', { class: 'btn sm filebtn' }, label, inp);
}
function fileLink(f) {
  const a = el('a', { class: 'thumb-link', href: '#', target: '_blank', rel: 'noopener' }, f.name);
  getSignedUrl(BUCKET.subs, f.path).then(url => { a.href = url; }).catch(() => { a.removeAttribute('href'); a.textContent = f.name + ' (불러오기 실패)'; });
  return a;
}

/* ===================== 외주 현황 (본사) ===================== */

export function viewSubs(tabs, embedded) {
  // 대표는 본사 모드에서 본사 화면을, 현장소장 모드에서 소장 화면(전체 현장·보기 전용)을 본다
  return (isHQ() || (isExec() && execMode() !== 'manager')) ? viewSubsHq(tabs, embedded) : viewSubsMgr(tabs);
}

function viewSubsHq(tabs, embedded) {
  // v=20261231-4 — 시제품(app.html v4.18) subSheetHTML 구조: sitebar(선택 현장) + 4 외주(협력업체)·도급계약 secHead + 표 + 거래처 명부
  const ro = isExec();   // 대표 · 보기 전용 — 등록·변경·확정·지급·삭제 버튼을 숨긴다
  const st = S.sub, sites = allSites();
  if (!sites.length) return el('div', { class: 'card empty' }, '현장을 먼저 등록하면 외주 계약을 넣을 수 있습니다.');
  if (!st.site || !sites.some(s => s.id === st.site)) st.site = sites[0].id;
  const sid = st.site;
  const every = liveContracts(), list = every.filter(c => c.k.site_id === sid), T = totals(list);
  const vatT = list.reduce((t, c) => t + vatOf(c.amt), 0);
  const wrap = col();

  wrap.append(siteBarHTML(sites, sid, id => { st.site = id; render(); }));
  if (tabs) wrap.append(tabs);

  const right = el('span', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' },
    el('span', { class: 'chip or', id: 'reg-sub-count' }, list.length + '건'),
    ro ? el('span', { class: 'chip' }, '조회 전용')
      : el('button', { type: 'button', class: 'btn sm', id: 'ven-open-btn', onclick: () => {
        st.venOpen = true; render();
        setTimeout(() => { const n = document.getElementById('ven-card'); if (n) { try { n.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { n.scrollIntoView(); } } }, 30);
      } }, '거래처 명부'),
    ro ? null : el('button', { type: 'button', class: 'btn pri sm', id: 'btn-add-sub', onclick: () => openNewSubModal() }, '+ 외주 도급계약 등록'));

  const chgChip = c => {
    if (!c.changes.length) return el('span', { class: 'ksub' }, '—');
    const ch = sortBy(c.changes, x => String(x.changed_on || x.created_at || ''))[c.changes.length - 1];
    const d = (Number(ch.amount_after) || 0) - (Number(ch.amount_before) || 0);
    return el('span', { class: 'chip', title: (ch.reason || '') + ' · ' + dshort(ch.changed_on || ch.created_at || '') },
      (ch.changed_on || ch.created_at ? dlabel(String(ch.changed_on || ch.created_at).slice(0, 10)).replace(/^(\d+)월 (\d+)일.*$/, '$1/$2') + ' ' : '')
      + (d >= 0 ? '+' : '−') + num(Math.abs(d)) + (ch.reason ? ' · ' + ch.reason : ''));
  };

  const rows = list.map(c => el('tr', { class: 'click', 'data-sub-id': c.id, onclick: () => openSub(c.id) },
    td(el('div', null, el('b', null, c.v.name), c.wait ? el('div', null, el('span', { class: 'pill entered' }, '기성 확인 대기')) : null)),
    td(c.k.trade),
    td(won(c.amt), 'n'), td(num(vatOf(c.amt)), 'n'), td(won(c.amt + vatOf(c.amt)), 'n'),
    td(chgChip(c)),
    td(won(c.conf), 'n'), td(won(c.paid), 'n'),
    td(el('b', { style: c.unpaid > 0 ? 'color:var(--bad)' : null }, won(c.unpaid)), 'n'),
    td(ro ? el('span', { class: 'ksub' }, '조회만')
      : el('button', { type: 'button', class: 'btn sm', id: 'sub-chg-' + c.id, 'aria-label': c.v.name + ' ' + c.k.trade + ' 변경계약 · 기성 · 지급 관리', onclick: e => { e.stopPropagation(); openSub(c.id); } }, '변경계약'))));
  const b = v => el('b', null, v);
  const foot = el('tr', null, td(b('합계 ' + list.length + '건')), td(''), td(b(won(T.amt)), 'n'), td(b(num(vatT)), 'n'), td(b(won(T.amt + vatT)), 'n'), td(''),
    td(b(won(T.conf)), 'n'), td(b(won(T.paid)), 'n'), td(b(won(T.unpaid)), 'n'), td(''));

  const csv = () => {
    const h = ['현장', '협력업체', '사업자번호', '공종', '계약 시작', '계약 종료', '최초 계약금액', '변경 후 계약금액(공급가액)', '부가세', '합계', '변경계약 횟수', '기성 확정 누계', '기성률(%)', '지급 누계', '미지급 기성', '잔액(계약-지급)', '지급기한(참고)'];
    const L = list.map(c => { const x = dueOf(c); return [siteName(c.k.site_id), c.v.name, bizFmt(c.v.biz_no), c.k.trade, c.k.start_date || '', c.k.end_date || '', c.orig, c.amt, vatOf(c.amt), c.amt + vatOf(c.amt), c.changes.length, c.conf, c.rate, c.paid, c.unpaid, c.amt - c.paid, x ? x.due : '']; });
    downloadCsv('공무온_외주현황_' + today() + '_' + siteName(sid) + '.csv', [h, ...L]);
  };

  wrap.append(el('section', { class: 'card regsec', id: 'reg-sub' },
    secHead(1, '외주(협력업체) · 도급계약', '업체·공종·계약금액 등록과 변경계약 기록 — 기성 확정·지급은 기성·외주 탭과 연동됩니다', right),
    list.length
      ? el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { class: 'tbl', id: 'sub-list-table' },
        el('thead', null, el('tr', null, ['업체', '공종', '계약 공급가액', '부가세 (10%)', '계약 합계 (VAT 포함)', '최근 변경계약', '기성 확정 (공급가)', '기지급액', '잔액', ''].map((h, i) => el('th', { class: i >= 2 && i <= 8 ? 'n' : null }, h)))),
        el('tbody', null, rows), el('tfoot', null, foot)))
      : el('div', { class: 'empty', style: 'margin-top:8px' }, '등록된 외주 도급계약이 없습니다.'),
    el('div', { class: 'row', style: 'gap:4px 18px;margin-top:8px;flex-wrap:wrap', id: 'sub-summary' },
      el('span', { class: 'ksub' }, '계약 합계(공급가) ' + won(T.amt)), el('span', { class: 'ksub' }, '기성 확정(공급가) ' + won(T.conf)),
      el('span', { class: 'ksub' }, '기지급 ' + won(T.paid)), el('span', { class: 'ksub' }, '잔액 ' + won(T.amt - T.paid)),
      el('span', { class: 'ksub' }, '미지급(확정−지급) ' + won(T.unpaid)),
      el('span', { style: 'flex:1 1 auto' }),
      el('button', { type: 'button', class: 'btn sm', id: 'sub-csv', disabled: list.length ? null : true, onclick: csv }, 'CSV 다운로드')),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '부가세 10% 별도(합계 = 공급가 + Math.floor(공급가 × 10%)) · 기성 탭 외주 현황표에 3열로 표시됩니다. 행을 누르면 변경계약·기성·지급·계약서를 관리합니다.')));

  const gone = contracts().filter(c => !live(c.k) && c.k.site_id === sid);
  if (gone.length) wrap.append(el('section', { class: 'card' }, el('details', null, el('summary', null, '지운 계약 ' + gone.length + '건'),
    table(['현장', '협력업체', '공종', '계약금액', '지운 날', ''], gone.map(c => el('tr', null, td(siteName(c.k.site_id)), td(c.v.name), td(c.k.trade), td(won(c.amt), 'n'), td(dshort(c.k.deleted_at) + (whoName(c.k.deleted_by) ? ' · ' + whoName(c.k.deleted_by) : '')),
      td(ro ? '' : el('button', { type: 'button', class: 'btn sm', onclick: e => run(e.target, () => updateRow('sub_contracts', c.id, { deleted_at: null }), c.v.name + ' 계약을 되살렸습니다.') }, '되살리기')))), null, [3]))));
  wrap.append(vendorCard(ro));
  return wrap;
}

// 외주 계약 등록 — 시제품 openRegSub 모달 구조. 다시 그려져도 적던 값이 남도록 입력값을 S.sub.form 에 둔다.
export function openNewSubModal() {
  if (isExec()) return;
  const st = S.sub, F = st.form, sites = allSites(), every = liveContracts();
  const bind = (key, node) => { if (F[key] != null) node.value = F[key]; node.addEventListener('input', () => { F[key] = node.value; }); return node; };
  if (!sites.some(s => s.id === F.site)) F.site = st.site || (sites[0] || {}).id || '';
  const f = {
    site: el('select', { id: 'sub-site', value: F.site, onchange: e => { F.site = e.target.value; } }, sites.map(s => el('option', { value: s.id }, s.name))),
    vendor: bind('vendor', venIn({ id: 'sub-vendor', placeholder: '상호 몇 글자를 적고 고르세요' }, '외주')),
    trade: bind('trade', el('input', { id: 'sub-trade', placeholder: '예: 철근콘크리트 공사' })),
    start: bind('start', el('input', { id: 'sub-start', type: 'date' })), end: bind('end', el('input', { id: 'sub-end', type: 'date' })),
    amount: moneyInput({ id: 'sub-amount', placeholder: '예: 320,000,000', value: F.amount || '' }),
    memo: bind('memo', el('input', { id: 'sub-memo', placeholder: '예: 골조 일괄' })),
  };
  const vatOut = el('div', { class: 'sub' });
  const drawVat = () => { const a = unc(f.amount.value); vatOut.textContent = '부가세 ' + won(vatOf(a)) + ' · 합계 ' + won(a + vatOf(a)); };
  f.amount.addEventListener('input', () => { F.amount = f.amount.value; drawVat(); });
  drawVat();
  // 지난 계약 불러오기: 업체·공종·비고만 채운다. 금액과 기간은 새로 적는다.
  const past = sortBy(every, c => c.k.created_at).reverse();
  const from = past.find(c => c.id === F.from);
  const fill = id => {
    const c = past.find(x => x.id === id);
    F.from = c ? id : '';
    if (c) { F.vendor = c.v.name; F.trade = c.k.trade; F.memo = c.k.memo || ''; }
    closeModal(); openNewSubModal();
  };
  const nameEl = el('span', { class: 'sub' }, st.file ? st.file.name : '계약서 미첨부');
  const save = el('button', { type: 'button', class: 'btn pri', id: 'sub-save', onclick: () => {
    const vname = f.vendor.value.trim(); if (!vname) { flash('협력업체 상호를 적어 주세요.', 'warn'); f.vendor.focus(); return; }
    const amount = unc(f.amount.value); if (!amount) { flash('계약금액(공급가액)을 적어 주세요.', 'warn'); f.amount.focus(); return; }
    if (f.end.value && f.start.value && f.end.value < f.start.value) { flash('계약 종료일이 시작일보다 빠릅니다.', 'warn'); f.end.focus(); return; }
    const known = vendorBook().get(venKey(vname)), reg = known && known.id;
    const trade = f.trade.value.trim() || (known && known.trade ? known.trade + ' 공사' : '');
    if (!trade) { flash('공종(계약 범위)을 적어 주세요.', 'warn'); f.trade.focus(); return; }
    if (!reg && !window.confirm(vname + '은(는) 명부에 없는 업체입니다. 명부에 함께 등록하고 계약을 저장할까요?')) return;
    run(save, () => createSubContract({ company_id: S.company.id, site_id: f.site.value, vendor_name: vname, trade, start_date: f.start.value || null, end_date: f.end.value || null, amount, memo: f.memo.value.trim() }, st.file),
      vname + ' 외주 계약(' + won(amount) + ')을 등록했습니다.', () => { S.sub.form = { site: f.site.value }; S.sub.file = null; closeModal(); refreshSubs(); });
  } }, '도급계약 등록');
  if (!sites.length) { flash('현장을 먼저 등록하면 외주 계약을 넣을 수 있습니다.', 'warn'); return; }
  const body = el('div', { class: 'col', id: 'sub-new', style: 'gap:10px' },
    el('div', { class: 'sub' }, siteName(F.site) + ' · 계약 → 기성 → 지급 (금액은 공급가액 기준, 부가세 별도)'),
    past.length ? el('label', { class: 'f', style: 'flex:none' }, '지난 계약 불러오기',
      el('select', { id: 'sub-from', onchange: e => fill(e.target.value) }, el('option', { value: '' }, '불러오지 않음'), past.map(c => el('option', { value: c.id, selected: c.id === F.from }, c.v.name + ' · ' + c.k.trade + ' · ' + siteName(c.k.site_id)))),
      el('div', { class: 'sub' }, from ? siteName(from.k.site_id) + ' 계약(' + won(from.amt) + ')에서 업체·공종·비고를 채웠습니다. 현장·기간·금액을 확인해 주세요.' : '업체·공종·비고를 채웁니다. 금액과 기간은 새로 적습니다.')) : null,
    el('div', { class: 'row' }, el('label', { class: 'f' }, '현장', f.site), el('label', { class: 'f' }, '업체명', f.vendor), el('label', { class: 'f', style: 'flex:2 1 220px' }, '공종 (계약 범위)', f.trade)),
    el('div', { class: 'row', style: 'align-items:start' }, el('label', { class: 'f' }, '착공일', f.start), el('label', { class: 'f' }, '준공일', f.end), el('label', { class: 'f' }, '계약금액 (원, 공급가액)', f.amount, vatOut)),
    el('div', { class: 'row', style: 'align-items:end' }, el('label', { class: 'f', style: 'flex:2 1 240px' }, '계약 메모', f.memo),
      el('div', { class: 'row', style: 'gap:8px;align-items:center' }, filePick('계약서 첨부', file => { st.file = file; nameEl.textContent = file.name; }), nameEl)),
    el('div', { class: 'ksub' }, '등록하면 기성 탭의 외주 현황에 계약금액·기지급액·잔액이 생기고, 현장소장이 [본사에 기성 청구 요청]을 올릴 수 있습니다.'),
    el('div', { class: 'ksub' }, '계약서는 PDF·한글·워드·사진, 20MB까지. 비공개로 보관하며 본사와 대표만 열 수 있습니다.'));
  openModal('외주(협력업체) · 도급계약 등록', body, [el('button', { type: 'button', class: 'btn', id: 'sub-cancel', onclick: closeModal }, '취소'), save]);
  setTimeout(() => { const v = document.getElementById('sub-vendor'); if (v) v.focus(); }, 30);
}
/* ===================== 미지급금 지급 처리 (부분 · 전액) ===================== */

export function openSubPay(c) {
  if (isExec()) return;   // 대표 · 보기 전용
  const unpaid = Math.max(0, c.unpaid || 0);
  if (!(unpaid > 0)) { flash('미지급금이 없습니다.', 'warn'); return; }
  const amtInp = moneyInput({ id: 'sp-amount', value: num(unpaid), 'aria-label': '지급 금액 (원)' });
  const dateInp = el('input', { id: 'sp-date', type: 'date', value: today(), 'aria-label': '지급일' });
  const memoInp = el('input', { id: 'sp-memo', placeholder: '예: 2회 기성 전액 지급 / 부분 지급', 'aria-label': '지급 메모' });
  const hint = el('div', { class: 'note', id: 'sp-hint' });
  const quick = (label, ratio) => el('button', { type: 'button', class: 'btn sm', onclick: () => { amtInp.value = num(Math.round(unpaid * ratio)); paint(); } }, label);
  const paint = () => {
    const a = Math.round(unc(amtInp.value)); const rest = Math.max(0, unpaid - a);
    hint.className = 'note ' + (a > unpaid ? 'bad' : rest === 0 ? 'ok' : 'warn');
    hint.textContent = a > unpaid ? ('입력 금액이 미지급금 ' + won(unpaid) + '을 넘습니다.') : ('저장하면 기지급액이 ' + won(a) + ' 늘고 미지급금은 ' + won(rest) + (rest === 0 ? ' (전액 지급 완료)' : ' (부분 지급 — 잔여 미지급)') + '이 됩니다.');
  };
  amtInp.addEventListener('input', paint); paint();
  openModal(c.v.name + ' · ' + c.k.trade + ' — 미지급금 지급 처리', el('div', { class: 'col', style: 'gap:10px' },
    el('div', { class: 'mbase' }, '확정 기성 ' + won(c.conf) + ' · 기지급 ' + won(c.paid) + ' · 미지급금 ' + won(unpaid),
      el('span', { class: 'ksub' }, '공급가 기준(부가세 별도) — VAT ' + num(vatOf(unpaid)) + ' · 합계 ' + num(unpaid + vatOf(unpaid)) + ' · 미지급금은 공급가 기준으로 기록합니다')),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '지급일', dateInp), el('label', { class: 'f' }, '지급 금액 (원)', amtInp), el('label', { class: 'f', style: 'flex:2 1 200px' }, '메모', memoInp)),
    el('div', { class: 'row', style: 'gap:6px;align-items:center' }, quick('전액 지급', 1), quick('50% 부분', 0.5), el('span', { class: 'ksub', style: 'flex:1 1 200px' }, '금액을 고치면 부분 지급이 됩니다. 실제 이체는 하지 않고 기록만 남깁니다.')),
    hint),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'),
     el('button', { type: 'button', class: 'btn pri', id: 'sp-save', onclick: async ev => {
       const a = Math.round(unc(amtInp.value));
       if (!(a > 0)) { flash('지급 금액을 적어 주세요.', 'warn'); amtInp.focus(); return; }
       if (a > unpaid) { flash('지급 금액이 미지급금보다 큽니다.', 'warn'); amtInp.focus(); return; }
       ev.target.disabled = true;
       const res = await insertRow('sub_payments', { contract_id: c.id, paid_on: dateInp.value || today(), amount: a, memo: memoInp.value.trim() || (a === unpaid ? '전액 지급' : '부분 지급') });
       ev.target.disabled = false;
       if (!res.ok) { flash(res.message, 'bad'); return; }
       closeModal();
       flash(c.v.name + ' 미지급금 ' + won(a) + ' 지급 처리 — 기지급 ' + won(c.paid + a) + ' · 잔여 미지급 ' + won(unpaid - a) + '.');
       await refreshSubs();
     } }, '지급 처리 저장')]);
  const mb = document.querySelector('#modal .mbox'); if (mb) mb.id = 'subpay-modal';
}

/* ===================== 계약 상세 (본사 관리 · 대표 보기) ===================== */

export function openSub(id) {
  const c0 = contracts().find(c => c.id === id); if (!c0) return;
  const hq = isHQ() && !isExec(), body = el('div', { class: 'col', style: 'gap:16px' });   // 대표(exec)는 보기 전용
  const h3 = t => el('h3', { style: 'margin:0 0 6px' }, t);
  const draw = () => {
    const c = contracts().find(x => x.id === id);
    if (!c || !live(c.k)) { closeModal(); return; }
    const { k, v } = c, due = dueOf(c);
    const go = (btn, job, msg) => run(btn, job, msg, draw);
    const act = (label, cls, fn) => el('button', { type: 'button', class: 'btn sm ' + cls, onclick: e => fn(e.target) }, label);

    // 계약 정보 · 계약서
    const info = el('section', null,
      el('div', { class: 'sub' }, [siteName(k.site_id), k.trade, period(k), v.biz_no ? '사업자 ' + bizFmt(v.biz_no) : '', v.ceo ? '대표 ' + v.ceo : '', v.phone].filter(Boolean).join(' · ')),
      sums([['계약금액 (공급가액)', won(c.amt)], ['부가세 포함', won(c.amt + vatOf(c.amt))], ['기성 확정 (' + c.rate + '%)', won(c.conf)], ['지급 누계', won(c.paid)], ['미지급 기성', won(c.unpaid)], ['잔액 (계약−지급)', won(c.amt - c.paid)]]),
      k.memo ? el('div', { class: 'sub', style: 'margin-top:8px' }, '비고 · ' + k.memo) : null,
      due ? el('div', { class: 'note ' + (due.d < 0 ? 'bad' : due.d <= 14 ? 'warn' : 'ok'), style: 'margin-top:8px' }, '미지급 기성 ' + won(due.unpaid) + ' · ' + due.no + '회 기성 지급기한(참고) ' + dshort(due.due) + (due.d < 0 ? ' · ' + (-due.d) + '일 지났습니다.' : ' · D-' + due.d)) : null);
    if (hq) {
      const e = { trade: el('input', { value: k.trade }), start: el('input', { type: 'date', value: k.start_date || '' }), end: el('input', { type: 'date', value: k.end_date || '' }), memo: el('input', { value: k.memo || '' }) };
      info.append(el('details', null, el('summary', null, '공종·기간·비고 고치기'),
        el('div', { class: 'row', style: 'align-items:end' }, el('label', { class: 'f', style: 'flex:2 1 200px' }, '공종', e.trade), el('label', { class: 'f' }, '시작일', e.start), el('label', { class: 'f' }, '종료일', e.end), el('label', { class: 'f', style: 'flex:2 1 200px' }, '비고', e.memo),
          act('저장', 'dark', btn => {
            if (!e.trade.value.trim()) { flash('공종을 적어 주세요.', 'warn'); return; }
            if (e.start.value && e.end.value && e.end.value < e.start.value) { flash('계약 종료일이 시작일보다 빠릅니다.', 'warn'); return; }
            go(btn, () => updateRow('sub_contracts', id, { trade: e.trade.value.trim(), start_date: e.start.value || null, end_date: e.end.value || null, memo: e.memo.value.trim() || null }), '계약 정보를 저장했습니다.');
          }))));
    }
    const files = el('section', null, h3('계약서 파일 ' + c.files.length + '개'),
      c.files.length ? c.files.map(f => el('div', { class: 'row', style: 'gap:8px;align-items:center;margin-bottom:6px' }, fileLink(f), el('span', { class: 'ksub' }, dshort(f.created_at) + (whoName(f.created_by) ? ' · ' + whoName(f.created_by) : '')),
        hq ? act('삭제', 'bad', btn => { if (window.confirm(f.name + ' 파일을 목록에서 지울까요? 아래 [지운 항목]에서 되살릴 수 있습니다.')) go(btn, () => updateRow('sub_files', f.id, { deleted_at: new Date().toISOString() }), '계약서 파일을 목록에서 지웠습니다.'); }) : null))
        : el('div', { class: 'sub' }, '첨부한 계약서가 없습니다.'),
      hq ? filePick('계약서 추가', (file, inp) => { flash('계약서를 올리는 중입니다…'); go(inp, () => uploadSubFile(k, file), '계약서를 보관했습니다.'); }) : null);

    // 변경계약
    const chSec = el('section', null, h3('변경계약 기록 ' + c.changes.length + '건'),
      el('div', { class: 'sub' }, v.name + ' · 현재 계약금액 ' + won(c.amt) + '원'),
      c.changes.length ? table(['변경일', '변경 전', '변경 후', '증감', '사유', '처리'], c.changes.map(x => { const d = x.amount_after - x.amount_before; return el('tr', null, td(dshort(x.changed_on)), td(won(x.amount_before), 'n'), td(won(x.amount_after), 'n'), td((d >= 0 ? '+' : '') + num(d), 'n'), td(x.reason), td(whoName(x.created_by))); }), null, [1, 2, 3])
        : el('div', { class: 'sub' }, '변경계약 없음 (최초 계약금액 ' + won(c.amt) + ')'));
    if (hq) {
      const x = { date: el('input', { type: 'date', value: today() }), after: moneyInput({ placeholder: '변경 후 금액' }), reason: el('input', { placeholder: '예: 설계변경 반영' }) };
      chSec.append(el('div', { class: 'row', style: 'align-items:end;margin-top:8px' }, el('label', { class: 'f' }, '변경일', x.date), el('label', { class: 'f' }, '변경 후 금액 (원)', x.after), el('label', { class: 'f', style: 'flex:2 1 220px' }, '변경 사유', x.reason),
        el('button', { type: 'button', class: 'btn', onclick: () => { x.after.value = ''; x.reason.value = ''; } }, '취소'),
        el('button', { type: 'button', class: 'btn dark', onclick: ev => {
          const after = unc(x.after.value); if (!after) { flash('변경 후 금액을 적어 주세요.', 'warn'); x.after.focus(); return; }
          if (after === c.amt) { flash('지금 계약금액과 같습니다.', 'warn'); return; }
          const reason = x.reason.value.trim(); if (!reason) { flash('변경 사유를 적어 주세요.', 'warn'); x.reason.focus(); return; }
          go(ev.target, () => addSubChange(id, c.amt, after, x.date.value || today(), reason), '변경계약을 반영했습니다. 계약금액 ' + won(c.amt) + ' → ' + won(after));
        } }, '변경계약 저장')));
    }

    // 기성 청구 · 확정 (v=20261231-4 — ①접수 '청구' → ②현장소장 검토·상신 '상신' → ③본사·대표 승인 '확정' / '반려')
    const clSec = el('section', null, h3('기성 청구 · 확정 (확정 누계 ' + won(c.conf) + ', 기성률 ' + c.rate + '%)'),
      c.claims.length ? table(['회차', '청구일', '청구액', '소장 검토 · 확정액', '상태', ''], c.claims.map(x => {
        const done = x.status === '확정', submitted = x.status === '상신', rejected = x.status === '반려';
        const rev = x.review_amount != null ? Number(x.review_amount) : null;
        const cin = done || !hq ? null : moneyInput({ value: num(submitted ? (rev != null ? rev : x.req_amount) : x.req_amount), style: 'width:140px;min-height:36px', 'aria-label': x.no + '회 확정액' });
        const statusTxt = done ? '확정 ' + dshort(x.confirmed_on || '') + (whoName(x.confirmed_by) ? ' · ' + whoName(x.confirmed_by) : '')
          : submitted ? '② 현장 검토 완료 · 본사 상신' + (x.review_name ? ' · ' + x.review_name : '')
            : rejected ? '반려' + (x.review_memo ? ' — ' + x.review_memo : '') : '① 확인 대기';
        return el('tr', null, td(x.no + '회'), td(dshort(x.claimed_on)), td(won(x.req_amount), 'n'),
          td(done ? won(x.conf_amount) : el('div', null,
            (submitted || rejected) ? el('div', { class: 'ksub', style: 'margin-bottom:2px' }, '소장 검토 ' + (rev != null ? won(rev) : '—') + (x.review_memo ? ' · ' + x.review_memo : '')) : null, cin || '—'), 'n'),
          td(el('span', { class: 'pill ' + (done ? 'confirmed' : 'entered') }, statusTxt)),
          td(!hq ? '' : done ? act('확정 취소', '', btn => { if (window.confirm(x.no + '회 기성 확정을 취소할까요?')) go(btn, () => updateRow('sub_claims', x.id, { status: '청구', conf_amount: 0, confirmed_on: null }), x.no + '회 기성 확정을 취소했습니다.'); })
            : el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
              act(submitted ? '승인 (확정)' : '확정', 'pri', btn => { const cv = unc(cin.value); if (!cv) { flash('확정액을 적어 주세요.', 'warn'); cin.focus(); return; } go(btn, () => updateRow('sub_claims', x.id, { status: '확정', conf_amount: cv, confirmed_on: today() }), x.no + '회 기성 ' + won(cv) + '을 확정했습니다.'); }),
              submitted ? act('반려', '', btn => { if (window.confirm(x.no + '회 청구를 반려할까요? 현장소장이 다시 검토·상신할 수 있습니다.')) go(btn, () => updateRow('sub_claims', x.id, { status: '반려', conf_amount: 0, confirmed_on: null }), x.no + '회 청구를 반려했습니다.'); }) : null,
              rejected ? act('재접수', '', btn => go(btn, () => updateRow('sub_claims', x.id, { status: '청구' }), x.no + '회 청구를 접수 상태로 되돌렸습니다.')) : null,
              !submitted ? act('삭제', 'bad', btn => { if (window.confirm(x.no + '회 청구를 지울까요?')) go(btn, () => updateRow('sub_claims', x.id, { deleted_at: new Date().toISOString() }), x.no + '회 청구를 지웠습니다.'); }) : null)));
      }), null, [2, 3]) : el('div', { class: 'sub' }, '기성 청구 없음'));
    if (hq) {
      const x = { date: el('input', { type: 'date', value: today() }), req: moneyInput({ placeholder: '청구액 (공급가액)' }) };
      clSec.append(el('div', { class: 'row', style: 'align-items:end;margin-top:8px' }, el('label', { class: 'f' }, '청구일', x.date), el('label', { class: 'f' }, '청구액 (원)', x.req),
        el('button', { type: 'button', class: 'btn', onclick: ev => {
          const req = unc(x.req.value); if (!req) { flash('청구액을 적어 주세요.', 'warn'); x.req.focus(); return; }
          go(ev.target, () => insertRow('sub_claims', { contract_id: id, claimed_on: x.date.value || today(), req_amount: req }), '기성 청구 ' + won(req) + '을 등록했습니다. 확정액을 확인해 확정해 주세요.');
        } }, '기성 청구 등록')));
    }

    // 지급
    const pySec = el('section', null, h3('지급 내역 (지급 누계 ' + won(c.paid) + ')'),
      c.pays.length ? table(['지급일', '지급액', '비고', '처리', ''], c.pays.map(p => el('tr', null, td(dshort(p.paid_on)), td(won(p.amount), 'n'), td(p.memo || ''), td(whoName(p.created_by)),
        td(hq ? act('삭제', 'bad', btn => { if (window.confirm(dshort(p.paid_on) + ' 지급 ' + won(p.amount) + '을 지울까요?')) go(btn, () => updateRow('sub_payments', p.id, { deleted_at: new Date().toISOString() }), '지급 내역을 지웠습니다.'); }) : ''))), null, [1])
        : el('div', { class: 'sub' }, '지급 내역 없음'));
    if (hq) {
      const x = { date: el('input', { type: 'date', value: today() }), amount: moneyInput({ placeholder: '지급액 (공급가액)' }), memo: el('input', { placeholder: '예: 2회 기성' }) };
      pySec.append(el('div', { class: 'row', style: 'align-items:end;margin-top:8px' }, el('label', { class: 'f' }, '지급일', x.date), el('label', { class: 'f' }, '지급액 (원)', x.amount), el('label', { class: 'f', style: 'flex:2 1 200px' }, '비고', x.memo),
        el('button', { type: 'button', class: 'btn dark', onclick: ev => {
          const a = unc(x.amount.value); if (!a) { flash('지급액을 적어 주세요.', 'warn'); x.amount.focus(); return; }
          if (c.paid + a > c.conf && !window.confirm('지급 누계(' + won(c.paid + a) + ')가 확정 기성(' + won(c.conf) + ')보다 많아집니다. 선급금 등으로 맞으면 저장하세요. 저장할까요?')) return;
          go(ev.target, () => insertRow('sub_payments', { contract_id: id, paid_on: x.date.value || today(), amount: a, memo: x.memo.value.trim() || null }), won(a) + ' 지급을 기록했습니다.');
        } }, '지급 등록')));
    }

    // 지운 항목 되살리기
    const G = [...c.gone.claims.map(x => ['sub_claims', x, '기성 청구 ' + won(x.req_amount) + ' (' + dshort(x.claimed_on) + ')']), ...c.gone.pays.map(x => ['sub_payments', x, '지급 ' + won(x.amount) + ' (' + dshort(x.paid_on) + ')']), ...c.gone.files.map(x => ['sub_files', x, '계약서 ' + x.name])];
    const goneSec = hq && G.length ? el('details', null, el('summary', null, '지운 항목 ' + G.length + '건'), G.map(([t, x, label]) => el('div', { class: 'row', style: 'gap:8px;align-items:center;margin-bottom:6px' }, el('span', null, label), el('span', { class: 'ksub' }, '지움 ' + dshort(x.deleted_at)), act('되살리기', '', btn => go(btn, () => updateRow(t, x.id, { deleted_at: null }), '되살렸습니다.'))))) : null;
    body.replaceChildren(...[info, files, chSec, clSec, pySec, goneSec].filter(Boolean));
  };
  draw();
  openModal(c0.v.name + ' · ' + c0.k.trade + (hq ? '' : ' (보기 전용)'), body, hq ? [el('button', { type: 'button', class: 'btn bad', onclick: e => {
    if (!window.confirm('이 외주 계약을 목록에서 지울까요? 변경·기성·지급 기록은 남아 있고, 아래쪽 [지운 계약]에서 되살릴 수 있습니다.')) return;
    run(e.target, () => updateRow('sub_contracts', id, { deleted_at: new Date().toISOString() }), '외주 계약을 지웠습니다.', closeModal);
  } }, '계약 삭제')] : null);
}

/* ===================== 현장소장: 계약금액·지급액·잔액만 ===================== */

function viewSubsMgr(tabs) {
  const wrap = col();
  wrap.append(el('div', null, el('h1', { text: '외주 계약 현황' }), el('div', { class: 'sub' }, '담당 현장의 협력업체 금액을 봅니다.')));
  if (tabs) wrap.append(tabs);
  wrap.append(el('div', { class: 'note ok' }, '담당 현장의 협력업체별 계약금액·지급액·잔액입니다 (보기 전용). 계약 등록·변경·기성·지급과 계약서는 본사가 관리합니다. 금액은 공급가액(부가세 별도)이며 변경계약이 반영된 금액입니다.'));
  const b = v => el('b', null, v);
  const box = (head, amt, paid) => el('div', { class: 'mgr-sub', style: 'padding:12px 20px;border-top:1px solid var(--line, #E5E8EE)' }, head, sums([['계약금액', won(amt)], ['지급액', won(paid)], ['잔액', won(amt - paid)]]));
  // 소장은 서버가 내려준 요약(subSum)을, 대표(exec)의 「현장소장」 보기 모드는 전체 계약 자료에서 같은 모양으로 만들어 보여 준다
  const mgrSum = S.data.subSum || [];
  const listOf = sid => (mgrSum.length ? mgrSum.filter(x => x.site_id === sid)
    : liveContracts().filter(c => c.k.site_id === sid).map(c => ({ site_id: sid, vendor: c.v.name, trade: c.k.trade, amount: c.amt, paid: c.paid })));
  for (const s of mySites()) {
    const list = listOf(s.id), amt = sum(list, x => x.amount), paid = sum(list, x => x.paid);
    wrap.append(el('section', { class: 'card flat' },
      el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, s.name), el('div', { class: 'sub' }, '외주 ' + list.length + '건')),
      list.length ? [...list.map(x => box(el('div', null, b(x.vendor), el('span', { class: 'ksub' }, ' · ' + x.trade)), x.amount, x.paid)), list.length > 1 ? box(b('합계 ' + list.length + '건'), amt, paid) : null]
        : el('div', { class: 'empty' }, '이 현장에 등록된 외주 계약이 없습니다.')));
  }
  return wrap;
}

/* ===================== 대표 요약: 협력업체 외주 현황 (보기 전용) ===================== */

export function ceoSubCard() {
  const all = liveContracts(), T = totals(all), b = v => el('b', null, v);
  const rows = allSites().map(s => [s, all.filter(c => c.k.site_id === s.id)]).filter(([, L]) => L.length).map(([s, L]) => {
    const t = totals(L);
    return el('tr', { class: 'click', onclick: () => openSiteSubs(s.id) }, td(b(s.name)), td(L.length + '건', 'n'), td(man(t.amt), 'n'), td(man(t.paid), 'n'), td(man(t.amt - t.paid), 'n'), td(man(t.unpaid), 'n'),
      td(el('button', { type: 'button', class: 'btn sm', 'aria-label': s.name + ' 외주 계약 보기' }, '보기')));
  });
  return el('section', { class: 'card flat', id: 'ceo-subs' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '협력업체 외주 현황'), el('div', { class: 'ksub' }, '현장을 누르면 업체별 계약·기성·지급·계약서를 볼 수 있습니다 (보기 전용). 공급가액, 변경계약 반영 기준. 월별 투입비에는 확정 기성이 들어갑니다.')),
    rows.length ? table(['현장', '계약', '계약금액', '지급 누계', '잔액', '미지급 기성', ''], rows,
      el('tr', null, td(b('합계')), td(b(all.length + '건'), 'n'), td(b(man(T.amt)), 'n'), td(b(man(T.paid)), 'n'), td(b(man(T.amt - T.paid)), 'n'), td(b(man(T.unpaid)), 'n'), td('')), [1, 2, 3, 4, 5]) : el('div', { class: 'empty' }, '등록된 외주 계약이 없습니다.'));
}
function openSiteSubs(sid) {
  const L = liveContracts().filter(c => c.k.site_id === sid);
  openModal(siteName(sid) + ' · 외주 계약 ' + L.length + '건', table(['협력업체', '공종', '계약금액', '기성 확정', '지급 누계', '잔액', ''], L.map(c => el('tr', { class: 'click', onclick: () => openSub(c.id) },
    td(el('b', null, c.v.name)), td(c.k.trade), td(won(c.amt), 'n'), td(won(c.conf) + ' (' + c.rate + '%)', 'n'), td(won(c.paid), 'n'), td(won(c.amt - c.paid), 'n'), td(el('button', { type: 'button', class: 'btn sm' }, '열기')))), null, [2, 3, 4, 5]));
}

/* ===================== 거래처 명부: 한 번 등록하거나 거래한 업체를 모든 현장에서 불러오기 (같은 회사 안) ===================== */

const VEN_K = ['외주', '자재', '장비', '안전관리비'];
// 등록한 거래처에 자재비·장비·안전관리비 기록에 적힌 업체명을 합쳐서 보여 준다.
function vendorBook() {
  const B = new Map(), byId = {}, D = S.data;
  const blank = (key, name) => ({ key, id: '', name, biz_no: '', ceo: '', phone: '', trade: '', kinds: new Set(), lines: [] });
  for (const v of D.vendors.filter(live)) {
    const key = venKey(v.name); byId[v.id] = key;
    B.set(key, Object.assign(blank(key, v.name), { id: v.id, biz_no: v.biz_no || '', ceo: v.ceo || '', phone: v.phone || '', trade: v.trade || '' }));
  }
  const at = name => { const n = String(name || '').trim(); if (!n) return null; const key = venKey(n); if (!B.has(key)) B.set(key, blank(key, n)); return B.get(key); };
  const add = (r, kind, x) => { if (!r) return null; r.kinds.add(kind); const l = Object.assign({ kind, n: 1, amt: 0, date: '' }, x); r.lines.push(l); return l; };
  for (const c of liveContracts()) {
    const dates = [c.k.start_date, String(c.k.created_at).slice(0, 10), ...c.claims.map(x => x.confirmed_on || x.claimed_on), ...c.pays.map(p => p.paid_on)].filter(d => d && d <= today()).sort();
    add(B.get(byId[c.k.vendor_id]), '외주', { site: c.k.site_id, what: c.k.trade, date: dates.pop() || '', amt: c.conf, c });
  }
  for (const x of D.safetyItems) if (x.status !== 'rej') add(at(x.vendor), '안전관리비', { site: x.site_id, what: x.name || x.cat, date: x.spent_date || '', amt: Number(x.amount) || 0 });
  const logs = new Map(D.dailyLogs.map(l => [l.id, l])), E = new Map(); // 일대 장비: 현장·업체·장비별로 묶는다
  for (const e of D.logEquipment) {
    const l = logs.get(e.log_id); if (!l || l.is_off || e.monthly) continue;
    const r = at(e.vendor); if (!r) continue;
    const ek = [r.key, l.site_id, e.name].join('|');
    if (!E.has(ek)) E.set(ek, add(r, '장비', { site: l.site_id, what: e.name || '장비', n: 0 }));
    const x = E.get(ek); x.n++; x.amt += Number(e.amount) || 0; if (l.log_date > x.date) x.date = l.log_date;
  }
  for (const x of D.rentals.filter(live)) add(at(x.vendor), '장비', { site: x.site_id, what: x.name + ' (월대)', date: x.end_date && x.end_date < today() ? x.end_date : today() < x.start_date ? x.start_date : today(), amt: rentAmt(x, '', today()) });
  for (const x of D.materials.filter(live)) add(at(x.vendor), '자재', { site: x.site_id, what: x.item, date: x.traded_on, amt: Number(x.amount) || 0 });
  if (!isManager()) for (const q of D.equipment) { const r = at(q.vendor); if (r) { r.kinds.add('장비'); r.biz_no = r.biz_no || q.biz_no || ''; r.ceo = r.ceo || q.ceo || ''; r.phone = r.phone || q.vphone || q.op_phone || ''; if (q.kind) (r.eqKinds = r.eqKinds || new Set()).add(q.kind); } }
  for (const r of B.values()) {
    r.amt = sum(r.lines, l => l.amt); r.last = r.lines.reduce((m, l) => (l.date > m ? l.date : m), ''); r.sites = new Set(r.lines.map(l => l.site));
    // 주력 공종·품목 기본값 — 거래 기록(장비 종류·자재 품목·외주 공종·안전관리비 항목)에서 추출 (명부에 값이 없을 때만)
    if (!r.trade) {
      const uniq = a => [...new Set(a.filter(Boolean))];
      const eqK = uniq([...((r.eqKinds) || []), ...r.lines.filter(l => l.kind === '장비').map(l => String(l.what || '').split(' (')[0].split(' ')[0])]);
      const etc = uniq(r.lines.filter(l => l.kind !== '장비').map(l => String(l.what || '').split(' ')[0]));
      r.trade = [...eqK, ...etc].slice(0, 4).join(' · ');
    }
  }
  return B;
}
const isManager = () => !isHQ() && !isExec();

// 업체 이름 입력칸: 몇 글자만 적으면 명부·거래 기록에서 골라 넣는다. 소장에게는 담당 현장 기록에 있는 이름만 나온다.
export function venIn(props, first) {
  return el('input', Object.assign({ autocomplete: 'off', list: 'ven-dl', onfocus: () => {
    let dl = document.getElementById('ven-dl'); if (!dl) document.body.append(dl = el('datalist', { id: 'ven-dl' }));
    const L = [...vendorBook().values()].sort((a, b) => (b.kinds.has(first) - a.kinds.has(first)) || a.name.localeCompare(b.name, 'ko'));
    dl.replaceChildren(...L.map(r => el('option', { value: r.name }, isHQ() ? [[...r.kinds].join('·'), r.trade].filter(Boolean).join(' · ') : '')));
  } }, props));
}

const vendorRow = r => ({ company_id: S.company.id, name: r.name.trim(), biz_no: digits(r.biz_no) || null, ceo: (r.ceo || '').trim() || null, phone: (r.phone || '').trim() || null, trade: (r.trade || '').trim() || null });
const badBiz = v => { const d = digits(v.value); if (!d || d.length === 10) return false; flash('사업자등록번호는 숫자 10자리입니다.', 'warn'); v.focus(); return true; };
const fieldsOf = r => ({ name: el('input', { placeholder: '예: 대성철콘(주)', value: r.name || '' }), biz_no: el('input', { placeholder: '000-00-00000', inputmode: 'numeric', value: bizFmt(r.biz_no) }), ceo: el('input', { placeholder: '대표자', value: r.ceo || '' }), phone: el('input', { placeholder: '010-0000-0000', inputmode: 'tel', value: r.phone || '' }), trade: el('input', { placeholder: '예: 철근콘크리트', value: r.trade || '' }) });
const valuesOf = f => ({ name: f.name.value, biz_no: f.biz_no.value, ceo: f.ceo.value, phone: f.phone.value, trade: f.trade.value });
const fieldRow = f => [el('label', { class: 'f', style: 'flex:2 1 200px' }, '상호', f.name), el('label', { class: 'f' }, '사업자등록번호', f.biz_no), el('label', { class: 'f' }, '대표자', f.ceo), el('label', { class: 'f' }, '연락처', f.phone), el('label', { class: 'f' }, '주력 공종·품목', f.trade)];

function openVendor(key) {
  const r = vendorBook().get(key); if (!r) return;
  const lines = sortBy(r.lines, l => l.date).reverse(), ks = r.lines.filter(l => l.c).map(l => l.c);
  const body = el('div', { class: 'col', style: 'gap:16px' },
    el('section', null,
      el('div', { class: 'row', style: 'gap:6px' }, r.id ? el('span', { class: 'chip ok' }, '명부 등록') : el('span', { class: 'chip warn' }, '명부 미등록 (거래 기록에만 있음)'), VEN_K.filter(k => r.kinds.has(k)).map(k => el('span', { class: 'chip' }, k))),
      el('div', { class: 'stats', style: 'margin-top:8px' }, stat('거래 현장', r.sites.size + '곳'), stat('거래금액 누계', man(r.amt)), stat('외주 계약', ks.length + '건 · ' + man(totals(ks).amt)), stat('최근 거래일', r.last ? dshort(r.last) : '—'))),
    el('section', null, el('h3', { style: 'margin:0 0 6px' }, '거래 이력 (모든 현장)'),
      lines.length ? table(['현장', '구분', '내용', '최근 거래일', '거래금액', ''], lines.map(l => el('tr', null, td(siteName(l.site)), td(el('b', null, l.kind)),
        td(el('div', null, l.what + (l.kind === '장비' && l.n > 1 ? ' · ' + l.n + '회' : ''), l.c ? el('div', { class: 'ksub' }, '계약 ' + won(l.c.amt) + ' · 지급 ' + won(l.c.paid) + ' · 잔액 ' + won(l.c.amt - l.c.paid)) : null)), td(l.date ? dshort(l.date) : '—'), td(won(l.amt), 'n'),
        td(l.c ? el('div', { style: 'display:grid;gap:6px' }, el('button', { type: 'button', class: 'btn sm', onclick: () => openSub(l.c.id) }, '계약 보기'), isExec() ? null : el('button', { type: 'button', class: 'btn sm pri', onclick: () => {
          S.sub.form = { site: S.sub.form.site, from: l.c.id, vendor: l.c.v.name, trade: l.c.k.trade, memo: l.c.k.memo || '' }; S.sub.open = true; closeModal(); render();
          const n = document.getElementById('sub-new'); if (n) n.scrollIntoView({ block: 'center' });
        } }, '새 계약에 쓰기')) : ''))), null, [4]) : el('div', { class: 'sub' }, '아직 거래 기록이 없습니다.'),
      el('div', { class: 'ksub', style: 'margin-top:6px' }, '외주는 확정한 기성, 장비는 일대 기록과 월대 일할(오늘까지) 금액입니다. 공급가액(부가세 별도).')));
  if (r.id && !isExec()) {
    const f = fieldsOf(r);
    body.append(el('section', null, el('h3', { style: 'margin:0 0 6px' }, '업체 정보'), el('div', { class: 'row', style: 'align-items:end' }, fieldRow(f),
      el('button', { type: 'button', class: 'btn dark', onclick: e => {
        if (!f.name.value.trim()) { flash('상호를 적어 주세요.', 'warn'); f.name.focus(); return; }
        if (badBiz(f.biz_no)) return;
        const { company_id, ...patch } = vendorRow(valuesOf(f));
        run(e.target, () => updateRow('vendors', r.id, patch), patch.name + ' 정보를 저장했습니다.', res => { if (res.ok) openVendor(venKey(patch.name)); });
      } }, '정보 저장'))));
  }
  openModal(r.name, body, (r.id || isExec()) ? null : [el('button', { type: 'button', class: 'btn pri', onclick: e => run(e.target, () => insertRow('vendors', vendorRow(r)), r.name + '을(를) 명부에 넣었습니다.', () => openVendor(key)) }, '명부에 넣기')]);
}

function vendorCard(ro) {
  const st = S.sub, B = sortBy([...vendorBook().values()], r => r.name), nReg = B.filter(r => r.id).length, f = fieldsOf(st.ven);
  for (const k in f) f[k].addEventListener('input', () => { st.ven[k] = f[k].value; });
  const rows = B.map(r => {
    const tr = el('tr', { class: 'click', onclick: () => openVendor(r.key) }, td(el('div', null, el('b', null, r.name), r.id ? null : el('div', null, el('span', { class: 'pill entered' }, '명부 미등록')))), td(VEN_K.filter(k => r.kinds.has(k)).join('·') || '—'), td(bizFmt(r.biz_no) || '—'), td(r.phone || '—'), td(r.trade || '—'), td(r.sites.size + '곳', 'n'), td(won(r.amt), 'n'), td(r.last ? dshort(r.last) : '—'),
      td(el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' }, el('button', { type: 'button', class: 'btn sm', 'aria-label': r.name + ' 거래 이력' }, '이력'),
        ro ? null : r.id ? el('button', { type: 'button', class: 'btn sm bad', 'aria-label': r.name + ' 삭제', onclick: e => {
          e.stopPropagation();
          if (!window.confirm(r.name + '을(를) 명부에서 지울까요?' + (r.lines.length ? ' 거래 기록은 남아서 목록에는 "명부 미등록"으로 보입니다.' : ''))) return;
          run(e.target, () => updateRow('vendors', r.id, { deleted_at: new Date().toISOString() }), '명부에서 지웠습니다.');
        } }, '삭제') : el('button', { type: 'button', class: 'btn sm pri', onclick: e => { e.stopPropagation(); run(e.target, () => insertRow('vendors', vendorRow(r)), r.name + '을(를) 명부에 넣었습니다.'); } }, '명부에 넣기'))));
    tr.dataset.q = [r.name, bizFmt(r.biz_no), r.biz_no, r.trade, r.ceo, [...r.kinds].join(' ')].join(' ').toLowerCase();
    return tr;
  });
  const none = el('div', { class: 'sub', hidden: true }, '찾는 업체가 없습니다.');
  const filt = () => { const q = st.q.trim().toLowerCase(); let n = 0; for (const tr of rows) { tr.hidden = !!q && !tr.dataset.q.includes(q); if (!tr.hidden) n++; } none.hidden = n > 0 || !rows.length; };
  filt();
  // 미등록 업체 일괄 등록 — 기본정보(연락처·주력 공종·품목)가 원본 거래 기록에서 확인되는 업체만 등록하고, 없는 곳은 미등록으로 따로 남긴다.
  const unreg = B.filter(r => !r.id);
  const unregInfo = unreg.filter(r => r.phone || r.trade);
  const unregPlain = unreg.length - unregInfo.length;
  return el('section', { class: 'card', id: 'ven-card' }, el('details', { open: st.venOpen || null, ontoggle: e => { st.venOpen = e.target.open; } },
    el('summary', null, '거래처 명부 (' + B.length + '곳' + (B.length > nReg ? ' · 미등록 ' + (B.length - nReg) + '곳' : '') + ')' + (ro ? '' : ' · 등록')),
    el('div', { class: 'col', style: 'gap:10px;padding-top:8px' },
      el('div', { class: 'sub' }, '한 번 등록하거나 거래한 업체는 모든 현장의 외주 계약·자재비·안전관리비·장비 입력에서 이름 몇 글자로 불러올 수 있습니다. 행을 누르면 현장별 거래 이력이 나옵니다 (본사만 보임).'),
      ro ? null : el('div', { class: 'row', style: 'align-items:center;gap:8px 12px' }, fieldRow(f)),
      ro ? null : el('div', { class: 'row', style: 'align-items:center;gap:8px 12px' }, el('button', { type: 'button', class: 'btn dark', id: 'ven-save', onclick: e => {
        if (!f.name.value.trim()) { flash('상호를 적어 주세요.', 'warn'); f.name.focus(); return; }
        if (badBiz(f.biz_no)) return;
        const row = vendorRow(valuesOf(f));
        run(e.target, () => insertRow('vendors', row), row.name + '을(를) 거래처로 등록했습니다.', () => { S.sub.ven = {}; render(); });
      } }, '거래처 저장'),
        unregInfo.length ? el('button', { type: 'button', class: 'btn pri', id: 'ven-bulk-open', onclick: () => openBulkVendor(unregInfo) }, '기본정보 있는 미등록 일괄 등록 (' + unregInfo.length + '곳)') : null,
        unreg.length ? el('span', { class: 'ksub', id: 'ven-bulk-note' }, '기본정보(연락처·주력 공종·품목)가 확인되는 ' + unregInfo.length + '곳은 일괄 등록 가능 · 확인되는 기본정보가 없는 ' + unregPlain + '곳은 미등록으로 따로 둡니다.') : null),
      B.length ? el('label', { class: 'f', style: 'flex:none' }, '명부 검색', el('input', { id: 'ven-q', type: 'search', placeholder: '상호·사업자번호·공종으로 검색', value: st.q, oninput: e => { st.q = e.target.value; filt(); } })) : null,
      B.length ? table(['상호', '구분', '사업자번호', '연락처', '주력 공종·품목', '거래 현장', '거래금액', '최근 거래', ''], rows, null, [5, 6]) : el('div', { class: 'empty' }, '등록된 거래처가 없습니다.'), none)));
}

// 미등록 업체 일괄 등록 — 기본정보(연락처·주력 공종·품목)가 원본 거래 기록에서 확인되는 곳만 기본값으로 채워 한 번에 등록한다.
// 기본정보가 없는 업체는 이 목록에 넣지 않고 '명부 미등록'으로 따로 둔다 (임의로 채우지 않음).
function openBulkVendor(list) {
  const rows = list.map(r => ({
    r,
    name: el('input', { value: r.name || '', 'aria-label': r.name + ' 상호', style: 'min-width:150px' }),
    biz_no: el('input', { value: bizFmt(r.biz_no) || '', inputmode: 'numeric', 'aria-label': r.name + ' 사업자등록번호', style: 'min-width:110px' }),
    ceo: el('input', { value: r.ceo || '', 'aria-label': r.name + ' 대표자', style: 'min-width:80px' }),
    phone: el('input', { value: r.phone || '', inputmode: 'tel', 'aria-label': r.name + ' 연락처', style: 'min-width:120px' }),
    trade: el('input', { value: r.trade || '', 'aria-label': r.name + ' 주력 공종·품목', style: 'min-width:140px' }),
  }));
  const status = el('div', { class: 'note', id: 'ven-bulk-status' },
    '원본(장비 명부·자재/외주/안전관리비 거래 기록)에서 확인되는 값만 기본값으로 채웠습니다. 확인되지 않은 칸은 빈칸이며 그대로 등록됩니다. 틀린 값이 있으면 등록 전에 고쳐 주세요.');
  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'ven-bulk-save' }, '미등록 ' + rows.length + '곳 일괄 등록');
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true; saveBtn.textContent = '등록 중…';
    let ok = 0; const fail = [];
    for (const x of rows) {
      const name = x.name.value.trim();
      if (!name) continue;
      const d = digits(x.biz_no.value);
      if (d && d.length !== 10) { fail.push(name + ' (사업자번호 10자리 아님)'); continue; }
      const res = await insertRow('vendors', {
        company_id: S.company.id, name, biz_no: d || null,
        ceo: x.ceo.value.trim() || null, phone: x.phone.value.trim() || null, trade: x.trade.value.trim() || null,
      });
      if (res.ok) ok++; else fail.push(name + ' (' + res.message + ')');
    }
    flash(ok + '곳을 거래처 명부에 등록했습니다.' + (fail.length ? ' 실패 ' + fail.length + '곳: ' + fail.slice(0, 3).join(', ') : ''),
      fail.length ? 'warn' : 'ok');
    closeModal();
    await reloadNow();
  });
  const body = el('div', { class: 'col', style: 'gap:10px' },
    el('div', { class: 'sub' }, '거래 기록에서 연락처·주력 공종·품목이 확인되는 미등록 업체 ' + rows.length + '곳을 거래처 명부(vendors)에 한 번에 등록합니다. 기본정보가 없는 업체는 목록에서 빼고 미등록으로 따로 둡니다.'),
    status,
    table(['상호', '사업자등록번호', '대표자', '연락처', '주력 공종·품목'],
      rows.map(x => el('tr', null, td(x.name), td(x.biz_no), td(x.ceo), td(x.phone), td(x.trade)))));
  openModal('기본정보 있는 미등록 업체 일괄 등록 (' + rows.length + '곳)', body,
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), saveBtn]);
}
