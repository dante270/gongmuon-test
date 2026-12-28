// 앱 셸 — 로그인 상태 진입, 헤더·탭·렌더링·데이터 새로고침·Realtime
import { S, emptyData, emptySub, emptyCost } from './state.js';
import { sb } from './client.js';
import { loadAll, fetchMemberships, fetchCompany } from './data.js';
import { el, $, flash, today } from './util.js';
import { isHQ, isExec, mySites, pendingLogCount, gongmuBadgeCount, roleLabel } from './derive.js';
import { PLAN_LABEL } from './config.js';
import { renderAuth, renderOnboarding, hideAuth, renderRecovery } from './views/auth.js';
import { viewCheck } from './views/check.js';
import { viewCeo } from './views/ceo.js';
import { viewInput } from './views/input.js';
import { viewLabor } from './views/labor.js';
import { viewGongmu } from './views/gongmu.js';
import { viewReport } from './views/report.js';
import { viewMasters } from './views/masters.js';

const ALL_TABS = ['ceo', 'check', 'input', 'labor', 'gongmu', 'report', 'masters'];
// 대표(exec · 보기 전용)는 '대표 요약'만, 본사(hq)는 모든 탭(대표 요약 미리보기 포함), 소장은 신고 자료 제외
export const allowedTab = t => {
  if (!ALL_TABS.includes(t)) return false;
  if (isExec()) return t === 'ceo';
  if (t === 'ceo') return isHQ();
  return isHQ() || t !== 'report';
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
  if (isExec()) { pb.hidden = true; gb.hidden = true; return; }
  const p = pendingLogCount();
  pb.hidden = p === 0; pb.textContent = p;
  const g = gongmuBadgeCount();
  gb.hidden = g === 0; gb.textContent = g;
}

/* ===================== 렌더 ===================== */

export function render() {
  if (!S.membership || !S.company) return;
  if (!allowedTab(S.tab)) S.tab = isExec() ? 'ceo' : 'check';
  syncHeader();
  const v = $('view');
  v.replaceChildren();
  const fn = { ceo: viewCeo, check: viewCheck, input: viewInput, labor: viewLabor, gongmu: viewGongmu, report: viewReport, masters: viewMasters }[S.tab] || (isExec() ? viewCeo : viewCheck);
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
  if (t === 'input') ensureInputSite();
  render();
}

export function goInput(siteId, date) {
  S.input.site = siteId || '';
  S.input.date = date || today();
  S.input.draft = null;
  S.input.dirty = false;
  S.input.showW = false;
  S.input.showE = false;
  S.tab = 'input';
  render();
}

export function ensureInputSite() {
  const sites = mySites();
  if (!S.input.site || !sites.some(s => s.id === S.input.site)) S.input.site = sites.length ? sites[0].id : '';
  if (!S.input.date) S.input.date = today();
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
      // 요금제·회사 정보도 갱신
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
  'materials', 'extra_works', 'equipment_rentals', 'cost_payments', 'cost_dues'];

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
    S.tab = allowedTab(S.tab) ? S.tab : (isExec() ? 'ceo' : 'check');
    if (!isExec()) ensureInputSite();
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
  S.tab = 'check'; S.memo = {}; S.csite = ''; S.ceoM = '';
  S.input = { site: '', date: today(), draft: null, dirty: false, showW: false, showE: false };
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
