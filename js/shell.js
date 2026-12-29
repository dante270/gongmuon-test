// 앱 셸 — 로그인 상태 진입, 헤더·탭(5탭: 일보·영수증·기성·서류·확인)·렌더링·데이터 새로고침·Realtime
import { S, emptyData, emptySub, emptyCost, emptyDaily, emptyReceipt, emptyBill, emptyDocs } from './state.js';
import { sb } from './client.js';
import { loadAll, fetchMemberships, fetchCompany } from './data.js';
import { el, $, flash, today } from './util.js';
import { isHQ, isExec, mySites, pendingLogCount, pendingDocCount, gongmuBadgeCount, roleLabel } from './derive.js';
import { PLAN_LABEL } from './config.js';
import { renderAuth, renderOnboarding, hideAuth, renderRecovery } from './views/auth.js';
import { viewCheck } from './views/check.js';
import { viewCeo } from './views/ceo.js';
import { viewDaily } from './views/daily.js';
import { viewReceipt } from './views/receipt.js';
import { viewBill } from './views/bill.js';
import { viewDocs } from './views/docs.js';
import { viewLabor } from './views/labor.js';
import { viewGongmu } from './views/gongmu.js';
import { viewReport } from './views/report.js';
import { viewMasters } from './views/masters.js';

// 메인 5탭 (v2.1) + 하위 화면(대표 요약·명부·공무·집계·신고 — 탭에 링크로 진입)
const NAV_TABS = ['daily', 'receipt', 'bill', 'docs', 'check'];
const SUB_TABS = ['ceo', 'masters', 'gongmu', 'labor', 'report'];
const ALL_TABS = [...NAV_TABS, ...SUB_TABS];
// 대표(exec · 보기 전용)는 '대표 요약'만, 본사(hq)는 모든 화면, 소장은 신고 자료·대표 요약 제외
export const allowedTab = t => {
  if (!ALL_TABS.includes(t)) return false;
  if (isExec()) return t === 'ceo';
  if (isHQ()) return true;
  return ['daily', 'receipt', 'bill', 'docs', 'check', 'masters', 'gongmu', 'labor'].includes(t);
};

const isTyping = () => {
  const a = document.activeElement;
  return !!(a && a.matches && a.matches('input,textarea,select'));
};

/* ===================== 헤더 · 배지 ===================== */

function syncHeader() {
  if (!S.company || !S.membership) return;
  $('hd-company').textContent = S.company.name;
  $('hd-plan').textContent = (PLAN_LABEL[S.company.plan] || S.company.plan) + ' · 현장 ' + S.data.sites.length + '/' + S.company.max_sites;
  $('hd-user').textContent = (S.membership.name || '사용자') + ' · ' + roleLabel();
  let visTabs = 0;
  for (const b of document.querySelectorAll('nav.tabs button')) {
    const t = b.dataset.tab;
    b.hidden = !allowedTab(t);
    if (!b.hidden) visTabs++;
    b.setAttribute('aria-selected', String(t === S.tab));
  }
  // 탭이 하나(대표 보기 전용)면 탭 바를 숨긴다
  const navEl = document.querySelector('nav.tabs');
  if (navEl) navEl.hidden = visTabs <= 1;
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
  const pb = $('pendBadge'), gb = $('gmBadge');
  if (isExec()) { if (pb) pb.hidden = true; if (gb) gb.hidden = true; return; }
  const p = pendingLogCount() + pendingDocCount();
  if (pb) { pb.hidden = p === 0; pb.textContent = p; }
  if (gb) { const g = gongmuBadgeCount(); gb.hidden = g === 0; gb.textContent = g; }
}

/* ===================== 렌더 ===================== */

const VIEWS = { daily: viewDaily, receipt: viewReceipt, bill: viewBill, docs: viewDocs, check: viewCheck, ceo: viewCeo, labor: viewLabor, gongmu: viewGongmu, report: viewReport, masters: viewMasters };

export function render() {
  if (!S.membership || !S.company) return;
  if (!allowedTab(S.tab)) S.tab = isExec() ? 'ceo' : 'daily';
  syncHeader();
  const v = $('view');
  v.replaceChildren();
  // 하위 화면(탭에 없는 화면)은 돌아가기 줄을 함께 그린다 (대표 보기 전용은 제외)
  if (!isExec() && SUB_TABS.includes(S.tab)) {
    const backTo = S.tab === 'ceo' ? 'check' : 'docs';
    v.append(el('div', { class: 'row noprint', style: 'align-items:center;gap:10px' },
      el('button', { type: 'button', class: 'btn sm', id: 'sub-back', onclick: () => setTab(backTo) }, '← ' + (backTo === 'check' ? '확인' : '서류') + '으로 돌아가기'),
      el('span', { class: 'ksub' }, '공무온 v2.1 · 하위 화면')));
  }
  window.__renderSeq = (window.__renderSeq || 0) + 1;
  const fn = VIEWS[S.tab] || (isExec() ? viewCeo : viewDaily);
  try {
    const node = fn();
    if (node) v.append(node);
  } catch (e) {
    console.error(e);
    v.append(el('div', { class: 'note bad' }, '화면을 그리지 못했습니다: ' + (e && e.message ? e.message : e)));
  }
  updateBadges();
}

export function setTab(t) {
  if (!allowedTab(t)) return;
  S.tab = t;
  if (t === 'daily') ensureDailySite();
  render();
  // 확인·기성·서류는 다른 사람이 올린 최신 상태를 다시 불러온 뒤 보여 준다
  if (t === 'check' || t === 'bill' || t === 'docs' || t === 'receipt') requestReload(30);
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
    S.tab = allowedTab(S.tab) ? S.tab : (isExec() ? 'ceo' : 'daily');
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
  S.session = null; S.user = null; S.membership = null; S.company = null; S.ready = false;
  S.data = emptyData();
  S.signed = new Map();
  S.tab = 'daily'; S.memo = {}; S.csite = ''; S.ceoM = '';
  S.daily = emptyDaily(); S.receipt = emptyReceipt(); S.bill = emptyBill(); S.docs = emptyDocs();
  S.labor = { month: today().slice(0, 7), site: '', cs: '' };
  S.gongmu = { site: '', tab: 'safe' };
  S.sub = emptySub();
  S.cost = emptyCost();
  S.report = { month: today().slice(0, 7), site: '' };
  S.masters = { sub: 'sites', workerSite: '', equipSite: '' };
  S.realtime = 'connecting';
  showAuth();
}

export async function boot() {
  $('btn-refresh').addEventListener('click', async () => {
    if (!S.membership) return;
    await reloadNow();
    flash('최신 데이터로 다시 불러왔습니다.');
  });
  $('btn-logout').addEventListener('click', doLogout);
  for (const b of document.querySelectorAll('nav.tabs button')) b.addEventListener('click', () => setTab(b.dataset.tab));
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
