// 파생 값 · 계산 헬퍼 (전부 RLS로 내려온 S.data 기준)
import { S } from './state.js?v=20261230-6';
import { sortBy, today, dayDiff, dshort, monthEnd, prevMonth, workDays } from './util.js?v=20261230-6';
import { safeDocsFor, WBS_TPL } from './config.js?v=20261230-6';
import { live, monthCost, siteOutlook, CHG_DONE } from './cost.js?v=20261230-6';

export const isHQ = () => !!(S.membership && S.membership.role === 'hq');
export const isExec = () => !!(S.membership && S.membership.role === 'exec');   // 대표 · 보기 전용(읽기만)
export const isViewAll = () => isHQ() || isExec();   // 회사 전체 열람 (대표는 모든 모드에서 전체 현장을 본다)
export const isReadOnly = () => isExec();            // 대표 · 보기 전용 — 저장·확정·반려·지급·삭제 같은 쓰기 버튼을 숨긴다
export const execMode = () => (S.execMode || 'exec');   // 대표가 고른 보기 모드: 'exec' 대표 | 'hq' 본사 | 'manager' 현장소장
export const roleLabel = () => (isHQ() ? '본사' : isExec() ? '대표' : '현장소장');
export const myName = () => (S.membership ? S.membership.name : '');
export const who = () => (isHQ() ? '본사' : isExec() ? '대표' : (myName() || '현장') + ' 소장');

export const allSites = () => sortBy(S.data.sites, s => s.created_at || '');
export const mySiteIds = () => {
  if (isHQ() || isExec()) return new Set(S.data.sites.map(s => s.id));
  const ids = new Set(S.data.siteManagers.filter(sm => sm.member_id === S.membership.id).map(sm => sm.site_id));
  return ids;
};
export const mySites = () => (isHQ() || isExec() ? allSites() : allSites().filter(s => mySiteIds().has(s.id)));

export const siteById = id => S.data.sites.find(s => s.id === id) || null;
export const siteName = id => (siteById(id) || {}).name || '(현장)';
export const memberById = id => S.data.members.find(m => m.id === id) || null;
export const memberByUserId = uid => S.data.members.find(m => m.user_id === uid) || null;
export const managersOfSite = sid => S.data.siteManagers
  .filter(sm => sm.site_id === sid)
  .map(sm => ({ assignment: sm, member: memberById(sm.member_id) }))
  .filter(x => x.member);
export const managerMembers = () => S.data.members.filter(m => m.role === 'manager' && m.active !== false);

export const workerById = id => S.data.workers.find(w => w.id === id) || null;
export const equipmentById = id => S.data.equipment.find(e => e.id === id) || null;

/* ===================== v=20261230-6 — 근로계약 판정은 (근로자 × 현장 × 월) 기준 =====================
   · 과거분 예외(legacy_exempt): 과거 종료분의 미작성 건을 '서명 완료'와 섞지 않고 별도 상태로 둔다.
     - labor_contract_exemptions 표의 행(worker_id·site_id·contract_month) 또는
     - labor_contracts 행에 status='legacy_exempt' / exception_reason / wage_breakdown.legacy_exempt 같은 표시가 있으면 예외로 인정(하위호환). */
export const isLegacyExemptContract = c => !!(c && (c.status === 'legacy_exempt' || c.exception_reason || (c.note && /legacy_exempt|과거분\s*예외/.test(String(c.note))) || (c.wage_breakdown && c.wage_breakdown.legacy_exempt === true)));
export const contractOf = (workerId, siteId, month) => (S.data.laborContracts || []).find(c => c.worker_id === workerId && c.site_id === siteId && c.contract_month === month) || null;
// 진짜 서명 완료된 계약서만 (과거분 예외 행은 제외)
export const signedContractOf = (workerId, siteId, month) => { const c = contractOf(workerId, siteId, month); return c && !isLegacyExemptContract(c) ? c : null; };
export const exemptionOf = (workerId, siteId, month) => (S.data.laborExemptions || []).find(e => e.worker_id === workerId && e.site_id === siteId && e.contract_month === month) || null;
export const isLegacyExempt = (workerId, siteId, month) => !!(exemptionOf(workerId, siteId, month) || isLegacyExemptContract(contractOf(workerId, siteId, month)));
// 같은 달 타 원장에서 실제 서명한 계약서 (현장이 바뀌면 그 현장 계약서를 새로 써야 한다)
export const otherSiteSignedContract = (workerId, siteId, month) => (S.data.laborContracts || [])
  .filter(c => c.worker_id === workerId && c.contract_month === month && c.site_id !== siteId && !isLegacyExemptContract(c))
  .sort((a, b) => String(b.signed_at || b.created_at || '').localeCompare(String(a.signed_at || a.created_at || '')))[0] || null;
// 이 현장·이 달 근로계약 대상: 그 달 이 현장에 출역(실투입) · 이 현장·이 달 계약/예외 있음 · 주 현장이 이 현장인 활성 근로자
export function siteLaborRoster(siteId, month) {
  const worked = new Set();
  const logIds = new Set((S.data.dailyLogs || []).filter(l => l.site_id === siteId && String(l.log_date).startsWith(month)).map(l => l.id));
  for (const w of (S.data.logWorkers || [])) {
    if (logIds.has(w.log_id) && (Number(w.work_qty) || 0) > 0 && (w.worker_id || w.name)) worked.add(w.worker_id || ('n:' + w.name));
  }
  const hasC = new Set((S.data.laborContracts || []).filter(c => c.site_id === siteId && c.contract_month === month).map(c => c.worker_id).filter(Boolean));
  const hasE = new Set((S.data.laborExemptions || []).filter(e => e.site_id === siteId && e.contract_month === month).map(e => e.worker_id).filter(Boolean));
  const out = [], seen = new Set();
  for (const w of rosterWorkers()) {
    const hit = worked.has(w.id) || hasC.has(w.id) || hasE.has(w.id) || (w.site_id === siteId && w.active !== false);
    if (!hit) continue;
    if (w.pay_type === '업체' && !hasC.has(w.id) && !worked.has(w.id)) continue;
    if (seen.has(w.id)) continue; seen.add(w.id); out.push(w);
  }
  return out;
}

export const logBySiteDate = (sid, date) => S.data.dailyLogs.find(l => l.site_id === sid && l.log_date === date) || null;
export const logWorkersOf = logId => S.data.logWorkers.filter(w => w.log_id === logId);
export const logEquipmentOf = logId => S.data.logEquipment.filter(e => e.log_id === logId);
export const receiptsOfLog = logId => S.data.receipts.filter(r => r.daily_log_id === logId);
export const safetyItemsOf = sid => S.data.safetyItems.filter(x => x.site_id === sid);

export function workerFee(w) {
  const gross = (Number(w.work_qty) || 0) * (Number(w.wage) || 0);
  const fee = w.pay_type === '사무소' ? Math.round(gross * (Number(w.fee_rate) || 0)) : 0;
  return { gross, fee, net: gross - fee };
}

export function logTotals(logId) {
  let headcount = 0, gongsu = 0, labor = 0, fee = 0, equip = 0;
  for (const w of logWorkersOf(logId)) {
    const q = Number(w.work_qty) || 0;
    if (q > 0) { headcount += 1; gongsu += q; const p = workerFee(w); labor += p.gross; fee += p.fee; }
  }
  for (const e of logEquipmentOf(logId)) if (!e.monthly) equip += Number(e.amount) || 0;
  return { headcount, gongsu, labor, fee, equip };
}

export function safeMissing(item) {
  const req = safeDocsFor(item.cat);
  const docs = item.docs || {};
  return req.filter(([k]) => !(docs[k] && docs[k].path));
}

export function safeUsedAmount(sid) {
  return safetyItemsOf(sid).reduce((t, x) => t + (x.status === 'rej' ? 0 : Number(x.amount) || 0), 0);
}

export function pendingLogCount() {
  const ids = mySiteIds();
  return S.data.dailyLogs.filter(l => ids.has(l.site_id) && l.status === (isHQ() ? 'entered' : 'returned')).length;
}

export function gongmuBadgeCount() {
  const ids = mySiteIds();
  // 안전관리비 정산 관리「미적용」 현장은 누락 경고를 띄우지 않는다 (v4.6)
  return S.data.safetyItems.filter(x => ids.has(x.site_id) && safeMissing(x).length && safetyManaged(siteById(x.site_id))).length;
}

/* ===== v4.6 — 현장 정책 스위치(밟주 구분 · 안전관리비 정산 관리 · 준공 완료) · 공사기간 D-day ===== */
export const siteKind = s => (s && s.order_kind) || '민간';
export const safetyManaged = s => !!(s && s.safety_manage);
export const siteDone = s => !!(s && s.site_phase === '준공 완료');
export const siteDoneDate = s => { const v = s && (s.done_date || (siteDone(s) ? s.end_date : '')); return v ? String(v).slice(0, 10) : ''; };
// 공사기간 · D-day 배지 — 진행 중: 착공 D-N / 준공 D-N(30일 이내 주황) / 지연 빨강 · 준공 완료: 네이비 「준공 완료 (YYYY-MM-DD)」
export function sitePeriod(s) {
  const start = (s && s.start_date) || '', end = (s && s.end_date) || '';
  const r = { start, end, has: !!(start && end), toStart: start ? dayDiff(today(), start) : null, toEnd: end ? dayDiff(today(), end) : null, total: 0, elapsedPct: 0, state: 'na', badge: '기간 미입력', cls: 'na', elapTxt: '', done: false, doneDate: '' };
  if (r.has) r.total = Math.max(1, dayDiff(start, end));
  if (siteDone(s) || (s && s.status === '준공')) {
    r.done = true; r.doneDate = siteDoneDate(s); r.state = 'done'; r.elapsedPct = 100;
    r.badge = '준공 완료' + (r.doneDate ? ' (' + r.doneDate + ')' : ''); r.cls = 'doneb'; r.elapTxt = '공기 100% · 준공 완료';
    return r;
  }
  if (!r.has) return r;
  const el = Math.max(0, Math.min(r.total, dayDiff(start, today())));
  r.elapsedPct = Math.round(el / r.total * 1000) / 10;
  if (r.toStart > 0) { r.state = 'pre'; r.badge = '착공 D-' + r.toStart; r.cls = 'pre'; r.elapsedPct = 0; }
  else if (r.toEnd > 0) { r.state = r.toEnd <= 30 ? 'soon' : 'run'; r.badge = '준공 D-' + r.toEnd; r.cls = r.toEnd <= 30 ? 'warn' : 'ok'; }
  else if (r.toEnd === 0) { r.state = 'soon'; r.badge = '준공 D-DAY'; r.cls = 'warn'; r.elapsedPct = 100; }
  else { r.state = 'late'; r.badge = '준공 D+' + Math.abs(r.toEnd) + ' 지연'; r.cls = 'bad'; r.elapsedPct = 100; }
  r.elapTxt = '공기 ' + Math.round(r.elapsedPct) + '% 경과';
  return r;
}

/* ===================== 공정률 1단계 (2026-12-21 이식) =====================
   본사 공종·비중(sites.wbs) × 소장 공종별 진척(daily_logs.wp) = 실적 공정률(daily_logs.prog)
   계획은 착공일~준공예정일 표준 S커브(기간 경과율 x → x²(3-2x)×100). */

export const WBS_DEFAULT = () => WBS_TPL.map(([n, w]) => ({ n, w }));
export function wbsOf(s) {
  return s && Array.isArray(s.wbs) && s.wbs.length ? s.wbs.filter(x => x && x.n).map(x => ({ n: String(x.n), w: +x.w || 0 })) : WBS_DEFAULT();
}
// 공종 비중 가중 합계 → 실적 공정률 % (소수 1자리)
export function calcProg(s, wp) {
  const w = wbsOf(s), tw = w.reduce((a, x) => a + (+x.w || 0), 0) || 100;
  return Math.round(w.reduce((a, x) => a + (+x.w || 0) * Math.min(100, Math.max(0, +((wp || {})[x.n]) || 0)), 0) / tw * 10) / 10;
}
// 표준 S커브 계획 공정률 % — 착공일~준공예정일이 없으면 null
export function planPct(s, d) {
  if (!s || !s.start_date || !s.end_date) return null;
  const all = dayDiff(s.start_date, s.end_date); if (all <= 0) return null;
  const x = Math.max(0, Math.min(1, dayDiff(s.start_date, d) / all));
  return x * x * (3 - 2 * x) * 100;
}
export function elapsedPct(s, t) {
  if (!s || !s.start_date || !s.end_date) return null;
  const all = dayDiff(s.start_date, s.end_date), done = dayDiff(s.start_date, t);
  return all > 0 ? Math.max(0, Math.min(100, done / all * 100)) : null;
}
// 가장 최근 공정률: 기성 탭에서 입력한 사이트 공정률(sites.progress, v2.1)을 우선 쓰고, 없으면 daily_logs.prog
export function latestProg(sid) {
  const s = siteById(sid);
  if (s && s.progress != null && s.progress !== '') return { p: Number(s.progress), date: (s.progress_at || '').slice(0, 10) || today(), wp: null };
  let best = null;
  for (const l of S.data.dailyLogs) {
    if (l.site_id === sid && l.prog != null && l.prog !== '' && (!best || l.log_date > best.log_date)) best = l;
  }
  return best ? { p: Number(best.prog), date: best.log_date, wp: best.wp || null } : null;
}

// v2.1 — 확인 대기 영수증 문서(반영 후 본사 승인 대기) · 교부 전 당일 단가 변경
export const pendingDocCount = () => {
  const ids = mySiteIds();
  return S.data.receiptDocs.filter(d => ids.has(d.site_id) && d.status === 'reflected').length;
};
export const wageOverridesOf = logId => S.data.logWorkers.filter(w => w.log_id === logId && w.is_wage_override && Number(w.work_qty) > 0);
export const mySiteBudget = sid => S.data.budgets.filter(b => b.site_id === sid);
export const rosterWorkers = () => S.data.workers.filter(w => w.active !== false).slice().sort((a, b) => (a.pay_type === b.pay_type ? String(a.name).localeCompare(String(b.name), 'ko') : String(a.pay_type).localeCompare(String(b.pay_type), 'ko')));
// 그 날짜 이전의 마지막 공정률 체크 (입력값 미리 채우기·미입력 공종 승계용)
export function lastWp(sid, before) {
  let best = null;
  for (const l of S.data.dailyLogs) {
    if (l.site_id === sid && l.wp && l.log_date < before && (!best || l.log_date > best.log_date)) best = l;
  }
  return best ? { wp: best.wp, date: best.log_date } : null;
}
// 저장할 wp·prog 계산 — 입력한 공종이 없으면 기존 값 유지
export function wpSave(site, siteId, date, draftWp, doc) {
  const wl = wbsOf(site), d = draftWp || {};
  if (!wl.some(x => d[x.n] != null && d[x.n] !== '')) {
    return { wp: doc && doc.wp ? doc.wp : null, prog: doc && doc.prog != null && doc.prog !== '' ? Number(doc.prog) : null };
  }
  const pw = lastWp(siteId, date), m = {};
  for (const x of wl) {
    const v = d[x.n] != null && d[x.n] !== '' ? d[x.n] : (pw && pw.wp[x.n] != null ? pw.wp[x.n] : 0);
    m[x.n] = Math.max(0, Math.min(100, Math.round(+v || 0)));
  }
  return { wp: m, prog: calcProg(site, m) };
}

/* ===================== 현장 카드용 파생 (타임라인·공정률·투입비·대표 챙길 일) ===================== */
export const man = n => {
  n = Math.round(n || 0);
  return n >= 1e8 ? (Math.round(n / 1e6) / 100) + '억\u00a0원' : n >= 1e4 ? Math.round(n / 1e4).toLocaleString('ko-KR') + '만\u00a0원' : n.toLocaleString('ko-KR') + '원';
};

// 대표가 챙길 일 (건축주·발주처·대외): 준공 지연, 준공일, 착공 지연, 공사 중지, 추가공사 협의, 적자 예상·낮은 이익률.
export function ceoIssues(sid, s) {
  const t = today(), out = [];
  if (s.status === '준공' || siteDone(s)) return out;
  const el0 = elapsedPct(s, t), pr = latestProg(sid);
  if (s.status === '준비' && s.start_date && s.start_date < t) out.push(['warn', '착공 예정일(' + dshort(s.start_date) + ')이 지났는데 착공 전']);
  if (s.status === '휴면') out.push(['warn', '공사 중지(휴면) · 재개 일정 건축주 협의']);
  if (s.status === '진행' && el0 != null) {
    if (pr) {
      const pl = planPct(s, t), gap = pl - pr.p;
      if (gap >= 10) out.push(['bad', '준공 지연 위험 · 계획 ' + Math.round(pl) + '% 대비 실적 ' + pr.p + '% (' + Math.round(gap) + '%p 늦음)']);
      else if (gap >= 5) out.push(['warn', '공정 지연 주의 · 계획 ' + Math.round(pl) + '% 대비 실적 ' + pr.p + '%']);
    } else if (el0 > 5) out.push(['warn', '공정률 미입력 · 지연 여부 판단 불가']);
  }
  if (s.end_date && s.status !== '준비') {
    const r = dayDiff(t, s.end_date);
    if (r < 0) out.push(['bad', '준공 예정일 ' + (-r) + '일 지남 (' + dshort(s.end_date) + ') · 준공 처리 전']);
    else if (r <= 30) out.push(['bad', '준공 D-' + r + ' (' + dshort(s.end_date) + ')' + (pr ? ' · 공정 ' + pr.p + '%' : '')]);
    else if (r <= 60) out.push(['warn', '준공 D-' + r + ' (' + dshort(s.end_date) + ')' + (pr ? ' · 공정 ' + pr.p + '%' : '')]);
  }
  for (const x of S.data.extraWorks) if (live(x) && x.site_id === sid && !CHG_DONE.includes(x.status)) out.push(['warn', '추가공사·설계변경 협의 중 · ' + x.title + (Number(x.est_amt) ? ' (' + man(x.est_amt) + ')' : '')]);
  // 손익 신호: 소장 화면에는 본사가 "보이기"로 정한 현장만
  const o = siteOutlook(sid);
  if (o && o.rev && o.est < 0) out.push(['bad', '적자 예상 · 예상 남는 금액 ' + man(o.est) + ' (직영 잔여 공사비 반영 전)']);
  else if (o && o.rev && o.rate < 5) out.push(['warn', '이익률 낮음 · 예상 ' + o.rate + '% (직영 잔여 공사비 반영 전)']);
  return out.sort((a, b) => (a[0] === 'bad' ? 0 : 1) - (b[0] === 'bad' ? 0 : 1));
}

// 실무(공무·소장) 처리 대기 건수: 확인 대기/수정 요청 작업일보 + 확인 대기 경비 + 증빙 누락 안전관리비
export function opsCount(sid) {
  let n = 0;
  for (const l of S.data.dailyLogs) if (l.site_id === sid && (l.status === 'entered' || l.status === 'returned')) n++;
  for (const r of S.data.receipts) if (r.site_id === sid && r.status === 'pending') n++;
  for (const x of S.data.safetyItems) if (x.site_id === sid && safeMissing(x).length) n++;
  return n;
}

export function siteCardData(sid, s) {
  const t = today(), m = t.slice(0, 7);
  const iss = ceoIssues(sid, s);
  const sig = iss.some(x => x[0] === 'bad') ? ['bad', '위험'] : iss.length ? ['warn', '주의'] : ['ok', '정상'];
  return { sid, s, iss, sig, mc: monthCost(m, sid), a: logBySiteDate(sid, t), pr: latestProg(sid), el: elapsedPct(s, t), ops: opsCount(sid) };
}

export const siteWho = sid => { const ms = managersOfSite(sid); return ms.length ? ms.map(x => x.member.name + ' 소장').join(', ') : '소장 미지정'; };
export const siteWhoPh = sid => managersOfSite(sid).map(x => x.member.phone).filter(Boolean).join(', ');

/* ===================== 대표 요약용 월별 투입비 (계산은 cost.js — '현장 원가'와 같은 숫자) =====================
   · 지난달까지: 실적 · 이번 달: 노무·장비·경비만 작업일로 월말 환산하고 자재비·외주비는 지금까지 금액 그대로 더한다
   · 익월: 직전 3개월(이번 달은 월말 환산) 중 기록 있는 달의 월평균 */
export function monthVal(mm) {
  const t = today(), cm = t.slice(0, 7), a = monthCost(mm), dir = a.lab + a.eq + a.ex;
  if (mm < cm) return a.tot;
  if (mm > cm) return null;
  const e = workDays(mm + '-01', t), all = workDays(mm + '-01', mm + '-' + monthEnd(mm));
  return (e ? dir / e * all : dir) + a.mat + a.out;
}
export function forecastM(mm) {
  const v = []; let k = prevMonth(mm);
  for (let i = 0; i < 3; i++, k = prevMonth(k)) { const x = monthVal(k); if (x) v.push(x); }
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
}