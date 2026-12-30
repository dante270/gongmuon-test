// 현장 원가 계산 — 공개 시제품(dante270/gongmuon)의 costRange·siteCost·siteOutlook 과 같은 식. 금액은 모두 공급가액(부가세 별도).
//   투입 = 노무비(직영·인력사무소 출역) + 장비비(일대 기록 + 월대 일할) + 경비(현장 경비 + 안전관리비) + 자재비 + 외주비(확정 기성)
//   업체(세금계산서) 소속 출역은 노무비에 넣지 않고 참고 금액(venLab)으로만 센다.
//   예상 남는 금액 = 도급(계약금액 + 추가공사 합의) − 투입 − 외주 계약 잔액. 앞으로 들어갈 직영 비용은 넣지 않는다.
//   소장은 자재비·외주 기성·도급금액을 받지 않으므로 담당 현장의 노무비·장비비·경비만 계산된다. (보이기로 정한 현장의 합계는 서버 my_site_outlook)
import { S } from './state.js?v=20261230-7';
import { today, addD, dayDiff, pad, monthEnd, nextMonth, dshort, venKey } from './util.js?v=20261230-7';

export const live = x => !x.deleted_at;
const N = v => Number(v) || 0;
export const KINDS = ['lab', 'eq', 'ex', 'mat', 'out'];
const CARRY_K = ['lab', 'eq', 'ex', 'mat'];
const zero = () => ({ lab: 0, eq: 0, ex: 0, mat: 0, out: 0, tot: 0, venLab: 0, pendLab: 0, pendEq: 0, carry: 0, skip: 0, g: 0 });
const siteOf = id => S.data.sites.find(s => s.id === id) || {};

// 작업일보를 현장별로 한 번만 묶어 둔다 (전체를 새로 불러오면 S.data 가 바뀌어 다시 묶는다)
const cache = new WeakMap();
export function logsOf(sid) {
  let m = cache.get(S.data);
  if (!m) {
    m = new Map(); const byId = new Map();
    for (const l of S.data.dailyLogs) {
      const r = { id: l.id, date: l.log_date, ok: l.status === 'confirmed', off: !!l.is_off, W: [], E: [], X: [] };
      byId.set(l.id, r);
      if (!m.has(l.site_id)) m.set(l.site_id, []);
      m.get(l.site_id).push(r);
    }
    for (const w of S.data.logWorkers) { const r = byId.get(w.log_id); if (r) r.W.push(w); }
    for (const e of S.data.logEquipment) { const r = byId.get(e.log_id); if (r) r.E.push(e); }
    for (const x of S.data.receipts) { const r = byId.get(x.daily_log_id); if (r) r.X.push(x); }
    cache.set(S.data, m);
  }
  return m.get(sid) || [];
}

export const isLabor = w => N(w.work_qty) > 0 && w.pay_type !== '업체';
export const safeAmt = x => (x.status === 'rej' ? 0 : N(x.amount));
export const rentalsOf = sid => S.data.rentals.filter(r => live(r) && r.site_id === sid);
const subsOf = sid => S.data.subs.filter(k => live(k) && k.site_id === sid);
const claimsOf = kid => S.data.subClaims.filter(c => live(c) && c.contract_id === kid);

// 월대 일할: 월 금액 × 사용일 ÷ 그 달 일수 (달마다 원 단위 반올림)
export function rentAmt(rt, from, to) {
  if (!rt.start_date) return 0;
  const e0 = rt.end_date && rt.end_date < to ? rt.end_date : to; let t = 0;
  for (let m = rt.start_date.slice(0, 7); m <= e0.slice(0, 7); m = nextMonth(m)) {
    const ms = m + '-01', me = m + '-' + pad(monthEnd(m));
    let s = rt.start_date > ms ? rt.start_date : ms; const e = e0 < me ? e0 : me;
    if (from && s < from) s = from;
    if (s > e) continue;
    t += Math.round(N(rt.monthly_rate) * (dayDiff(s, e) + 1) / monthEnd(m));
  }
  return t;
}

// 기간 투입액 (from·to가 비면 제한 없음). sink를 주면 합계에 더한 줄을 그대로 넘긴다 → 세부 내역 합계가 항상 같다
export function costRange(sid, from, to, sink) {
  const t = today(), c = zero();
  const hit = d => (!from || (d || '') >= from) && (!to || (d || '') <= to);
  const put = (k, v, id, name, grp, q) => { c[k] += v; if (sink) sink(k, v, id, name, grp, q); };
  for (const l of logsOf(sid)) {
    if (!hit(l.date)) continue;
    if (!l.off) {
      for (const w of l.W) {
        const q = N(w.work_qty); if (!(q > 0)) continue;
        const v = q * N(w.wage);
        if (!isLabor(w)) { c.venLab += v; continue; }
        put('lab', v, w.worker_id || 'n:' + w.name, w.name || '근로자', w.pay_type === '사무소' ? (w.org || '인력사무소') : '직영', q);
        c.g += q; if (!l.ok) c.pendLab += v;
      }
      for (const e of l.E) {
        if (e.monthly) continue;
        put('eq', N(e.amount), venKey(e.vendor) + '|' + (e.name || ''), e.vendor || '장비업체', e.name || '장비', 1);
        if (!l.ok) c.pendEq += N(e.amount);
      }
    }
    for (const x of l.X) if (x.status !== 'rej') put('ex', N(x.amount), 'e|' + x.cat, x.cat || '기타', '현장 경비', 1);
  }
  for (const r of rentalsOf(sid)) { const v = rentAmt(r, from, to && to < t ? to : t); if (v) put('eq', v, 'r|' + r.id, r.vendor || '장비업체', (r.name || '장비') + ' (월대)', 0); }
  for (const x of S.data.safetyItems) if (x.site_id === sid && hit(x.spent_date) && safeAmt(x)) put('ex', safeAmt(x), 's|' + x.cat, x.cat || '안전관리비', '안전관리비', 1);
  for (const x of S.data.materials) if (live(x) && x.site_id === sid && hit(x.traded_on)) put('mat', N(x.amount), venKey(x.vendor) + '|' + x.item, x.vendor || '거래처 미입력', x.item, 1);
  for (const k of subsOf(sid)) for (const cl of claimsOf(k.id)) if (cl.status === '확정' && hit(cl.confirmed_on || cl.claimed_on)) put('out', N(cl.conf_amount), k.id, (S.data.vendors.find(v => v.id === k.vendor_id) || {}).name || '(업체)', k.trade || '', 1);
  c.tot = c.lab + c.eq + c.ex + c.mat + c.out;
  return c;
}

// 이월 금액을 넣은 항목은 기준일까지의 앱 기록을 누계·결제 대기에서 뺀다 (이월 금액에 이미 들어 있으므로)
export const carryCut = (sid, k) => { const cr = siteOf(sid).carry; return cr && cr.until && cr[k] > 0 ? cr.until : ''; };

// P: 'YYYY-MM' 또는 ''(누계, 도입 전 이월 포함)
export function siteCost(sid, P, sink) {
  if (P) return costRange(sid, P + '-01', P + '-' + pad(monthEnd(P)), sink);
  const cr = siteOf(sid).carry || {}, cut = k => carryCut(sid, k);
  const c = costRange(sid, '', '', sink && ((k, ...a) => { if (!cut(k)) sink(k, ...a); }));
  if (CARRY_K.some(cut)) {
    const b = costRange(sid, addD(cr.until, 1), '', sink && ((k, ...a) => { if (cut(k)) sink(k, ...a); }));
    for (const k of CARRY_K) if (cut(k)) { c.skip += c[k] - b[k]; c[k] = b[k]; }
    if (cut('lab')) { c.pendLab = b.pendLab; c.g = b.g; }
    if (cut('eq')) c.pendEq = b.pendEq;
  }
  for (const k of CARRY_K) if (cr[k]) { c[k] += cr[k]; c.carry += cr[k]; if (sink) sink(k, cr[k], '~carry', '도입 전 이월', cr.until ? dshort(cr.until) + '까지' : '', 0); }
  c.tot = c.lab + c.eq + c.ex + c.mat + c.out;
  return c;
}

export const CHG_DONE = ['합의', '오프라인 정산완료'];
export const extraOf = sid => S.data.extraWorks.filter(x => live(x) && x.site_id === sid);

// 도급 대비 잔여·예상. 소장은 본사가 보이기로 정한 현장만 서버가 계산한 숫자로 받고, 나머지는 null
export function siteOutlook(sid) {
  const s = siteOf(sid), done = (rev, cost, outLeft, x) => { const left = rev - cost, est = left - outLeft; return Object.assign({ s, rev, cost, outLeft, left, est, rate: rev ? Math.round(est / rev * 1000) / 10 : 0 }, x); };
  if (S.membership && S.membership.role === 'manager') return s.outlook ? done(s.outlook.rev, s.outlook.cost, s.outlook.outLeft, { chgAmt: 0 }) : null;
  const chgAmt = extraOf(sid).filter(x => CHG_DONE.includes(x.status)).reduce((t, x) => t + N(x.agreed_amt), 0);
  const outLeft = subsOf(sid).reduce((t, k) => t + Math.max(0, N(k.amount) - claimsOf(k.id).reduce((a, c) => a + (c.status === '확정' ? N(c.conf_amount) : 0), 0)), 0);
  const c = siteCost(sid, '');
  return done(N(s.amount) + chgAmt, c.tot, outLeft, { chgAmt, c });
}
export const plSig = o => (!o.rev ? ['none', '도급 미입력'] : o.est < 0 ? ['bad', '적자 예상'] : o.rate < 5 ? ['warn', '이익률 낮음'] : ['ok', '정상']);
export const PL_NOTE = '예상 손익 = 실제 계약 금액(최초 도급 + 추가공사 합의) − 실제 투입 금액(노무·자재·장비·외주·현장경비) − 외주 계약 잔액. 앞으로 들어갈 직영 노무비·장비비·경비와 보험료·본사 관리비는 빠져 있어 실제보다 크게 나옵니다 (직영 잔여 공사비 반영 전). 금액은 공급가 기준(부가세 별도)입니다.';

// 여러 현장 합계. sid 없으면 회사 전체. 도입 전 이월은 날짜가 없어 기간 합계에는 넣지 않는다.
export function costIn(from, to, sid) {
  const r = zero();
  for (const id of (sid ? [sid] : S.data.sites.map(s => s.id))) { const c = costRange(id, from, to); for (const k in r) r[k] += c[k]; }
  return r;
}
export const monthCost = (mm, sid) => costIn(mm + '-01', mm + '-' + pad(monthEnd(mm)), sid);

/* ===================== 지급: 확정분 − 지급 기록 ===================== */

// 서버 cost_payments.item_key 와 같은 규칙
export const itemKey = (kind, a, vendor) => kind + '|' + (kind === 'lab' || kind === 'eq' ? a + '|' + (kind === 'eq' ? venKey(vendor) : '') : a);
export const payDue = d => nextMonth((d || today()).slice(0, 7)) + '-10';     // 기본 결제 예정일: 다음 달 10일
export const livePays = () => S.data.costPays.filter(live);
export const paidRef = (kind, id) => livePays().find(p => p.kind === kind && p.ref_id === id) || null;                 // 본사·대표
export const refundDone = id => S.data.refunds.some(x => x.receipt_id === id) || !!paidRef('ref', id);                   // 소장은 서버가 보낸 목록으로

// 확정된 노무비(현장·월)와 장비비(현장·월·업체). full: 이월 기준일로 자르지 않은 전체 (지급 내역 대조용)
export function payBase(sids, full) {
  const t = today(), cm = t.slice(0, 7), M = new Map();
  const at = (sid, kind, month, vendor) => { const ik = itemKey(kind, month, vendor), key = sid + '|' + ik; let r = M.get(key); if (!r) M.set(key, r = { kind, ik, site: sid, month, vendor: vendor || '', amt: 0, ppl: new Set() }); return r; };
  for (const sid of sids) {
    const cutL = full ? '' : carryCut(sid, 'lab'), cutE = full ? '' : carryCut(sid, 'eq');
    for (const l of logsOf(sid)) {
      if (l.off || !l.ok) continue;
      const mo = l.date.slice(0, 7);
      if (l.date > cutL) for (const w of l.W) if (isLabor(w)) { const r = at(sid, 'lab', mo); r.amt += N(w.work_qty) * N(w.wage); r.ppl.add(w.worker_id || w.name); }
      if (l.date > cutE) for (const e of l.E) if (!e.monthly && N(e.amount)) at(sid, 'eq', mo, e.vendor).amt += N(e.amount);
    }
    const from = cutE ? addD(cutE, 1) : '';
    for (const rt of rentalsOf(sid)) for (let mo = rt.start_date.slice(0, 7); mo <= cm && (!rt.end_date || mo <= rt.end_date.slice(0, 7)); mo = nextMonth(mo)) {
      const amt = rentAmt(rt, from > mo + '-01' ? from : mo + '-01', mo < cm ? mo + '-' + pad(monthEnd(mo)) : t); if (!amt) continue;
      const r = at(sid, 'eq', mo, rt.vendor); r.amt += amt; r.rent = true;
    }
  }
  return M;
}
