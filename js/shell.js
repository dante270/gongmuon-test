// 앱 셸 (v4.6 1차 이식) — 3역할(대표·본사·소장) 메뉴 분리 · PC 상단 1단 탭 + 호버 드롭다운 · 모바일 상단 2줄 칩
//   본사(hq): 계약 | 서류 | 확인·마감 | 현장일보 | 경비·영수증 | 안전관리비 | 기성·외주·추가공사
//   소장(manager): 현장일보 | 경비·영수증 | 안전관리비 | 기성·외주·추가공사
//   대표(exec, 보기 전용): 상단 보기 모드 스위치 [대표 | 본사 | 현장소장]
//     · 대표(기본): 경영 현황 | 원가·기성 (2탭) · 본사: 본사 탭 7개 · 현장소장: 소장 탭 4개 — 모든 모드 읽기 전용(쓰기 버튼 숨김)
import { S, emptyData, emptySub, emptyCost, emptyDaily, emptyReceipt, emptyBill, emptyDocs, emptySheets, emptyLedger, emptyDbSearch } from './state.js?v=20261231-8';
import { sb } from './client.js?v=20261231-8';
import { loadAll, fetchMemberships, fetchCompany } from './data.js?v=20261231-8';
import { el, $, flash, today } from './util.js?v=20261231-8';
import { isHQ, isExec, mySites, pendingLogCount, pendingDocCount, gongmuBadgeCount, roleLabel } from './derive.js?v=20261231-8';
import { PLAN_LABEL } from './config.js?v=20261231-8';
import { renderAuth, renderOnboarding, hideAuth, renderRecovery } from './views/auth.js?v=20261231-8';
import { viewCheck } from './views/check.js?v=20261231-8';
import { viewCeo } from './views/ceo.js?v=20261231-8';
import { viewDaily } from './views/daily.js?v=20261231-8';
import { viewReceipt } from './views/receipt.js?v=20261231-8';
import { viewBill } from './views/bill.js?v=20261231-8';
import { viewDocs } from './views/docs.js?v=20261231-8';
import { viewLabor } from './views/labor.js?v=20261231-8';
import { viewGongmu } from './views/gongmu.js?v=20261231-8';
import { viewReport } from './views/report.js?v=20261231-8';
import { viewContractsTab } from './views/contracts_tab.js?v=20261231-8';
import { viewMoney } from './views/money.js?v=20261231-8';
import { viewLedger } from './views/ledger.js?v=20261231-8';
import { viewSubs } from './views/subcon.js?v=20261231-8';
import { viewCost } from './views/cost.js?v=20261231-8';

/* ===================== 역할별 탭 정의 ===================== */

// 본사 탭 7개 — 대표(exec)는 상단 보기 모드 스위치 [본사]로 이 탭을 읽기 전용으로 연다
// v=20261231-4 — 시제품 v4.15 탭 순서: '확인·마감'이 본사 첫 번째 탭 (기본 진입)
const HQ_TABS = [
  ['check', '확인·마감', '확인'],
  ['contracts', '계약', '계약'],
  ['docs', '서류', '서류'],
  ['daily', '현장일보', '일보'],
  ['receipt', '경비·영수증', '영수증'],
  ['safety', '안전관리비', '안전비'],
  ['bill', '기성·외주·추가공사', '기성'],
];

export const ROLE_TABS = {
  exec: [['ceo', '경영 현황', '경영'], ['money', '원가·기성', '원가']],
  hq: HQ_TABS,
  manager: [
    ['daily', '현장일보', '일보'],
    ['contracts', '계약', '계약'],                 // v=20261231-4 · 시제품 v4.17: 현장일보와 경비·영수증 사이 '계약'(근로계약·장비계약) 탭
    ['receipt', '경비·영수증', '영수증'],
    ['safety', '안전관리비', '안전비'],
    ['bill', '기성·외주·추가공사', '기성'],
  ],
};

// 탭별 하위 시트 — 계약 관리(본사·대표): 원도급 계약 / 근로계약 / 장비계약 / 외주 도급계약
// (2026-12-30 사용자 확정: 명칭 고정 — 「근로계약」 / 「장비계약」)
export const CONTRACT_SHEETS = [['site', '현장 · 원도급 등록'], ['labor', '노무 등록·근로계약'], ['equip', '장비 등록·임대차계약'], ['sub', '외주(협력업체)·도급계약']];
// 현장소장(manager)은 본인 배정 현장 기준으로 「근로계약」과 「장비계약」만 연다.
// (원도급 계약과 외주 도급계약은 본사 전용으로 유지)
export const CONTRACT_MGR_SHEETS = [['labor', '근로계약'], ['equip', '장비계약']];
export const DOC_SHEETS = [['docs', '근로계약 · 마감 · 사진대지'], ['labor', '노무비 · 장비 집계'], ['report', '신고 자료'], ['ledger', '경리 내보내기']];
// v=20261231-4 — 시제품 v4.18: 본사 「기성·외주·추가공사」는 하위 시트 없이 한 화면(① 실행예산 대비표 ② 외주·도급·지급 ③ 추가공사·설계변경) + 탭 드롭다운 점프 메뉴

// 대표(exec)는 보기 모드(대표/본사/현장소장)에 따라 탭 구성을 바꾼다 — isExec() 는 그대로 true 라 쓰기는 항상 막힌다
export const execViewMode = () => (isExec() ? (S.execMode || 'exec') : isHQ() ? 'hq' : 'manager');
export const myRole = () => execViewMode();
export const roleTabs = () => ROLE_TABS[myRole()] || ROLE_TABS.hq;
export const allowedTab = t => roleTabs().some(x => x[0] === t) || (isHQ() && t === 'ceo');   // 본사는 대표 경영 현황을 미리보기로 열 수 있다 (탭에는 안 보임)
export const tabSheets = t => {
  const role = myRole();
  if (t === 'contracts') return role === 'hq' ? CONTRACT_SHEETS : role === 'manager' ? CONTRACT_MGR_SHEETS : [];
  if (t === 'docs') return role === 'hq' ? DOC_SHEETS : [];
  return [];   // v=20261231-4 — 기성·외주·추가공사(본사·소장)·경비·영수증(본사·소장)·안전관리비는 시트 없이 한 화면 + 섹션 바로가기

};

// v=20261231-4 — 시제품(app.html v4.18) 탭 호버 드롭다운: 화면 안 섹션으로 바로가는 메뉴(경영 현황 · 원가·기성 · 확인·마감 · 기성·외주·추가공사 · 경비·영수증)
export const TAB_JUMPS = {
  ceo: [['sec-exec-sum', '전 현장 요약', 1], ['sec-exec-unpaid', '미지급금 처리 현황', 2], ['sec-exec-approve', '최종 승인 필요', 3], ['sec-exec-alert', '예산 초과 경보', 4]],
  money: [['sec-budget', '실행예산 대비표', 1], ['sec-subk', '외주 · 도급 · 지급', 2], ['sec-chg', '추가공사 · 설계변경', 3]],
  check: [['conf-pending', '확인 대기', 1], ['conf-alerts', '안전관리비 증빙 누락', 2], ['conf-done', '끝난 것 · 확정', 3]],
  safety: [['sec-safety-table', '구매목록 및 영수증', 1], ['sec-safety-rec', '지급 및 사용현황', 2], ['sec-safety-fix', '누락보완', 3], ['sec-safety-print', '정산마감 · 제출서류 인쇄', 4]],
};
const BILL_JUMPS_HQ = [['sec-budget', '실행예산 대비표', 1], ['sec-subk', '외주 · 도급 · 지급', 2], ['sec-chg', '추가공사 · 설계변경', 3]];
const BILL_JUMPS_MGR = [['sec-budget', '실행예산 대비표', 1], ['sec-flow', '기성 청구 검토 · 상신', 2], ['sec-subk-so', '외주 계약 현황', 3], ['sec-chg', '추가공사 · 설계변경', 4]];
const RECEIPT_JUMPS_HQ = [['sec-exp-pend', '소장 경비 확인 · 정산', 1], ['sec-ocr', '영수증 · 거래명세서 자동입력', 2], ['sec-exp-recent', '최근 경비 · 영수증', 3]];
const RECEIPT_JUMPS_MGR = [['sec-exp-add', '경비 등록', 1], ['sec-exp-my', '내가 올린 경비', 2]];
export const tabJumps = t => {
  if (!(roleTabs().some(x => x[0] === t) || (isHQ() && t === 'ceo'))) return [];
  const role = myRole();
  if (t === 'bill') return role === 'hq' ? BILL_JUMPS_HQ : BILL_JUMPS_MGR;
  if (t === 'receipt') return role === 'hq' ? RECEIPT_JUMPS_HQ : RECEIPT_JUMPS_MGR;
  return TAB_JUMPS[t] || [];
};
export function jumpSection(id) {
  const t = document.getElementById(id); if (!t) return;
  try { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { t.scrollIntoView(); }
  for (const b of document.querySelectorAll('#tabs .tabdd button[data-jump]')) b.setAttribute('aria-current', String(b.dataset.jump === id));
  for (const b of document.querySelectorAll('.jumpchips button')) b.setAttribute('aria-pressed', String(b.dataset.jump === id));
}

// 대표 보기 모드 전환 [대표 | 본사 | 현장소장]
export function setExecMode(mode) {
  if (!isExec() || !['exec', 'hq', 'manager'].includes(mode)) return;
  S.execMode = mode;
  closeAllDd();
  // 시제품 v4.15·v4.17: 대표 → 경영 현황 / 본사 보기 → 확인·마감(첫 탭) / 현장소장 보기 → 현장일보
  S.tab = mode === 'hq' ? 'check' : mode === 'manager' ? 'daily' : 'ceo';
  if (!allowedTab(S.tab)) S.tab = roleTabs()[0][0];
  if (mode === 'manager') ensureDailySite();
  render();
}

const isTyping = () => {
  const a = document.activeElement;
  return !!(a && a.matches && a.matches('input,textarea,select'));
};

/* ===================== 상단 탭 (역할별 · 호버 드롭다운) ===================== */

let ddTimer = null;
function closeDd(item) {
  if (!item) return;
  item.classList.remove('open');
  const b = item.querySelector('.tabbtn'); if (b) b.setAttribute('aria-expanded', 'false');
}
function closeAllDd() { for (const o of document.querySelectorAll('#tabs .tabitem.open')) closeDd(o); }
function openDd(item) {
  for (const o of document.querySelectorAll('#tabs .tabitem.open')) if (o !== item) closeDd(o);
  if (!item.classList.contains('open')) {
    item.classList.add('open');
    const b = item.querySelector('.tabbtn'); if (b) b.setAttribute('aria-expanded', 'true');
  }
}
function markDd() {
  for (const b of document.querySelectorAll('#tabs .tabdd button[data-sheet]')) {
    const on = b.dataset.tab === S.tab && (S.sheet[b.dataset.tab] || '') === b.dataset.sheet;
    b.setAttribute('aria-current', String(on));
  }
  for (const b of document.querySelectorAll('#tabs .tabdd button[data-jump]')) b.setAttribute('aria-current', String(b.dataset.tab === S.tab && b.dataset.jump === (S.lastJump || '')));
}

function buildNav() {
  const nav = document.getElementById('tabs');
  if (!nav) return;
  const role = myRole();
  if (nav.dataset.role === role) return;
  nav.dataset.role = role;
  const tabs = roleTabs();
  nav.hidden = tabs.length <= 1;
  nav.replaceChildren(...tabs.map(([k, long, short]) => {
    const sheets = tabSheets(k), jumps = tabJumps(k);
    const ddItems = sheets.length ? sheets.map(([v, label], i) => el('button', { type: 'button', role: 'menuitem', 'data-tab': k, 'data-sheet': v,
      onclick: () => { closeAllDd(); setTab(k, v); } }, el('i', null, String(i + 1)), label))
      : jumps.map(([v, label, n]) => el('button', { type: 'button', role: 'menuitem', 'data-tab': k, 'data-jump': v, 'data-jump-item': '1', 'aria-current': 'false',
        onclick: () => { closeAllDd(); S.lastJump = v; if (S.tab !== k) { setTab(k); } requestAnimationFrame(() => jumpSection(v)); } }, el('i', null, String(n)), label));
    const btn = el('button', { type: 'button', class: 'tabbtn', role: 'tab', 'data-tab': k, 'aria-selected': 'false', 'aria-controls': 'view' },
      el('span', { class: 'tl' }, long), el('span', { class: 'ts' }, short),
      k === 'check' ? el('span', { class: 'badge', id: 'pendBadge', hidden: true }, '0') : null);
    const item = el('div', { class: 'tabitem' + (ddItems.length ? ' has-dd' : ''), 'data-k': k }, btn);
    if (ddItems.length) {
      btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
      item.append(el('div', { class: 'tabdd', role: 'menu', 'aria-label': long + ' 하위 메뉴' },
        el('div', { class: 'tabdd-in' }, ddItems)));
      item.addEventListener('mouseenter', () => { clearTimeout(ddTimer); openDd(item); });
      item.addEventListener('mouseleave', () => { clearTimeout(ddTimer); ddTimer = setTimeout(() => closeDd(item), 140); });
      item.addEventListener('focusin', () => { clearTimeout(ddTimer); openDd(item); });
      item.addEventListener('focusout', e => { if (!item.contains(e.relatedTarget)) closeDd(item); });
    }
    btn.addEventListener('click', () => { closeAllDd(); S.lastJump = ''; setTab(k); });
    return item;
  }));
}

/* ===================== 헤더 · 배지 ===================== */

function syncHeader() {
  if (!S.company || !S.membership) return;
  $('hd-company').textContent = S.company.name;
  $('hd-plan').textContent = (PLAN_LABEL[S.company.plan] || S.company.plan) + ' · 현장 ' + S.data.sites.length + '/' + S.company.max_sites;
  const u = $('hd-user');
  if (isExec()) {
    // 대표 · 보기 전용 — 상단 배지로 간결하게 안내한다
    u.textContent = '대표 · 보기 전용';
    u.classList.add('ro');
    u.title = '대표 — 본사 화면을 보기 전용으로 열람합니다 (저장·확정·지급·삭제 불가)';
  } else {
    u.textContent = (S.membership.name || '사용자') + ' · ' + roleLabel();
    u.classList.remove('ro');
    u.removeAttribute('title');
  }
  // 대표 보기 모드 스위치 [대표 | 본사 | 현장소장] — 대표(exec) 로그인에만 노출 (hq·manager 불변)
  const mb = $('exec-modebar');
  if (mb) {
    mb.hidden = !isExec();
    if (isExec()) {
      const mode = S.execMode || 'exec';
      for (const b of mb.querySelectorAll('button[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      const note = $('exec-mode-note');
      if (note) {
        note.hidden = mode === 'exec';
        note.textContent = mode === 'hq' ? '본사 화면 보기 · 보기 전용' : mode === 'manager' ? '현장소장 화면 보기 · 보기 전용' : '';
      }
    }
  }
  buildNav();
  for (const b of document.querySelectorAll('#tabs .tabbtn')) b.setAttribute('aria-selected', String(b.dataset.tab === S.tab));
  markDd();
  updateRealtimeChip();
}

function updateRealtimeChip() {
  const c = $('hd-rt');
  if (!c) return;
  if (S.realtime === 'SUBSCRIBED') { c.textContent = '● 실시간 연결됨'; c.className = 'rt-chip on'; }
  else if (S.realtime === 'connecting') { c.textContent = '실시간 연결 중…'; c.className = 'rt-chip'; }
  else { c.textContent = '● 실시간 끊김 · 새로고침'; c.className = 'rt-chip off'; }
}

function updateBadges() {
  const pb = $('pendBadge');
  if (isExec()) { if (pb) pb.hidden = true; return; }
  const p = pendingLogCount() + pendingDocCount();
  if (pb) { pb.hidden = p === 0; pb.textContent = p; }
}

/* ===================== 렌더 ===================== */

function sheetNode() {
  switch (S.tab) {
    case 'contracts': return viewContractsTab();
    case 'docs': {
      const sh = S.sheet.docs;
      if (sh === 'labor') return viewLabor();
      if (sh === 'report') return viewReport();
      if (sh === 'ledger') return viewLedger();
      return viewDocs();
    }
    case 'bill': return viewBill();   // v=20261231-4 — 본사: 시제품 viewHqBill 한 화면(①②③) · 현장소장: 4섹션(viewBillMgr)
    case 'safety': S.gongmu.tab = 'safe'; return viewGongmu();
    case 'check': return viewCheck();
    case 'ceo': return viewCeo();
    case 'money': return viewMoney();
    case 'daily': return viewDaily();
    case 'receipt': return viewReceipt();
    default: return isExec() ? viewCeo() : viewDaily();
  }
}

export function render() {
  if (!S.membership || !S.company) return;
  if (!allowedTab(S.tab)) S.tab = roleTabs()[0][0];
  syncHeader();
  const v = $('view');
  v.replaceChildren();
  // 하위 시트 탭이 있으면 flex-wrap 칩(subnav)으로 노출 (모바일에서도 가로 넘침 없이 줄바꿈)
  const sheets = tabSheets(S.tab);
  if (sheets.length) {
    if (!sheets.some(x => x[0] === S.sheet[S.tab])) S.sheet[S.tab] = sheets[0][0];
    const cur = S.sheet[S.tab];
    // 모바일(≤900px): 서브칩 줄바꿈 노출 · PC(≥901px): CSS 로 숨김(상단 탭 호버 드롭다운 1곳만 사용)하고 아래 위치표시만 보여 준다
    v.append(el('div', { class: 'subnav', role: 'tablist', 'aria-label': '하위 화면' },
      sheets.map(([k, label], i) => el('button', { type: 'button', role: 'tab', 'data-sheet-btn': k, 'aria-selected': String(k === cur),
        onclick: () => { S.sheet[S.tab] = k; render(); } }, el('i', null, String(i + 1)), label))));
  }
  if (isExec() && S.tab !== 'ceo' && S.tab !== 'money') {
    v.append(el('div', { class: 'note ro-banner', id: 'exec-ro-banner' }, '대표 · 보기 전용 화면입니다. 회사 전체 자료를 열람할 수 있으며, 저장·확정·반려·지급 처리·삭제 버튼은 표시되지 않습니다.'));
  }
  window.__renderSeq = (window.__renderSeq || 0) + 1;
  try {
    const node = sheetNode();
    if (node) v.append(node);
  } catch (e) {
    console.error(e);
    v.append(el('div', { class: 'note bad' }, '화면을 그리지 못했습니다: ' + (e && e.message ? e.message : e)));
  }
  updateBadges();
}

export function setTab(t, sheet) {
  if (!allowedTab(t)) return;
  S.tab = t;
  if (sheet) S.sheet[t] = sheet;
  if (t === 'daily') ensureDailySite();
  render();
  // 확인·기성·서류·계약은 다른 사람이 올린 최신 상태를 다시 불러온 뒤 보여 준다
  if (t === 'check' || t === 'bill' || t === 'docs' || t === 'receipt' || t === 'contracts') requestReload(30);
}

export function goInput(siteId, date) {
  S.daily.site = siteId || '';
  S.daily.date = date || today();
  S.daily.draft = null;
  S.daily.dirty = false;
  S.tab = 'daily';
  render();
}
export const goDaily = goInput;

export function ensureDailySite() {
  const sites = mySites();
  if (!S.daily.site || !sites.some(s => s.id === S.daily.site)) S.daily.site = sites.length ? sites[0].id : '';
  if (!S.daily.date) S.daily.date = today();
  // 다른 현장·날짜의 초안이 남아 있으면 버린다
  if (S.daily.draftFor && !String(S.daily.draftFor).startsWith(S.daily.site + '|' + S.daily.date + '|')) { S.daily.draft = null; S.daily.dirty = false; }
}

/* ===================== 데이터 새로고침 ===================== */

let reloadTimer = null;
export function requestReload(delay = 300) {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => { reloadNow(); }, delay);
}

export async function reloadNow() {
  if (!S.membership) return;
  if (isTyping()) { S.pendingRefresh = true; return; }
  if (S.reloading) { S.pendingRefresh = true; return; }
  S.reloading = true;
  try {
    await loadAll();
    if (S.membership) {
      const c = await fetchCompany(S.membership.company_id);
      if (c) S.company = c;
    }
    S.pendingRefresh = false;
    render();
  } catch (e) {
    console.error(e);
    flash('데이터를 불러오지 못했습니다: ' + (e && e.message ? e.message : e), 'bad');
  } finally {
    S.reloading = false;
    if (S.pendingRefresh && !isTyping() && S.membership) { S.pendingRefresh = false; requestReload(150); }
  }
}

/* ===================== Realtime ===================== */

const RT_TABLES = ['companies', 'company_members', 'sites', 'site_finance', 'site_managers', 'workers', 'worker_private', 'equipment', 'equipment_private',
  'daily_logs', 'daily_log_workers', 'daily_log_equipment', 'expense_receipts', 'safety_items', 'labor_contracts',
  'vendors', 'sub_contracts', 'sub_changes', 'sub_claims', 'sub_payments', 'sub_files',
  'materials', 'extra_works', 'equipment_rentals', 'cost_payments', 'cost_dues',
  'site_budgets', 'budget_items', 'receipt_docs', 'site_photos'];
// 메모: labor_contract_exemptions(과거분 예외 표)는 마이그레이션(토큰 입력 후 적용) 전에는 구독하지 않는다 — 없는 표를 Realtime 구독하면 채널이 끊길 수 있다.
// 표를 만든 뒤 아래 배열에 'labor_contract_exemptions'를 추가하면 자동으로 반영된다.

export function stopRealtime() {
  if (S.stopRealtime) { try { S.stopRealtime(); } catch (e) { /* */ } S.stopRealtime = null; }
}

export function startRealtime() {
  stopRealtime();
  if (!S.company || !S.session) return;
  try { sb.realtime.setAuth(S.session.access_token); } catch (e) { /* */ }
  let ch = sb.channel('gongmuon-' + S.company.id + '-' + Date.now());
  for (const t of RT_TABLES) {
    ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => { requestReload(450); });
  }
  ch.subscribe(status => {
    S.realtime = status;
    updateRealtimeChip();
    if (status === 'SUBSCRIBED') requestReload(150);
  });
  S.stopRealtime = () => { try { sb.removeChannel(ch); } catch (e) { /* */ } };
  S.realtime = 'connecting';
  updateRealtimeChip();
}

/* ===================== 로그인 · 온보딩 · 로그아웃 ===================== */

function showAuth(message, kind) {
  $('app-root').hidden = true;
  renderAuth(enterApp, message, kind);
}

// 비밀번호 재설정 링크(#...type=recovery)로 들어온 경우 — 새 비밀번호 설정 화면
const INIT_RECOVERY = /(^|[#&])type=recovery(&|$)/.test(location.hash);
let recoveryPending = INIT_RECOVERY;
function showRecovery(session) {
  $('boot').hidden = true;
  $('app-root').hidden = true;
  renderRecovery(session, async sess => {
    recoveryPending = false;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* */ }
    if (sess) await enterApp(sess); else showAuth();
  });
}

export async function enterApp(session) {
  S.session = session;
  S.user = session.user;
  window.__gongmuonUserEmail = session.user && session.user.email || '';
  hideAuth();
  try {
    const mems = await fetchMemberships(session.user.id);
    if (!mems.length) {
      $('app-root').hidden = true;
      renderOnboarding(async () => { await enterApp(session); }, doLogout);
      return;
    }
    S.membership = mems[0];
    S.company = await fetchCompany(S.membership.company_id);
    if (!S.company) throw new Error('소속 회사 정보를 불러오지 못했습니다.');
    await loadAll();
    $('app-root').hidden = false;
    const nav = document.getElementById('tabs'); if (nav) nav.dataset.role = '';
    // 대표(exec)의 기본 착지지는 기존대로 경영 현황(S.tab 초기값 'daily' 가 허용 탭이 되어도 ceo 로)
    S.tab = isExec() ? 'ceo' : roleTabs()[0][0];
    if (!isExec()) ensureDailySite();
    render();
    startRealtime();
  } catch (e) {
    console.error(e);
    S.membership = null; S.company = null;
    $('app-root').hidden = true;
    renderAuth(enterApp, (e && e.message) || '앱을 시작하지 못했습니다.', 'bad');
  }
}

export async function doLogout() {
  stopRealtime();
  try { await sb.auth.signOut(); } catch (e) { /* */ }
  S.session = null; S.user = null; S.membership = null; S.company = null; S.ready = false; S.execMode = 'exec'; S.eqc = null; S.equipExtra = {};
  S.data = emptyData();
  S.signed = new Map();
  S.tab = 'daily'; S.memo = {}; S.csite = ''; S.ceoM = ''; S.money = { site: '' }; S.lastJump = '';
  S.daily = emptyDaily(); S.receipt = emptyReceipt(); S.bill = emptyBill(); S.docs = emptyDocs();
  S.labor = { month: today().slice(0, 7), site: '', cs: '', extra: {} };
  S.gongmu = { site: '', tab: 'safe' };
  S.sub = emptySub();
  S.cost = emptyCost();
  S.report = { month: today().slice(0, 7), site: '' };
  S.sheet = emptySheets(); S.ledger = emptyLedger(); S.dbSearch = emptyDbSearch();
  S.realtime = 'connecting';
  const nav = document.getElementById('tabs'); if (nav) { nav.dataset.role = ''; nav.replaceChildren(); }
  showAuth();
}

export async function boot() {
  $('btn-refresh').addEventListener('click', async () => {
    if (!S.membership) return;
    await reloadNow();
    flash('최신 데이터로 다시 불러왔습니다.');
  });
  $('btn-logout').addEventListener('click', doLogout);
  // 대표 보기 모드 스위치 [대표 | 본사 | 현장소장]
  const mb = $('exec-modebar');
  if (mb) mb.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button[data-mode]');
    if (b) setExecMode(b.dataset.mode);
  });
  document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('#tabs .tabitem')) closeAllDd(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAllDd(); });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (S.pendingRefresh && !isTyping() && S.membership) { S.pendingRefresh = false; requestReload(50); }
  }, 0));
  // 세션 만료·다른 탭 로그아웃·비밀번호 재설정 링크 등
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' && S.membership) { stopRealtime(); }
    if (event === 'PASSWORD_RECOVERY') { recoveryPending = true; showRecovery(session); }
  });
  try {
    const { data } = await sb.auth.getSession();
    $('boot').hidden = true;
    if (recoveryPending) { showRecovery(data && data.session); return; }
    if (data && data.session) await enterApp(data.session);
    else showAuth();
  } catch (e) {
    console.error(e);
    $('boot').hidden = true;
    showAuth('초기화 중 오류가 났습니다: ' + ((e && e.message) || e), 'bad');
  }
}
