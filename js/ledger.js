// 경리 전달용 공무 장부 — 공무 5분류(노무 · 자재 · 장비 · 외주 · 현장경비)를 한 표로 모은다.
//   단테 경리부가 그대로 받아 회계 계정만 붙이기 편하도록 날짜·현장·공무분류·거래처/성명·품목/내용·공급가·VAT·합계·증빙구분·지급상태·미지급금·비고 로 정리한다.
//   · 공급가 · VAT(10% 원미만 절사 Math.floor(supply * 0.1)) · 합계 3열. 노무(직영·일용 일당)는 비과세 → VAT 0원.
//   · 미지급금은 공급가 기준(부가세 별도) — 대표 경영 현황의 미지급금과 같은 기준.
//   · 지급 기록은 cost_payments(노무·장비 월별 / 자재·안전·경비 건별)와 sub_payments(외주 계약별)를 쓴다.
import { S } from './state.js?v=20261231-2';
import { today, vatOf, pad, monthEnd, nextMonth, venKey, downloadCsv, downloadExcel, fg, num, dshort } from './util.js?v=20261231-2';
import { live, rentAmt } from './cost.js?v=20261231-2';
import { siteName } from './derive.js?v=20261231-2';
import { LEDGER_HEAD } from './config.js?v=20261231-2';

const LOG_ST = { entered: '확인 대기', returned: '수정 요청', confirmed: '확정' };

const rangeOk = (d, from, to) => (!from || (d || '') >= from) && (!to || (d || '') <= to);

// rows: [{ date, siteId, cat, party, what, supply, vat, total, proof, status, unpaid, memo }]
export function ledgerRows({ site = '', from = '', to = '' } = {}) {
  const D = S.data, out = [];
  const okSite = sid => !site || sid === site;
  const pays = D.costPays.filter(live);
  const logs = new Map(D.dailyLogs.map(l => [l.id, l]));
  const lwByLog = new Map();
  for (const w of D.logWorkers) { if (!lwByLog.has(w.log_id)) lwByLog.set(w.log_id, []); lwByLog.get(w.log_id).push(w); }
  const leByLog = new Map();
  for (const e of D.logEquipment) { if (!leByLog.has(e.log_id)) leByLog.set(e.log_id, []); leByLog.get(e.log_id).push(e); }

  /* ---------- 1) 노무 — 직영·인력사무소 출역 (업체 소속은 외주로 잡으므로 노무에서 뺀다) ---------- */
  const labGroups = new Map();   // site|month
  for (const l of D.dailyLogs) {
    if (l.is_off || !okSite(l.site_id) || !rangeOk(l.log_date, from, to)) continue;
    for (const w of (lwByLog.get(l.id) || [])) {
      const q = Number(w.work_qty) || 0; if (!(q > 0) || w.pay_type === '업체') continue;
      const supply = Math.round(q * (Number(w.wage) || 0)); if (!supply) continue;
      const key = l.site_id + '|' + String(l.log_date).slice(0, 7);
      if (!labGroups.has(key)) labGroups.set(key, { site: l.site_id, month: String(l.log_date).slice(0, 7), total: 0, rows: [] });
      const g = labGroups.get(key); g.total += supply;
      const row = {
        date: l.log_date, siteId: l.site_id, site: siteName(l.site_id), cat: '노무',
        party: w.name + (w.org && w.org !== w.pay_type ? ' (' + w.org + ')' : ''),
        what: (w.job || w.pay_type || '') + ' ' + fg(q) + '공수 × ' + num(w.wage) + '원' + (w.is_wage_override ? ' (당일 단가 변경' + (w.wage_reason ? ': ' + w.wage_reason : '') + ')' : ''),
        supply, vat: 0, total: supply, proof: '작업일보(출역부)',
        status: '', unpaid: 0,
        memo: [l.status === 'confirmed' ? '' : (LOG_ST[l.status] || l.status), w.pay_type === '사무소' ? '인력사무소(수수료 별도)' : ''].filter(Boolean).join(' · '),
      };
      g.rows.push(row); out.push(row);
    }
  }
  for (const g of labGroups.values()) {
    const paid = pays.filter(p => p.kind === 'lab' && p.site_id === g.site && p.month === g.month).reduce((t, p) => t + Number(p.amount || 0), 0);
    const unpaid = Math.max(0, g.total - paid);
    const st = unpaid <= 0 ? '지급 완료' : paid > 0 ? '일부 지급' : '미지급';
    g.rows.forEach(r => { r.status = st; });
    if (unpaid > 0) { const last = g.rows[g.rows.length - 1]; last.unpaid = unpaid; last.memo = [last.memo, g.month + ' 월 정산 미지급 ' + num(unpaid) + '원'].filter(Boolean).join(' · '); }
  }

  /* ---------- 2) 장비 — 일대(일보) + 월대(임대차 일할) ---------- */
  const eqGroups = new Map();   // site|month|vendorKey
  const addEq = (sid, date, vendor, what, supply, proof, memo) => {
    if (!(supply > 0)) return;
    const key = sid + '|' + String(date).slice(0, 7) + '|' + venKey(vendor);
    if (!eqGroups.has(key)) eqGroups.set(key, { site: sid, month: String(date).slice(0, 7), vendor: vendor || '', total: 0, rows: [] });
    const g = eqGroups.get(key); g.total += supply;
    const row = { date, siteId: sid, site: siteName(sid), cat: '장비', party: vendor || '장비업체', what, supply, vat: vatOf(supply), total: supply + vatOf(supply),
      proof, status: '', unpaid: 0, memo: memo || '' };
    g.rows.push(row); out.push(row);
  };
  for (const l of D.dailyLogs) {
    if (l.is_off || !okSite(l.site_id) || !rangeOk(l.log_date, from, to)) continue;
    for (const e of (leByLog.get(l.id) || [])) {
      if (e.monthly) continue;
      addEq(l.site_id, l.log_date, e.vendor, (e.name || '장비') + (e.is_exception ? ' (단가 예외)' : ''), Number(e.amount) || 0, '작업일보(장비)', l.status === 'confirmed' ? '' : (LOG_ST[l.status] || l.status));
    }
  }
  for (const rt of D.rentals.filter(live)) {
    if (!okSite(rt.site_id) || !rt.start_date) continue;
    const cm = today().slice(0, 7);
    for (let m = String(rt.start_date).slice(0, 7); m <= cm; m = nextMonth(m)) {
      if (rt.end_date && m > String(rt.end_date).slice(0, 7)) break;
      const ms = m + '-01', me = m + '-' + pad(monthEnd(m));
      const amt = rentAmt(rt, ms, me < today() ? me : today()); if (!amt) continue;
      const d = m === cm ? today() : (rt.end_date && rt.end_date < me ? rt.end_date : me);
      if (!rangeOk(d, from, to)) continue;
      addEq(rt.site_id, d, rt.vendor, (rt.name || '장비') + ' 월대 (월 ' + num(rt.monthly_rate) + '원 일할)', amt, '임대차계약(월대)', m === cm ? '이번 달 — 오늘까지 일할' : '');
    }
  }
  for (const g of eqGroups.values()) {
    const vk = venKey(g.vendor);
    const paid = pays.filter(p => p.kind === 'eq' && p.site_id === g.site && p.month === g.month && venKey(p.vendor) === vk).reduce((t, p) => t + Number(p.amount || 0), 0);
    const unpaid = Math.max(0, g.total - paid);
    const st = unpaid <= 0 ? '지급 완료' : paid > 0 ? '일부 지급' : '미지급';
    g.rows.forEach(r => { r.status = st; });
    if (unpaid > 0) { const last = g.rows[g.rows.length - 1]; last.unpaid = unpaid; last.memo = [last.memo, g.month + ' 월 정산 미지급 ' + num(unpaid) + '원'].filter(Boolean).join(' · '); }
  }

  /* ---------- 3) 자재 — materials (영수증·명세서 반영분 포함) ---------- */
  const matPaid = new Map(pays.filter(p => p.kind === 'mat' && p.ref_id).map(p => [p.ref_id, p]));
  for (const x of D.materials.filter(live)) {
    if (!okSite(x.site_id) || !rangeOk(x.traded_on, from, to)) continue;
    const supply = Number(x.amount) || 0; if (!(supply > 0)) continue;
    const paid = matPaid.get(x.id);
    out.push({ date: x.traded_on, siteId: x.site_id, site: siteName(x.site_id), cat: '자재', party: x.vendor || '거래처 미입력', what: x.item || '',
      supply, vat: vatOf(supply), total: supply + vatOf(supply),
      proof: /영수증|명세서/.test(x.memo || '') ? '거래명세서·영수증' : '세금계산서·거래명세서',
      status: paid ? '지급 완료' : '미지급', unpaid: paid ? 0 : supply, memo: x.memo || '' });
  }

  /* ---------- 4) 외주 — 확정 기성 (sub_claims) vs 지급 (sub_payments) ---------- */
  const ven = new Map(D.vendors.map(v => [v.id, v]));
  const subPaidBy = new Map();
  for (const p of D.subPays.filter(live)) subPaidBy.set(p.contract_id, (subPaidBy.get(p.contract_id) || 0) + (Number(p.amount) || 0));
  const claims = D.subClaims.filter(live).filter(c => c.status === '확정')
    .filter(c => { const k = D.subs.find(s => s.id === c.contract_id); return k && okSite(k.site_id); })
    .slice().sort((a, b) => (String(a.confirmed_on || a.claimed_on || '') < String(b.confirmed_on || b.claimed_on || '') ? -1 : 1));
  for (const c of claims) {
    const k = D.subs.find(s => s.id === c.contract_id);
    const d = c.confirmed_on || c.claimed_on || '';
    if (!rangeOk(d, from, to)) continue;
    const supply = Number(c.conf_amount) || 0; if (!(supply > 0)) continue;
    let left = subPaidBy.get(k.id) || 0;
    const against = Math.min(supply, left); left -= against;
    const unpaid = supply - against;
    const v = ven.get(k.vendor_id) || {};
    out.push({ date: d, siteId: k.site_id, site: siteName(k.site_id), cat: '외주', party: v.name || '(업체)', what: (k.trade || '외주') + ' ' + (c.no || 1) + '회 기성'
      + (c.confirmed_on ? ' (확정 ' + dshort(c.confirmed_on) + ')' : ''),
      supply, vat: vatOf(supply), total: supply + vatOf(supply), proof: '세금계산서·도급계약(기성 확정)',
      status: unpaid <= 0 ? '지급 완료' : against > 0 ? '일부 지급' : '미지급', unpaid, memo: k.memo || '' });
  }

  /* ---------- 5) 현장경비 — 현장 경비 영수증(expense_receipts) + 안전관리비(safety_items) ---------- */
  const refPaid = new Map(pays.filter(p => p.kind === 'ref' && p.ref_id).map(p => [p.ref_id, p]));
  for (const r of D.receipts) {
    if (r.status === 'rej' || !okSite(r.site_id) || !rangeOk(r.spent_date, from, to)) continue;
    const supply = Number(r.amount) || 0; if (!(supply > 0)) continue;
    const cash = String(r.pay || '').startsWith('현금');
    const paid = refPaid.get(r.id);
    out.push({ date: r.spent_date, siteId: r.site_id, site: siteName(r.site_id), cat: '현장경비', party: r.pay || '현장경비',
      what: '[' + (r.cat || '경비') + '] ' + (r.memo || ''), supply, vat: vatOf(supply), total: supply + vatOf(supply),
      proof: r.receipt_path ? '영수증 첨부' : '증빙 없음',
      status: cash ? (paid ? '지급 완료' : '미지급(선지급 정산)') : (r.status === 'ok' ? '확정' : '확인 대기'),
      unpaid: cash && !paid ? supply : 0, memo: [r.status === 'ok' ? '경비 확정' : (r.status === 'rej' ? '반려' : '경비 확인 대기'), r.memo ? '' : ''].filter(Boolean).join(' · ') });
  }
  const safePaid = new Map(pays.filter(p => p.kind === 'safe' && p.ref_id).map(p => [p.ref_id, p]));
  for (const x of D.safetyItems) {
    if (x.status === 'rej' || !okSite(x.site_id) || !rangeOk(x.spent_date, from, to)) continue;
    const supply = Number(x.amount) || 0; if (!(supply > 0)) continue;
    const paid = safePaid.get(x.id);
    out.push({ date: x.spent_date, siteId: x.site_id, site: siteName(x.site_id), cat: '현장경비', party: x.vendor || '거래처 미입력',
      what: '[안전관리비] ' + (x.cat || '') + ' · ' + (x.name || ''), supply, vat: vatOf(supply), total: supply + vatOf(supply),
      proof: '안전관리비 증빙', status: paid ? '지급 완료' : '미지급', unpaid: paid ? 0 : supply,
      memo: x.status === 'ok' ? '본사 확인' : '증빙 확인 대기' });
  }

  const catOrder = { '노무': 0, '자재': 1, '장비': 2, '외주': 3, '현장경비': 4 };
  out.sort((a, b) => (a.date === b.date ? (catOrder[a.cat] - catOrder[b.cat]) : (String(a.date) < String(b.date) ? -1 : 1)));
  return out;
}

export function ledgerTotals(rows) {
  const t = { supply: 0, vat: 0, total: 0, unpaid: 0, byCat: {} };
  for (const r of rows) {
    t.supply += r.supply; t.vat += r.vat; t.total += r.total; t.unpaid += r.unpaid || 0;
    const c = t.byCat[r.cat] || (t.byCat[r.cat] = { n: 0, supply: 0, vat: 0, total: 0, unpaid: 0 });
    c.n++; c.supply += r.supply; c.vat += r.vat; c.total += r.total; c.unpaid += r.unpaid || 0;
  }
  return t;
}

// CSV 값: 숫자 칸은 그대로 숫자(쉼표 없음), 빈 미지급금은 0 대신 빈칸이 알아보기 쉽지만 합계를 위해 0
export const ledgerCsvRows = rows => rows.map(r => [r.date, r.site, r.cat, r.party, r.what, r.supply, r.vat, r.total, r.proof, r.status, r.unpaid || 0, r.memo || '']);

export function ledgerFileBase({ site = '', from = '', to = '' } = {}) {
  const s = site ? siteName(site).replace(/\s+/g, '') : '전체현장';
  const p = (from || to) ? ((from || '처음') + '~' + (to || '오늘')) : '전체기간';
  return '공무온_경리전달용_' + s + '_' + p + '_' + today();
}

export function downloadLedgerCsv(rows, filt) {
  downloadCsv(ledgerFileBase(filt) + '.csv', [LEDGER_HEAD, ...ledgerCsvRows(rows)]);
}
export function downloadLedgerExcel(rows, filt) {
  downloadExcel(ledgerFileBase(filt) + '.xls', LEDGER_HEAD, ledgerCsvRows(rows));
}
