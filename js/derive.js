// 파생 값 · 계산 헬퍼 (전부 RLS로 내려온 S.data 기준)
import { S } from './state.js';
import { sortBy, today, dayDiff, dshort, monthEnd, prevMonth, workDays } from './util.js';
import { safeDocsFor, WBS_TPL } from './config.js';

export const isHQ = () => !!(S.membership && S.membership.role === 'hq');
export const isExec = () => !!(S.membership && S.membership.role === 'exec');   // 대표 · 보기 전용(읽기만)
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
  return S.data.safetyItems.filter(x => ids.has(x.site_id) && safeMissing(x).length).length;
}

/* ===================== 공정률 1단계 (2026-12-21 이식) =====================
   본사 공종·비중(sites.wbs) × 소장 공종별 진척(daily_logs.wp) = 실적 공정률(daily_logs.prog)
   계획은 착공일~준공예정일 표준 S커브(기간 경과율 x → x²(3-2x)×100).
   특허 미공개 자동검증 로직(OCR·EXIF·교차 무결성 등)은 포함하지 않습니다. */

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
// 가장 최근 공정률 체크 값 (daily_logs.prog)
export function latestProg(sid) {
  let best = null;
  for (const l of S.data.dailyLogs) {
    if (l.site_id === sid && l.prog != null && l.prog !== '' && (!best || l.log_date > best.log_date)) best = l;
  }
  return best ? { p: Number(best.prog), date: best.log_date, wp: best.wp || null } : null;
}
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

// 작업일보(출역·장비·경비 영수증) 기준 비용 집계 — 반려 경비 제외. pred(log) 판정
// (원가 초과 판정은 외주비·보험료·기타 경비까지 원가가 갖춰진 뒤 다시 넣는다)
export function costOf(pred) {
  let lab = 0, eq = 0, ex = 0, conf = 0, g = 0;
  const inMonth = {};
  for (const l of S.data.dailyLogs) {
    if (l.is_off || !pred(l)) continue;
    const t = logTotals(l.id);
    lab += t.labor; eq += t.equip; g += t.gongsu;
    if (l.status === 'confirmed') conf += t.labor;
    inMonth[l.id] = true;
  }
  for (const r of S.data.receipts) {
    if (r.status === 'rej' || !inMonth[r.daily_log_id]) continue;
    ex += Number(r.amount) || 0;
  }
  return { lab, eq, ex, conf, g, tot: lab + eq + ex };
}

// 본사 챙길 일 (건축주·발주처·대외): 준공 지연, 준공일, 착공 지연, 공사 중지.
// 원가 초과 판정은 뺐습니다(원가 항목 정리 후 재도입).
export function ceoIssues(sid, s) {
  const t = today(), out = [];
  if (s.status === '준공') return out;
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
  const mc = costOf(l => l.site_id === sid && String(l.log_date || '').startsWith(m));
  const all = costOf(l => l.site_id === sid);
  return { sid, s, iss, sig, mc, all, a: logBySiteDate(sid, t), pr: latestProg(sid), el: elapsedPct(s, t), ops: opsCount(sid) };
}

export const siteWho = sid => { const ms = managersOfSite(sid); return ms.length ? ms.map(x => x.member.name + ' 소장').join(', ') : '소장 미지정'; };
export const siteWhoPh = sid => managersOfSite(sid).map(x => x.member.phone).filter(Boolean).join(', ');

/* ===================== 대표 요약용 월별 투입비 (2026-12-21 3단계) =====================
   투입비 = 노무비 + 장비비(일대) + 현장 경비(반려 제외) — costOf 기준.
   · 지난달까지: 실적 · 이번 달: 1~오늘 실적(월말 환산 = 실적 ÷ 지난 작업일 × 이 달 작업일)
   · 익월: 직전 3개월(이번 달은 월말 환산) 중 기록 있는 달의 월평균 */
export function monthVal(mm, pred) {
  const t = today(), cm = t.slice(0, 7);
  const f = pred || (() => true);
  const a = costOf(l => String(l.log_date || '').startsWith(mm) && f(l)).tot;
  if (mm < cm) return a;
  if (mm > cm) return null;
  const e = workDays(mm + '-01', t), all = workDays(mm + '-01', mm + '-' + monthEnd(mm));
  return e ? a / e * all : a;
}
export function forecastM(mm, pred) {
  const v = []; let k = prevMonth(mm);
  for (let i = 0; i < 3; i++, k = prevMonth(k)) { const x = monthVal(k, pred); if (x) v.push(x); }
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
}
