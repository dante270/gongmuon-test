// 일보 탭 (v2.1) — 퇴근 전 30초 컷: ① 현장 사진 여러 장(필수 · 최대 15장 · 사진별 한 줄 메모) → ② [어제 인원 그대로] 개인별 출역 명부 → ③ 장비 칩 + 오늘 금액 1칸 →
//   ④ 오늘의 작업 내용(여러 줄 textarea, 엔터로 줄바꿈) → 제출. 개인별 원장(성명·직종·소속·공수·적용 일당·금액)은 100% 유지하고,
//   당일 직종·일당 예외는 명부 기본을 바꾸지 않고 "오늘 하루만" 덮어쓴다 (최저임금 미달 저장 차단 — 2026년 10,320원/시).
import { S } from '../state.js?v=20261231-8';
import { saveDailyLog, uploadSitePhoto, getSignedUrl, updateSitePhotoCaption, deleteSitePhoto } from '../data.js?v=20261231-8';
import { el, col, dshort, today, addD, won, num, fg, unc, moneyInput, flash, openModal, closeModal, DOW, fmtTime } from '../util.js?v=20261231-8';
import { isHQ, isExec, mySites, siteById, siteName, logBySiteDate, logWorkersOf, logEquipmentOf, logTotals, rosterWorkers, siteKind, safetyManaged, sitePeriod, managersOfSite, receiptsOfLog, workerFee, siteDone, siteDoneDate } from '../derive.js?v=20261231-8';
import { LOG_STATUS, WAGE_PRESETS, WAGE_REASONS, WAGE_QTY, minWageFor } from '../config.js?v=20261231-8';
import { render, ensureDailySite, reloadNow, goInput } from '../shell.js?v=20261231-8';
import { openNewWorkerModal } from './contracts.js?v=20261231-8';
import { openNewEquipModal } from './equip_contract.js?v=20261231-8';

// 시제품 v4.18: 현장 사진은 장수 제한 없이 여러 장(사진마다 공정 메모 1개).
let photoSeq = 0;

/* ===================== v=20261230-9 — 시제품(gongmu-on.co.kr) 현장일보 디자인 헬퍼 =====================
   · dayFmt: 시제품 dlabel 형식 「12/31 (목)」 · eokTxt: 「28.5억원」 · secHead: 파란 세로바+번호 배지 섹션 헤더 · cameraSvg: 점선 사진 박스 카메라 아이콘 */
const dayFmt = s => {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(s);
  return m + '/' + d + ' (' + DOW[new Date(y, m - 1, d).getDay()] + ')';
};
const mdOfIso = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? String(iso).slice(0, 10) : (d.getMonth() + 1) + '/' + d.getDate(); };
const eokTxt = n => {
  n = Number(n) || 0;
  if (n >= 1e8) return (Math.round(n / 1e7) / 10) + '억원';
  if (n >= 1e4) return Math.round(n / 1e4).toLocaleString('ko-KR') + '만원';
  return num(n) + '원';
};
function secHead(num, title, sub, right) {
  return el('div', { class: 'sechead' },
    el('span', { class: 'secbar', 'aria-hidden': 'true' }),
    el('span', { class: 'secnum' }, String(num)),
    el('div', { class: 'sectitle' }, el('h2', { class: 'sech2' }, title), sub ? el('span', { class: 'secsub' }, sub) : null),
    right ? el('div', { class: 'secright' }, right) : null);
}
function cameraSvg() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M4 8h3.5l1.5-2.5h6L16.5 8H20v11H4z M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z');
  svg.append(path);
  return svg;
}

/* ===================== 초안 (명부 + 어제/저장된 일보) ===================== */

const draftKey = (site, date, log) => site + '|' + date + '|' + (log ? log.id + ':' + (log.updated_at || '') : 'new');

// 장비 라벨 — kind 와 spec 이 같은 말을 되풀이하지 않게 합친다. ('굴착기' + '017W 굴착기' → '017W 굴착기', '지게차' + '지게차' → '지게차')
export function eqLabel(kind, spec) {
  const k = String(kind || '').trim(), s = String(spec || '').trim();
  if (!k && !s) return '장비';
  if (!k) return s;
  if (!s || s === k) return k;
  const kl = k.toLowerCase().replace(/\s+/g, ''), sl = s.toLowerCase().replace(/\s+/g, '');
  if (sl.includes(kl)) return s;
  if (kl.includes(sl)) return k;
  return k + ' ' + s;
}
const eqDisplay = e => (e.kind ? eqLabel(e.kind, e.spec || e.name || '') : (e.name || '장비'));
const dig = s => String(s || '').replace(/\D/g, '');
const birth6 = b => { const d = dig(b); return d.length >= 8 ? d.slice(2, 8) : d; };   // YYYYMMDD → 주민번호 앞 6자리(YYMMDD) — 뒷자리는 다루지 않는다

function blankLine(w) {
  const baseJob = w.job || '';
  const baseWage = Number(w.wage) || 0;
  return { key: w.id, worker_id: w.id, name: w.name, org: w.org || (w.pay_type === '직영' ? '직영' : ''), pay_type: w.pay_type || '직영',
    job: baseJob, base_job: baseJob, wage: baseWage, base_wage: baseWage, fee_rate: w.pay_type === '사무소' ? 0.1 : 0,
    qty: 1, present: false, reason: '', manual: false, served: false, rowId: null, servedAt: null };
}

function buildDraft(site, date, log) {
  const lw = log ? logWorkersOf(log.id) : [];
  const byWid = new Map(lw.filter(w => w.worker_id).map(w => [w.worker_id, w]));
  const workers = rosterWorkers().map(w => {
    const L = blankLine(w);
    const r = byWid.get(w.id);
    if (r) Object.assign(L, { name: r.name || w.name, org: r.org || L.org, pay_type: r.pay_type || L.pay_type,
      job: r.job || L.base_job, base_job: r.base_job || L.base_job, wage: Number(r.wage) || L.base_wage,
      base_wage: Number(r.base_wage) || L.base_wage, fee_rate: Number(r.fee_rate) || L.fee_rate,
      qty: Number(r.work_qty) || 1, present: (Number(r.work_qty) || 0) > 0, reason: r.wage_reason || '',
      rowId: r.id, served: !!r.confirm_served_at, servedAt: r.confirm_served_at || null });
    return L;
  });
  // 명부에 없는 사람(기존 일보에 수동으로 남아 있던 라인)도 그대로 보존
  for (const r of lw) if (!r.worker_id) workers.push({ key: 'm:' + r.name, worker_id: null, name: r.name, org: r.org || r.pay_type, pay_type: r.pay_type || '직영',
    job: r.job || '', base_job: r.base_job || r.job || '', wage: Number(r.wage) || 0, base_wage: Number(r.base_wage) || Number(r.wage) || 0,
    fee_rate: Number(r.fee_rate) || 0, qty: Number(r.work_qty) || 1, present: true, reason: r.wage_reason || '', manual: true,
    rowId: r.id, served: !!r.confirm_served_at, servedAt: r.confirm_served_at || null });

  const le = log ? logEquipmentOf(log.id) : [];
  const leByEid = new Map(le.filter(e => e.equipment_id).map(e => [e.equipment_id, e]));
  const equipment = S.data.equipment.filter(q => q.active !== false).map(q => {
    const def = q.monthly ? Math.round((Number(q.month_rate) || 0) / 30) : (Number(q.day_rate) || 0);
    const L = { key: q.id, equipment_id: q.id, name: eqLabel(q.kind, q.spec), kind: q.kind || '', spec: q.spec || '', reg_no: q.reg_no || '', vendor: q.vendor || '', op_name: q.op_name || '', op_phone: q.op_phone || '',
      day_rate: Number(q.day_rate) || 0, month_rate: Number(q.month_rate) || 0, default_amt: def, on: false, amount: def, basis: q.monthly ? 'month30' : 'day' };
    const r = leByEid.get(q.id);
    if (r && !r.monthly) Object.assign(L, { vendor: r.vendor || L.vendor, on: true, amount: Number(r.amount) || 0,
      default_amt: Number(r.base_amount) || def, basis: r.basis || L.basis, rowId: r.id });
    return L;
  });
  for (const r of le) if (!r.equipment_id || !equipment.some(e => e.equipment_id === r.equipment_id)) {
    if (r.monthly) continue;
    equipment.push({ key: 'e:' + r.name, equipment_id: r.equipment_id || null, name: r.name, kind: r.kind || '', spec: '', reg_no: r.reg_no || '', vendor: r.vendor || '', op_name: '', op_phone: '',
      day_rate: Number(r.base_amount) || Number(r.amount) || 0, month_rate: 0, default_amt: Number(r.base_amount) || Number(r.amount) || 0, on: true,
      amount: Number(r.amount) || 0, basis: r.basis || 'day', rowId: r.id });
  }
  // v=20261230-6 — 현장 사진 여러 장(최대 15장). 기존 단일 photoFile/existingPhoto 를 photos(기존 행)+newPhotos(새 파일) 배열로 바꿨다.
  //   · 기존 사진(site_photos 행): 한 줄 메모 수정·삭제 표시 가능 → 저장할 때 반영
  //   · 새 사진: 파일 + 미리보기(blob URL) + 한 줄 메모 → 저장할 때 각각 site_photos 1행씩 올린다
  const exPhotos = log ? S.data.sitePhotos.filter(p => p.log_id === log.id)
    .slice().sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))) : [];
  const photos = exPhotos.map(p => ({ key: 'ex:' + p.id, id: p.id, path: p.photo_path, name: p.photo_name || '',
    caption: p.caption || '', origCaption: p.caption || '', removed: false }));
  return { site, date, logId: log ? log.id : null, workers, equipment, work: (log && log.work) || '', weather: (log && log.weather) || '맑음', note: (log && log.note) || '',
    photos, newPhotos: [], locked: !!(log && log.status === 'confirmed') || isHQ() || isExec() || ((site && (site.status === '준공' || site.site_phase === '준공 완료')) && !log) };
}

/* ===================== 계산 ===================== */

export function dailyTotals(draft) {
  let people = 0, gongsu = 0, direct = 0, officeGross = 0, officePay = 0, officeFee = 0, vendor = 0, ovN = 0;
  for (const w of draft.workers) {
    if (!w.present) continue;
    const q = Number(w.qty) || 0;
    if (!(q > 0)) continue;
    people++; gongsu += q;
    const gross = Math.round(q * (Number(w.wage) || 0));
    if (w.pay_type === '직영') direct += gross;
    else if (w.pay_type === '사무소') { const f = Math.round(gross * (Number(w.fee_rate) || 0.1)); officeGross += gross; officeFee += f; officePay += gross - f; }
    else vendor += gross;
    if (isOverride(w)) ovN++;
  }
  let eq = 0, eqN = 0, eqExN = 0;
  for (const e of draft.equipment) if (e.on) { eq += Number(e.amount) || 0; eqN++; if (Number(e.amount) !== Number(e.default_amt)) eqExN++; }
  return { people, gongsu, direct, officeGross, officePay, officeFee, vendor, labor: direct + officeGross, ovN, eq, eqN, eqExN };
}

export const isOverride = w => !!w.present && (w.job !== w.base_job || Number(w.wage) !== Number(w.base_wage));

/* ===================== 화면 ===================== */


/* ===================== v=20261231-4 — 시제품 v4.18 현장일보 헬퍼 =====================
   · sitebarNode: 상단 한 줄 칩 바(현장 선택/구분/공기/D-day/도급/날짜) — 현장소장 입력·오늘 현황·본사 목록 공용
   · dayDetailNode: 일보 한 건 상세(출역·장비·경비·작업·사진·이력)
   · sojangStatusNode: 「본사 확인 결과」 최근 5건 — 확정 전 [수정하기], 확정 건 수정 불가
   · dailyTodayStatus: v4.18 「오늘 일보」 상태 카드 — 확정 전 [오늘 일보 수정하기] 로 제출본 그대로 다시 고쳐 재제출 */
function sitebarNode(sites, site, date, managerMode) {
  const pp = sitePeriod(site);
  const mgrNames = managersOfSite(site.id).map(x => x.member && x.member.name).filter(Boolean);
  const jobBits = [];
  // v=20261231-6 — 이름이 이미 '소장'으로 끝나면('현장소장') 접미사를 덧붙이지 않는다('현장소장 소장' → '현장소장'). '김현우'는 그대로 '김현우 소장'.
  if (managerMode && mgrNames.length) jobBits.push(el('span', null, el('b', null, mgrNames.map(n => /소장\s*$/.test(n) ? n : n + ' 소장').join(', '))));
  if (Number(site.amount) > 0) jobBits.push(el('span', null, '도급 ' + eokTxt(site.amount)));
  const pick = managerMode
    ? el('span', { class: 'sitchip sel', id: 'dl-site-chip', title: site.name || '' },
        el('select', { id: 'dl-site', 'aria-label': '현장 선택', title: site.name || '', onchange: e => { S.daily.site = e.target.value; S.daily.draft = null; S.daily.draftFor = ''; S.daily.dirty = false; S.daily.editing = false; S.daily.date = today(); render(); } },
          sites.map(s => el('option', { value: s.id, selected: s.id === S.daily.site }, s.name + (s.status !== '진행' ? ' (' + s.status + ')' : '')))))
    : el('span', { style: 'display:inline-flex;flex-wrap:wrap;gap:6px' },
        sites.map(s => el('button', { type: 'button', class: 'sitchip', id: 'dl-schip-' + s.id, 'aria-pressed': String(s.id === S.daily.site),
          onclick: () => { S.daily.site = s.id; S.daily.draft = null; S.daily.draftFor = ''; S.daily.dirty = false; S.daily.editing = false; render(); } }, el('b', null, s.name))));
  return el('div', { class: 'sitebar', id: 'dl-sitebar' },
    pick,
    el('span', { class: 'sitejob', id: 'sitejob' },
      el('span', { class: 'chip' + (siteKind(site) === '관급' ? ' or' : ''), id: 'dl-kind-chip' }, siteKind(site)),
      !safetyManaged(site) ? el('span', { class: 'chip', id: 'dl-safety-chip' }, '안전관리비 미적용') : null,
      pp.has ? el('span', { class: 'sitedates', id: 'dl-dates' },
        el('span', { class: 'sd-lbl' }, '착공'), el('b', null, site.start_date), el('span', { class: 'sd-t' }, '~'),
        el('span', { class: 'sd-lbl' }, pp.done ? '준공완료' : '준공'), el('b', null, pp.done && pp.doneDate ? pp.doneDate : site.end_date)) : null,
      (pp.has || pp.done) ? el('span', { class: 'ddayb ' + pp.cls, id: 'dl-dday' }, pp.badge) : null,
      (pp.has || pp.done) ? el('span', { class: 'elapb', id: 'dl-elap' }, pp.elapTxt) : null,
      jobBits.length ? el('span', { class: 'ksub jobmgr', id: 'dl-mgr' }, jobBits.flatMap((b, i) => (i ? [' · ', b] : [b]))) : null,
      managerMode ? el('label', { class: 'datepick', for: 'dl-date' }, el('span', { class: 'sd-lbl' }, '날짜'),
        el('input', { id: 'dl-date', type: 'date', value: date, max: today(), 'aria-label': '현장일보 날짜 선택',
          onchange: e => { if (e.target.value) { S.daily.date = e.target.value; S.daily.draft = null; S.daily.draftFor = ''; S.daily.dirty = false; S.daily.editing = false; render(); } } })) : null));
}

function dayDetailNode(log) {
  const lw = logWorkersOf(log.id).filter(w => (Number(w.work_qty) || 0) > 0);
  const le = logEquipmentOf(log.id);
  const exps = receiptsOfLog(log.id);
  const rows = lw.map(w => {
    const ov = w.is_wage_override || w.is_override || (w.job && w.base_job && w.job !== w.base_job) || (Number(w.base_wage) && Number(w.wage) !== Number(w.base_wage));
    return el('tr', null, el('td', null, el('b', null, w.name)), el('td', null, w.job || '', ov ? el('span', { class: 'chip warn' }, '단가 변경') : null, w.is_manual ? el('span', { class: 'chip or' }, '명부 외') : null),
      el('td', null, w.pay_type === '직영' ? '직영' : (w.org || w.pay_type || '')), el('td', { class: 'n' }, fg(w.work_qty)), el('td', { class: 'n' }, num(w.wage)), el('td', { class: 'n' }, num(Math.round((Number(w.work_qty) || 0) * (Number(w.wage) || 0)))));
  });
  const eqs = le.map(x => el('tr', null, el('td', null, eqDisplay(x)), el('td', null, x.vendor || ''), el('td', null, x.monthly ? '월대' : '일대'), el('td', { class: 'n' }, num(x.amount))));
  const expRows = exps.map(x => el('div', { class: 'row between', style: 'border-top:1px dashed var(--line);padding:6px 0' },
    el('span', null, el('b', null, x.cat || '경비'), ' · ' + (x.memo || '') + ' ', el('span', { class: 'chip ' + (x.status === 'ok' || x.status === 'approved' ? 'ok' : x.status === 'rej' ? 'bad' : 'warn') }, x.status === 'ok' || x.status === 'approved' ? '확정' : x.status === 'rej' ? '반려' : '확인 대기')),
    el('span', null, el('b', null, won(x.amount)))));
  const hist = (log.history || []).map(h => el('div', { class: 'ksub' }, (h.at || '') + ' · ' + (h.who || '') + ' · ' + (h.act || '')));
  return el('div', { class: 'detailbox' },
    rows.length ? el('div', { class: 'scroll' }, el('table', { class: 'tbl ctable' }, el('thead', null, el('tr', null, el('th', null, '성명'), el('th', null, '직종'), el('th', null, '소속'), el('th', { class: 'n' }, '공수'), el('th', { class: 'n' }, '일당'), el('th', { class: 'n' }, '지급액'))), el('tbody', null, rows))) : el('div', { class: 'ksub' }, '출역 없음'),
    eqs.length ? el('div', { class: 'scroll', style: 'margin-top:6px' }, el('table', { class: 'tbl ctable' }, el('thead', null, el('tr', null, el('th', null, '장비'), el('th', null, '업체'), el('th', null, '구분'), el('th', { class: 'n' }, '금액'))), el('tbody', null, eqs))) : null,
    expRows.length ? el('div', { style: 'margin-top:6px' }, el('div', { class: 'ksub', style: 'font-weight:800;color:var(--ink)' }, '현장 경비'), expRows) : null,
    (log.work || log.note) ? el('div', { class: 'ksub', style: 'margin-top:6px' }, '작업: ', el('b', { style: 'color:var(--ink);white-space:pre-line' }, log.work || '—'), log.note ? ' · ' + log.note : '', ' · 날씨 ' + (log.weather || '—')) : null,
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '현장 사진 ' + S.data.sitePhotos.filter(p => p.log_id === log.id).length + '장'),
    hist.length ? el('div', { style: 'margin-top:6px' }, hist) : null);
}

function sojangStatusNode(sid) {
  const list = S.data.dailyLogs.filter(l => l.site_id === sid)
    .slice().sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)) || String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 5);
  const rows = list.map(l => {
    const lt = logTotals(l.id);
    const pill = l.status === 'confirmed' ? el('span', { class: 'chip ok' }, '확정') : l.status === 'entered' ? el('span', { class: 'chip warn' }, '본사 확인 대기') : el('span', { class: 'chip bad' }, '수정 요청');
    return el('div', { class: 'row between resrow', 'data-log-id': l.id, 'data-log-status': l.status, style: 'border-top:1px dashed var(--line);padding:8px 0;gap:6px' },
      el('span', { class: 'resl' }, pill, ' ', el('b', null, dayFmt(l.log_date)), ' ', el('span', { class: 'ksub' }, lt.headcount + '명 · ' + fg(lt.gongsu) + '공수 · 노무비 ' + num(lt.labor) + '원')),
      l.status === 'confirmed' ? el('span', { class: 'ksub' }, '확정 완료 · 수정 불가')
        : el('button', { type: 'button', class: 'btn pri sm', id: 'dl-res-go-' + l.id, 'data-reedit': l.status,
            onclick: () => { S.daily.date = l.log_date; S.daily.site = l.site_id; S.daily.draft = null; S.daily.draftFor = ''; S.daily.dirty = false; S.daily.editing = true; render(); } }, '수정하기'));
  });
  return el('section', { class: 'card', id: 'sec-d-result' },
    secHead('↺', '본사 확인 결과', '최근 일보 5건 — 본사 확정 전에는 [수정하기]로 제출본을 그대로 고쳐 다시 제출, 확정 후에는 수정 불가', el('span', { class: 'ksub' }, list.length + '건')),
    rows.length ? el('div', { id: 'dl-res-list' }, rows) : el('div', { class: 'ksub' }, '아직 제출한 일보가 없습니다.'));
}

function dailyTodayStatus(sites, site, log) {
  const t = logTotals(log.id);
  const eqAll = logEquipmentOf(log.id);
  const eq = eqAll.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const vendor = logWorkersOf(log.id).filter(w => w.pay_type === '업체' && (Number(w.work_qty) || 0) > 0).reduce((a, w) => a + Math.round((Number(w.work_qty) || 0) * (Number(w.wage) || 0)), 0);
  const stConf = log.status === 'confirmed', stRet = log.status === 'returned';
  const stLbl = stConf ? '본사 확정 완료' : (stRet ? '본사 수정 요청' : '제출 완료 · 본사 확인 대기');
  const stChip = stConf ? el('span', { class: 'chip ok' }, '확정') : (stRet ? el('span', { class: 'chip bad' }, '수정 요청') : el('span', { class: 'chip warn' }, '확인 대기'));
  const hist = (log.history || []);
  const stamps = ['제출 ' + fmtTime(log.created_at || log.submitted_at).replace(/^\d{4}\.\d+\.\d+ /, '')];
  if (log.updated_at && log.status !== 'confirmed') stamps.push('수정 재제출 ' + fmtTime(log.updated_at).replace(/^\d{4}\.\d+\.\d+ /, ''));
  const wrap = el('div', { id: 'dl-today-status' },
    sitebarNode(sites, site, log.log_date, true),
    el('div', { id: 'dl-head' },
      el('h1', null, '현장일보 ', el('span', { class: 'h1chip', id: 'dl-h1chip' }, '1분 컷')),
      el('div', { class: 'daydate', id: 'dl-daydate' }, dayFmt(log.log_date) + ' · ' + (site.name || ''))),
    el('section', { class: 'card', id: 'sec-d-status' },
      secHead(1, '오늘 일보 — ' + stLbl, dayFmt(log.log_date) + ' 일보를 제출했습니다',
        el('span', { style: 'display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap' }, stChip,
          stConf ? null : el('button', { type: 'button', class: 'btn pri sm', id: 'btn-today-reedit',
            onclick: () => { S.daily.date = log.log_date; S.daily.site = log.site_id; S.daily.draft = null; S.daily.draftFor = ''; S.daily.dirty = false; S.daily.editing = true; render(); } }, '오늘 일보 수정하기'))),
      stRet ? el('div', { class: 'note bad', id: 'daily-return-note', style: 'margin-top:8px' }, '본사 수정 요청 — ' + (log.return_memo || '내용을 확인해 주세요'),
        el('div', { class: 'ksub', style: 'margin-top:3px;color:inherit' }, '[오늘 일보 수정하기]로 내용을 고쳐 다시 제출하면 본사 확인 대기로 돌아갑니다.')) : null,
      el('div', { class: 'pend-nums', style: 'margin-top:2px' },
        el('span', null, '출역 ', el('b', null, t.headcount + '명')), el('span', null, el('b', null, fg(t.gongsu) + '공수')),
        el('span', null, '노무비 ', el('b', null, num(t.labor) + '원')), el('span', null, '업체(외주) ', el('b', null, num(vendor) + '원')),
        el('span', null, '장비 ', el('b', null, eqAll.length + '대 ' + num(eq) + '원'))),
      el('div', { class: 'ksub', id: 'daily-stamp', style: 'margin-top:6px' }, stamps.join(' · ')),
      el('details', { style: 'margin-top:8px' }, el('summary', { style: 'list-style:none;cursor:pointer' }, el('span', { class: 'btn sm' }, '제출한 내용 보기')), dayDetailNode(log)),
      stConf ? el('div', { class: 'note ok', id: 'daily-confirmed-note', style: 'margin-top:8px' }, '확정 완료 · 본사 확인 후 수정 불가 — 본사가 확정한 일보는 수정·재제출할 수 없습니다.')
        : el('div', { class: 'ksub', style: 'margin-top:8px' }, '본사가 확인하면 「확정」으로 바뀝니다 — 확정 전에는 [오늘 일보 수정하기]를 눌러 제출했던 내용 그대로 고쳐 다시 제출할 수 있습니다.')),
    sojangStatusNode(log.site_id));
  return wrap;
}

function dailyLogList(sites) {
  if (!S.daily.site || !sites.some(s => s.id === S.daily.site)) S.daily.site = sites[0].id;
  const site = siteById(S.daily.site) || sites[0];
  const list = S.data.dailyLogs.filter(l => l.site_id === site.id).slice().sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const m = today().slice(0, 7);
  const confM = list.filter(l => l.status === 'confirmed' && String(l.log_date).startsWith(m));
  const pend = list.filter(l => l.status === 'entered').length;
  const done = (site.status === '준공' || site.site_phase === '준공 완료');
  const rows = list.map(l => {
    const lt = logTotals(l.id);
    let labor = 0, eq = 0;
    for (const w of logWorkersOf(l.id)) { const q = Number(w.work_qty) || 0; if (q > 0) labor += Math.round(q * (Number(w.wage) || 0)); }
    for (const e of logEquipmentOf(l.id)) if (!e.monthly) eq += Number(e.amount) || 0;
    const pill = l.status === 'confirmed' ? el('span', { class: 'chip ok' }, '확정') : l.status === 'entered' ? el('span', { class: 'chip warn' }, '확인 대기') : el('span', { class: 'chip bad' }, '수정 요청');
    return el('details', { class: 'rowline', 'data-log-id': l.id },
      el('summary', null, pill, el('span', { class: 'rl-date' }, dayFmt(l.log_date)), el('span', { class: 'rl-main' }, lt.headcount + '명 · ' + fg(lt.gongsu) + '공수'),
        el('span', { class: 'rl-num' }, '노무비 ', el('b', null, num(labor) + '원'), ' · 장비 ', el('b', null, num(eq) + '원')), el('span', { class: 'rl-chev' })),
      el('div', { class: 'rl-body' }, dayDetailNode(l)));
  });
  const wrap = el('div', { id: 'dl-hq-list' },
    sitebarNode(sites, site, today(), false),
    done ? el('div', { class: 'note or donebanner', id: 'daily-done-note', style: 'margin-top:8px' }, el('b', null, '준공 완료 현장 — 추가 정산·열람 모드'), ' · 준공 ' + (siteDoneDate(site) || '—') + ' — 신규 일보 입력은 닫혔고, 과거 일보 열람과 추가 정산·서류 인쇄는 그대로 가능합니다.') : null,
    el('section', { class: 'card', id: 'sec-log-list' },
      secHead(1, '일보 목록', '이번 달 확정 ' + confM.length + '일 · 확인 대기 ' + pend + '건 · 최근순 — 한 줄을 누르면 인원·장비·경비 상세', el('span', { class: 'ksub' }, list.length + '건')),
      rows.length ? el('div', { id: 'dl-log-rows' }, rows) : el('div', { class: 'empty' }, '작업일보가 없습니다.')));
  return wrap;
}

export function viewDaily() {
  ensureDailySite();
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' },
    (isHQ() || isExec()) ? '등록된 현장이 없습니다. [계약 관리 → 원도급 계약]에서 현장을 먼저 등록해 주세요.'
      : '권한이 부여된 현장이 없습니다. 본사가 [계약 관리 → 원도급 계약]에서 소장을 배정하면 여기에 나타납니다.');
  if (isHQ() || isExec()) return dailyLogList(sites);
  const site = siteById(S.daily.site) || {};
  const date = S.daily.date || today();
  const log = logBySiteDate(S.daily.site, date);
  // v4.18 시제품: 오늘 일보가 이미 제출되어 있으면(확정 전) 상태 카드에서 [오늘 일보 수정하기]로 제출본 그대로 다시 연다
  if (!S.daily.editing && date === today() && log) return dailyTodayStatus(sites, site, log);
  const key = draftKey(S.daily.site, date, log);
  if (!S.daily.draft || (!S.daily.dirty && S.daily.draftFor !== key)) {
    S.daily.draft = buildDraft(site, date, log);
    S.daily.draftFor = key;
    S.daily.dirty = false;
  }
  const draft = S.daily.draft;
  const locked = draft.locked;
  const minW = minWageFor(date.slice(0, 7));
  const t = dailyTotals(draft);
  const wrap = col();
  const rnd = () => render();

  const yest = addD(date, -1);
  const yLog = logBySiteDate(S.daily.site, yest);
  const yWorkers = yLog ? logWorkersOf(yLog.id).filter(w => (Number(w.work_qty) || 0) > 0) : [];
  const yCount = yWorkers.length;

  wrap.append(sitebarNode(sites, site, date, true));

  /* ---------- 헤더 — 현장일보 + 1분컷 칩 + 날짜/현장명 + 한 줄 설명 (시제품 톤) ---------- */
  wrap.append(el('div', { id: 'dl-head' },
    el('h1', null, '현장일보 ', el('span', { class: 'h1chip', id: 'dl-h1chip' }, '1분 컷')),
    el('div', { class: 'daydate', id: 'dl-daydate' }, dayFmt(date) + ' · ' + (site.name || ''), ' ',
      log ? el('span', { class: 'pill ' + log.status, id: 'dl-status-pill' }, LOG_STATUS[log.status] || log.status) : el('span', { class: 'pill none', id: 'dl-status-pill' }, '아직 저장 안 함'),
      log && log.return_memo ? el('span', { id: 'dl-return-memo', style: 'margin-left:6px;color:var(--bad);font-weight:700' }, '본사 메모: ' + log.return_memo) : null),
    el('div', { class: 'sub', style: 'margin-top:4px' }, '사진을 찍고(1장 이상·여러 장 가능) [어제 인원 그대로] 한 번 — 빠진 사람만 체크를 풀고, 공수·당일 일당은 바꿀 사람만 눌러 고칩니다. 사진은 사진대지로 묶입니다.')));

  if (isHQ() || isExec()) wrap.append(el('div', { class: 'note warn' }, isExec()
    ? '대표 · 보기 전용입니다. 현장소장이 올린 현장일보를 열람만 합니다. 확정·수정 요청은 본사 [확인·마감] 탭에서 합니다.'
    : '본사는 보기만 합니다. 현장소장이 올린 현장일보를 확인·확정하는 화면은 [확인·마감] 탭입니다.'));
  if (site.status === '준공' || site.site_phase === '준공 완료') wrap.append(el('div', { class: 'note doneb', id: 'daily-done-note' }, el('b', null, '준공 완료' + ((site.done_date || site.end_date) ? ' (' + String(site.done_date || site.end_date).slice(0, 10) + ')' : '')), ' — 추가 정산·열람 모드입니다. 새 일보는 쓸 수 없고, 기존 일보 열람(확정 전이면 수정)만 됩니다.'));
  else if (log && log.status === 'confirmed') wrap.append(el('div', { class: 'note ok' }, '본사가 확정한 날입니다. 확정된 현장일보는 수정할 수 없습니다.'));
  else if (log && log.status === 'returned') wrap.append(el('div', { class: 'note warn' }, '본사 수정 요청: ' + (log.return_memo || '내용을 확인해 주세요.') + ' · 고친 뒤 다시 제출하세요.'));
  if (date > today()) wrap.append(el('div', { class: 'note warn' }, '아직 오지 않은 날은 쓸 수 없습니다.'));

  /* ---------- ① 오늘 현장 사진 (여러 장 · 최대 15장 · 사진별 한 줄 메모) ---------- */
  const photoBox = el('div', { style: 'margin-top:8px' });
  const activePhotos = () => draft.photos.filter(p => !p.removed);
  const photoCount = () => activePhotos().length + draft.newPhotos.length;
  const drawPhoto = () => {
    photoBox.replaceChildren();
    const total = photoCount();
    const removed = draft.photos.filter(p => p.removed);
    const grid = el('div', { class: 'pgrid', id: 'dl-photo-grid' });
    for (const p of activePhotos()) {
      const img = el('img', { alt: '현장 사진', loading: 'lazy' });
      getSignedUrl('site-photos', p.path).then(u => { if (u) img.src = u; }).catch(() => {});
      grid.append(el('div', { class: 'pcard', 'data-photo-id': p.id, 'data-photo-kind': 'existing' },
        el('div', { class: 'pthumb2' }, img, el('span', { class: 'pcap' }, '저장됨')),
        el('input', { class: 'pcapin', type: 'text', value: p.caption, placeholder: '사진 메모 (선택 · 한 줄)', 'aria-label': (p.name || '사진') + ' 한 줄 메모', disabled: locked || null, 'data-photo-cap': p.id,
          oninput: ev => { p.caption = ev.target.value; S.daily.dirty = true; } }),
        !locked ? el('button', { type: 'button', class: 'btn sm bad pdel', 'data-photo-del': p.id, 'aria-label': (p.name || '사진') + ' 빼기', onclick: () => { p.removed = true; S.daily.dirty = true; rnd(); } }, '빼기') : null));
    }
    for (const p of draft.newPhotos) {
      grid.append(el('div', { class: 'pcard', 'data-photo-key': p.key, 'data-photo-kind': 'new' },
        el('div', { class: 'pthumb2' }, el('img', { src: p.preview, alt: p.file.name }), el('span', { class: 'pcap' }, '새 사진')),
        el('input', { class: 'pcapin', type: 'text', value: p.caption, placeholder: '사진 메모 (선택 · 한 줄)', 'aria-label': p.file.name + ' 한 줄 메모', disabled: locked || null, 'data-photo-cap': p.key,
          oninput: ev => { p.caption = ev.target.value; S.daily.dirty = true; } }),
        !locked ? el('button', { type: 'button', class: 'btn sm bad pdel', 'data-photo-del': p.key, 'aria-label': p.file.name + ' 빼기', onclick: () => { try { URL.revokeObjectURL(p.preview); } catch (e) { /* */ } draft.newPhotos.splice(draft.newPhotos.indexOf(p), 1); S.daily.dirty = true; rnd(); } }, '빼기') : null));
    }
    if (total && grid.children.length) photoBox.append(grid);
    if (removed.length && !locked) {
      photoBox.append(el('div', { class: 'note warn', id: 'dl-photo-removed', style: 'margin-top:8px' },
        '기존 사진 ' + removed.length + '장 삭제 예정 — [현장일보 제출/저장]을 눌러야 지워집니다. ', removed.map(p => el('button', { type: 'button', class: 'btn sm', style: 'margin-left:4px', onclick: () => { p.removed = false; S.daily.dirty = true; rnd(); } }, '＋ ' + (p.name || '사진') + ' 되살리기'))));
    }
    if (!locked) {
      const inp = el('input', { type: 'file', accept: 'image/*', multiple: true, 'data-input': 'dailyPhoto', id: 'dl-photo', 'aria-label': '오늘 현장 사진 여러 장 선택 (여러 장 가능)', onchange: ev => onPhotoPick(ev) });
      photoBox.append(total
        ? el('label', { class: 'photo-drop hasp', id: 'dl-photo-add', for: 'dl-photo', style: 'margin-top:10px' },
          cameraSvg(), el('b', null, '+ 사진 추가 (여러 장 가능)'), el('span', null, '등록된 사진 ' + total + '장 — 추가로 찍거나 파일을 고르세요'), inp)
        : el('label', { class: 'photo-drop', id: 'dl-photo-drop', for: 'dl-photo' },
          cameraSvg(), el('b', null, '사진 찍기 / 파일 선택 (여러 장 가능)'), el('span', null, '여러 장을 한 번에 고르거나 필요할 때마다 추가하세요'), inp));
    } else if (!total) photoBox.append(el('div', { class: 'ksub', id: 'dl-photo-none' }, '저장된 현장 사진이 없습니다.'));
  };
  function onPhotoPick(ev) {
    const files = Array.from(ev.target.files || []).filter(f => !f.type || f.type.startsWith('image/'));
    ev.target.value = '';
    if (!files.length) return;
    for (const f of files) draft.newPhotos.push({ key: 'new:' + (++photoSeq) + ':' + Date.now(), file: f, preview: URL.createObjectURL(f), caption: '' });
    S.daily.dirty = true;
    rnd();
  }
  drawPhoto();
  wrap.append(el('section', { class: 'card', id: 'daily-photo-card' },
    secHead(1, '오늘 현장 사진 (1장 이상 · 여러 장 가능)', '여러 장 등록 → 공정 메모와 함께 사진대지 타일로 자동 편성',
      el('span', { class: 'chip ' + (photoCount() ? 'ok' : 'or'), id: 'dl-photo-count' }, '필수 · 1장 이상 · 등록 ' + photoCount() + '장')),
    photoBox));

  /* ---------- ② 출역 명부 (개인별) — 기본은 「어제 출역 + 오늘 추가분」만.
     · 어제(전일) 현장일보가 없으면(yCount 0) 목록을 비워 두고, 검색으로 추가한 인원만 보인다.
     · 전체 명부 보기 토글은 두지 않는다 — 다른 인원은 [🔍 노무자 검색·추가] 팝업에서 찾는다. ---------- */
  const yWids = new Set(yWorkers.map(y => y.worker_id).filter(Boolean));
  const isVisW = w => w.present || w.manual || (yCount > 0 && !!(w.worker_id && yWids.has(w.worker_id)));
  const visWorkers = draft.workers.filter(isVisW);
  const yesterdayBtn = el('button', { type: 'button', class: 'btn pri sm', id: 'btn-yesterday', disabled: locked || !yCount || null,
    onclick: () => {
      for (const w of draft.workers) {
        if (w.manual) { w.present = false; continue; }
        const hit = yWorkers.find(y => y.worker_id === w.worker_id);
        w.present = !!hit;
        w.qty = 1; w.job = w.base_job; w.wage = w.base_wage; w.reason = '';
      }
      S.daily.dirty = true; flash(yCount + '명을 어제 그대로 불러왔습니다 — 빠진 사람만 체크를 푸세요.'); rnd();
    } }, '어제 인원 그대로 (' + yCount + '명)');
  // [오늘 목록 전체 체크] — 회사 DB 전체가 아니라 지금 보이는 목록(어제 출역 + 오늘 추가분) 기준으로만 켠다
  const allBtn = el('button', { type: 'button', class: 'btn sm', id: 'btn-all-roster', disabled: locked || !visWorkers.length || null,
    onclick: () => { for (const w of visWorkers) if (!w.present) { w.present = true; w.qty = 1; w.job = w.base_job; w.wage = w.base_wage; w.reason = ''; } S.daily.dirty = true; rnd(); } }, '오늘 목록 전체 체크');

  const wlist = el('div', { id: 'wlist', class: 'wlist' });
  if (!visWorkers.length) wlist.append(el('div', { class: 'empty', id: 'wlist-empty', style: 'padding:10px 2px' },
    yCount ? '아직 오늘 출역 명부가 비어 있습니다 — [🔍 노무자 검색·추가]에서 인원을 찾아 추가하거나 [어제 인원 그대로]를 누르세요.'
      : '전일 기록이 없습니다 — [🔍 노무자 검색·추가]로 오늘 투입 인원을 찾아 추가하세요.'));
  for (const w of visWorkers) {
    const ov = isOverride(w);
    const amt = Math.round((Number(w.qty) || 0) * (Number(w.wage) || 0));
    const chk = el('button', { type: 'button', class: 'wchk', 'aria-pressed': String(w.present), 'aria-label': w.name + ' 출역 ' + (w.present ? '해제' : '추가'), disabled: locked || null,
      onclick: () => {
        w.present = !w.present;
        if (w.present) { w.qty = 1; w.job = w.base_job; w.wage = w.base_wage; w.reason = ''; }
        S.daily.dirty = true; rnd();
      } }, w.present ? '✓' : '');
    const main = w.present
      ? el('button', { type: 'button', class: 'wmain', 'aria-label': w.name + ' 공수·당일 일당 변경', disabled: locked || null, onclick: () => openWageModal(w) },
          el('span', { class: 'wnm' }, w.name, el('small', null, w.pay_type === '직영' ? '직영' : (w.org || w.pay_type))),
          el('span', { class: 'wmeta' },
            el('span', { class: 'wjob' }, w.job, ov && w.job !== w.base_job ? el('s', null, ' 명부 ' + w.base_job) : null, ov && Number(w.wage) !== Number(w.base_wage) ? el('small', { class: 'ksub' }, ' · 명부 기본 일당 ' + num(w.base_wage) + '원') : null),
            el('span', { class: 'wpay' }, fg(w.qty) + '공수 × ' + won(w.wage) + ' = ', el('b', null, won(amt)))),
          el('span', { class: 'chg' }, ov ? el('span', { class: 'chip warn' }, '단가 변경') : null, el('span', { class: 'qpill' + (ov ? ' ov' : '') }, fg(w.qty) + '공수')))
      : el('span', { class: 'wmain' },
          el('span', { class: 'wnm' }, w.name, el('small', null, w.pay_type === '직영' ? '직영' : (w.org || w.pay_type))),
          el('span', { class: 'wmeta' }, el('span', { class: 'wjob' }, w.base_job + ' · 기본 ' + won(w.base_wage)), el('span', { class: 'wpay' }, '오늘 미출역 — 체크하면 1.0공수로 추가')));
    wlist.append(el('div', { class: 'wrow' + (w.present ? '' : ' off'), 'data-wid': w.worker_id || ('m:' + w.name) }, chk, main));
  }
  const ro = S.daily;
  const addManual = () => {
    const name = el('input', { placeholder: '성명', style: 'min-width:90px' });
    const job = el('input', { placeholder: '직종', style: 'min-width:90px' });
    const pay = el('select', null, ['직영', '사무소', '업체'].map(p => el('option', { value: p }, p)));
    const wage = moneyInput({ placeholder: '일당 (원)', style: 'min-width:110px' });
    openModal('명부 외 인원 추가', el('div', { class: 'row' }, el('label', { class: 'f' }, '성명', name), el('label', { class: 'f' }, '직종', job), el('label', { class: 'f' }, '구분', pay), el('label', { class: 'f' }, '일당 (원)', wage)),
      [el('button', { type: 'button', class: 'btn pri', id: 'mAdd', onclick: () => {
        const v = unc(wage.value);
        if (!name.value.trim()) { flash('성명을 적어 주세요.', 'warn'); return; }
        if (!(v >= minW.daily8)) { flash('최저임금 미달 — ' + minW.year + '년 최저임금 ' + num(minW.hourly) + '원/시(8시간 ' + num(minW.daily8) + '원) 이상만 넣을 수 있습니다.', 'bad'); return; }
        draft.workers.push({ key: 'm:' + name.value.trim(), worker_id: null, name: name.value.trim(), org: pay.value === '직영' ? '직영' : (pay.value === '사무소' ? '인력사무소' : '업체'), pay_type: pay.value,
          job: job.value.trim() || '보통인부', base_job: job.value.trim() || '보통인부', wage: v, base_wage: v, fee_rate: pay.value === '사무소' ? 0.1 : 0, qty: 1, present: true, reason: '', manual: true, served: false });
        S.daily.dirty = true; closeModal(); rnd();
      } }, '추가')]);
  };

  wrap.append(el('section', { class: 'card', id: 'roster-card' },
    secHead(2, '출역 명부 (개인별)', '어제 인원 그대로 → 빠진 사람만 체크 해제 · 바꿀 사람만 눌러서 수정',
      el('span', null, el('b', { id: 'daily-people', class: 'bigcount' }, t.people + '명'), ' ', el('span', { class: 'ksub', id: 'daily-gongsu' }, '· ' + fg(t.gongsu) + '공수'))),
    el('div', { class: 'ksub', id: 'dbnote-w', style: 'margin-top:2px' }, '회사 DB 상시 유지 · 전일 미출역·타 현장 인원은 [🔍 노무자 검색·추가]에서 찾아 변동사항 확인 후 투입합니다.'),
    el('div', { class: 'row', style: 'margin:6px 0 4px;align-items:center;gap:8px' },
      yesterdayBtn, allBtn,
      el('button', { type: 'button', class: 'btn sm pri', id: 'btn-dbsearch-worker', onclick: openWorkerSearch }, '🔍 노무자 검색·추가'),
      !locked ? el('button', { type: 'button', class: 'btn sm', id: 'btn-add-manual', onclick: addManual }, '+ 명부 외 인원') : null),
    // 목록이 비었을 때는 wlist-empty 한 줄만 보여 준다 (같은 안내문이 두 번 찍히지 않게)
    visWorkers.length ? el('div', { class: 'ksub', id: 'roster-hint', style: 'margin-bottom:6px' }, yCount
      ? '어제(' + dshort(yest).slice(5) + ') 출역 ' + yCount + '명과 오늘 추가한 인원만 보입니다 — 지금 ' + visWorkers.length + '명. 다른 인원은 [🔍 노무자 검색·추가]에서 이름·직종·소속·전화번호(뒷자리)·생년월일로 찾아 추가하세요.'
      : '전일(' + dshort(yest).slice(5) + ') 기록이 없어 오늘 추가한 ' + visWorkers.length + '명만 보입니다.') : null,
    wlist,
    t.ovN ? el('div', { class: 'note warn', id: 'daily-ov-warn', style: 'margin-top:10px' }, '당일 단가 변경 ', el('b', null, t.ovN + '명'),
      ' — 명부 기본 일당은 그대로 두고 오늘 하루만 적용합니다. 제출하면 단가 변경 확인서·임금명세서(§48)에 자동 반영됩니다.') : null,
    t.people === 0 ? el('div', { class: 'note', id: 'daily-zero-note', style: 'margin-top:10px' }, '직영 출역 0명 — 외주 공정 진행일이면 그대로 제출해도 됩니다 (작업 내용만 적으면 저장됩니다).') : null));

  /* ---------- 회사 DB 검색 · 변동사항 확인 (②-b 카드 → 각 섹션 [검색·추가] 팝업 모달로 통합) ---------- */
  // 전일 미출역·타 현장 인원/장비를 회사 전체 DB(workers·equipment)에서 검색해 불러온다.
  // 불러올 때 기본 직종·일당·소속(장비는 업체·단가)을 보여 주고 「변동사항 확인 완료」 체크를 거쳐 오늘 출역·장비에 추가한다.
  const nrm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  const stt = S.dbSearch;
  const SEARCH_LIMIT = 12;

  // 인원 검색 — 성명, 직종, 소속, 전화번호(전체 또는 뒷자리), 생년월일(YYMMDD 또는 YYYY-MM-DD). 주민번호 뒷자리는 다루지 않는다.
  function wMatch(w, q) {
    const hay = nrm([w.name, w.job, w.org, w.pay_type, w.phone, w.birth, birth6(w.birth)].join(' '));
    if (hay.includes(q)) return true;
    const qd = dig(q);
    if (qd.length >= 2) {
      if (dig(w.phone).includes(qd)) return true;
      if (dig(w.birth).includes(qd)) return true;      // '1985-03-12'의 850312 등
    }
    return false;
  }
  function drawW(box) {
    const raw = String(stt.w || ''); const q = nrm(raw);
    const all = S.data.workers.filter(w => !q || wMatch(w, q));
    const list = all.slice(0, SEARCH_LIMIT);
    if (!q) { box.replaceChildren(el('div', { class: 'ksub' }, '이름·직종·소속·전화번호(뒷자리)·생년월일(850312 / 1985-03-12)로 검색하면 회사 DB 인원이 나옵니다 (최대 ' + SEARCH_LIMIT + '명 · 전일 미출역 · 타 현장 · 오늘 미투입 표시).')); return; }
    if (!list.length) {
      box.replaceChildren(el('div', { class: 'ksub', id: 'dbw-empty' }, '검색어와 맞는 인원이 회사 DB에 없습니다 — 신규로 등록하고 이 현장 근로계약서를 바로 쓰세요.'),
        !locked ? el('div', { style: 'margin-top:6px' }, el('button', { type: 'button', class: 'btn sm pri', id: 'dbw-new-empty', onclick: () => { closeModal(); openNewWorkerFromDaily(stt.w); } }, '+ 검색한 이름으로 신규 등록·계약')) : null);
      return;
    }
    box.replaceChildren(
      el('div', { class: 'ksub', id: 'dbw-count' }, '검색 결과 ' + all.length + '명' + (all.length > SEARCH_LIMIT ? ' 중 상위 ' + SEARCH_LIMIT + '명 표시 — 검색어를 좁혀 보세요.' : '')),
      ...list.map(w => {
        const L = draft.workers.find(x => x.worker_id === w.id);
        const present = !!(L && L.present);
        let st2 = ['', '오늘 미투입'];
        if (present) st2 = ['ok', '오늘 투입중'];
        else if (w.active === false) st2 = ['', '비활성'];
        else if (w.site_id && w.site_id !== S.daily.site) st2 = ['or', '타 현장(' + siteName(w.site_id) + ')'];
        else if (yLog && !yWorkers.some(y => y.worker_id === w.id)) st2 = ['warn', '전일 미출역'];
        const meta = [w.job || '', w.pay_type === '사무소' ? (w.org || '사무소') : w.pay_type, won(w.wage), w.phone ? '☎ ' + w.phone : '', w.birth ? '생년월일 ' + w.birth : ''].filter(Boolean).join(' · ');
        return el('div', { class: 'dbrow', 'data-db-w': w.id, 'data-phone': w.phone || '', 'data-birth': w.birth || '' },
          el('div', { class: 'dbmain' }, el('b', null, w.name), ' ', el('span', { class: 'ksub dbmeta' }, meta)),
          el('span', { class: 'chip ' + st2[0] }, st2[1]),
          el('button', { type: 'button', class: 'btn sm' + (present ? '' : ' pri'), id: 'dbw-add-' + w.id, disabled: locked || present || null, onclick: () => openDbWorker(w) }, present ? '추가됨' : '불러오기'));
      }));
  }
  function drawE(box) {
    const q = nrm(stt.e);
    const all = S.data.equipment.filter(x => !q || nrm([x.kind, x.spec, x.vendor, x.reg_no, x.op_name, x.op_phone].join(' ')).includes(q));
    const list = all.slice(0, SEARCH_LIMIT);
    if (!q) { box.replaceChildren(el('div', { class: 'ksub' }, '장비 종류·규격·업체명·차량번호·운전원(연락처)으로 검색하면 회사 DB 장비가 나옵니다 (최대 ' + SEARCH_LIMIT + '대).')); return; }
    if (!list.length) {
      box.replaceChildren(el('div', { class: 'ksub', id: 'dbe-empty' }, '검색어와 맞는 장비가 회사 DB에 없습니다 — 신규로 등록하고 이 현장 장비계약서를 바로 쓰세요.'),
        !locked ? el('div', { style: 'margin-top:6px' }, el('button', { type: 'button', class: 'btn sm pri', id: 'dbe-new-empty', onclick: () => { closeModal(); openNewEquipFromDaily(stt.e); } }, '+ 신규 장비 등록·계약')) : null);
      return;
    }
    box.replaceChildren(
      el('div', { class: 'ksub', id: 'dbe-count' }, '검색 결과 ' + all.length + '대' + (all.length > SEARCH_LIMIT ? ' 중 상위 ' + SEARCH_LIMIT + '대 표시 — 검색어를 좁혀 보세요.' : '')),
      ...list.map(x => {
        const L = draft.equipment.find(y => y.equipment_id === x.id);
        const on = !!(L && L.on);
        const def = x.monthly ? Math.round((Number(x.month_rate) || 0) / 30) : (Number(x.day_rate) || 0);
        let st2 = ['', x.monthly ? '월대' : '오늘 미투입'];
        if (on) st2 = ['ok', '오늘 투입중'];
        else if (x.site_id && x.site_id !== S.daily.site) st2 = ['or', '타 현장(' + siteName(x.site_id) + ')'];
        const meta = [x.vendor || '', x.reg_no || '', x.op_name ? '운전원 ' + x.op_name + (x.op_phone ? ' ' + x.op_phone : '') : '', (x.monthly ? '월대 ' + num(x.month_rate) + ' ÷ 30' : '일대') + ' ' + num(def)].filter(Boolean).join(' · ');
        return el('div', { class: 'dbrow', 'data-db-e': x.id },
          el('div', { class: 'dbmain' }, el('b', null, eqLabel(x.kind, x.spec)), ' ', el('span', { class: 'ksub dbmeta' }, meta)),
          el('span', { class: 'chip ' + st2[0] }, st2[1]),
          el('button', { type: 'button', class: 'btn sm' + (on ? '' : ' pri'), id: 'dbe-add-' + x.id, disabled: locked || on || null, onclick: () => openDbEquip(x) }, on ? '추가됨' : '불러오기'));
      }));
  }
  // ②-b 중간 검색 카드 대신, 각 섹션의 [검색·추가] 버튼 → 팝업(모달)으로 검색·변동사항 확인 후 추가한다.
  // 검색 결과 없음(또는 하단 보조 버튼) → 신규 등록·계약으로 바로 이동 (회사 DB 자동 등록 + 이 현장 계약서 작성)
  function openNewWorkerFromDaily(q) {
    const text = String(q || '').trim();
    openNewWorkerModal(S.daily.site, today().slice(0, 7), { prefill: text, onCreated: created => {
      const d = S.daily.draft;
      if (!d || d.locked) return;
      if (d.workers.some(w => w.worker_id === created.id || (!w.worker_id && w.name === created.name))) return;
      const L = blankLine(created); L.present = true;
      d.workers.push(L); S.daily.dirty = true; render();
    } });
  }
  function openNewEquipFromDaily(q) {
    const text = String(q || '').trim();
    openNewEquipModal(S.daily.site, { prefill: text, onCreated: created => {
      const d = S.daily.draft;
      if (!d || d.locked) return;
      if (d.equipment.some(e => e.equipment_id === created.id)) return;
      const def = created.monthly ? Math.round((Number(created.month_rate) || 0) / 30) : (Number(created.day_rate) || 0);
      d.equipment.push({ key: created.id, equipment_id: created.id, name: eqLabel(created.kind, created.spec), kind: created.kind || '', spec: created.spec || '', reg_no: created.reg_no || '', vendor: created.vendor || '', op_name: created.op_name || '', op_phone: created.op_phone || '',
        day_rate: Number(created.day_rate) || 0, month_rate: Number(created.month_rate) || 0, default_amt: def, on: true, amount: def, basis: created.monthly ? 'month30' : 'day' });
      S.daily.dirty = true; render();
    } });
  }
  function openWorkerSearch() {
    const res = el('div', { class: 'dbres', id: 'dbres-w' });
    const inp = el('input', { id: 'dl-db-w', type: 'search', value: stt.w || '', placeholder: '성명 · 직종 · 소속 · 전화번호(뒷자리) · 생년월일(850312 / 1985-03-12)', 'aria-label': '노무자 검색 (회사 DB)',
      oninput: e => { stt.w = e.target.value; drawW(res); } });
    openModal('🔍 노무자 검색 · 추가 (회사 DB)', el('div', { class: 'col', style: 'gap:8px' },
      el('div', { class: 'sub' }, '전일 미출역 · 타 현장 · 오늘 미투입 인원을 회사 전체 DB에서 찾아 불러옵니다. 기본 직종 · 일당 · 소속을 확인하고 「변동사항 확인 완료」 체크를 거쳐 오늘 출역 명단에 추가합니다.'),
      el('label', { class: 'f' }, '검색어', inp), res),
      [el('button', { type: 'button', class: 'btn', id: 'dbsearch-close', onclick: closeModal }, '닫기'),
        !locked ? el('button', { type: 'button', class: 'btn sm pri', id: 'dbw-new', onclick: () => { closeModal(); openNewWorkerFromDaily(stt.w); } }, '+ 검색한 이름으로 신규 등록·계약') : null]);
    drawW(res); setTimeout(() => inp.focus(), 30);
  }
  function openEquipSearch() {
    const res = el('div', { class: 'dbres', id: 'dbres-e' });
    const inp = el('input', { id: 'dl-db-e', type: 'search', value: stt.e || '', placeholder: '장비 종류·규격 · 업체명 · 차량번호 · 운전원 · 전화번호', 'aria-label': '장비 검색 (회사 DB)',
      oninput: e => { stt.e = e.target.value; drawE(res); } });
    openModal('🔍 장비 검색 · 추가 (회사 DB)', el('div', { class: 'col', style: 'gap:8px' },
      el('div', { class: 'sub' }, '회사 전체 DB에서 종류 · 규격 · 업체명 · 차량번호 · 운전원(연락처)으로 찾습니다. 기본 단가(일대 또는 월대 ÷ 30)를 확인하고 「변동사항 확인 완료」 체크를 거쳐 오늘 장비 목록에 추가합니다.'),
      el('label', { class: 'f' }, '검색어', inp), res),
      [el('button', { type: 'button', class: 'btn', id: 'dbsearch-close', onclick: closeModal }, '닫기'),
        !locked ? el('button', { type: 'button', class: 'btn sm pri', id: 'dbe-new', onclick: () => { closeModal(); openNewEquipFromDaily(stt.e); } }, '+ 신규 장비 등록·계약') : null]);
    drawE(res); setTimeout(() => inp.focus(), 30);
  }

  /* ---------- ③ 장비 등록 — 기본은 「어제 사용 장비 + 오늘 체크·추가한 장비」만 (회사 DB 108대는 위 검색창에서) ---------- */
  const yEqLines = yLog ? logEquipmentOf(yLog.id).filter(x => !x.monthly) : [];
  const yEqHit = e => yEqLines.some(x => (x.equipment_id ? (x.equipment_id === e.equipment_id || x.equipment_id === e.key) : (x.name === e.name || e.key === 'e:' + x.name)));
  // 어제(전일) 사용 장비가 없으면 목록을 비워 두고, 검색으로 추가한 장비(on)만 보인다. 전체 보기 토글은 두지 않는다.
  const visEqs = draft.equipment.filter(e => e.on || (yEqLines.length > 0 && yEqHit(e)));
  const chipsBox = el('div', { class: 'tgs', id: 'eqchips', style: 'margin-top:6px' });
  const eqRows = el('div', { class: 'eqrows', id: 'eqrows' });
  visEqs.forEach(e => {
    const lab = eqDisplay(e);
    chipsBox.append(el('button', { type: 'button', class: 'tg eqchip', 'aria-pressed': String(!!e.on), disabled: locked || null, 'data-eq': e.key,
      'aria-label': lab + ' ' + (e.vendor || '') + ' ' + (e.reg_no || '') + ' — 오늘 장비 ' + (e.on ? '빼기' : '넣기'),
      title: [lab, e.vendor, e.reg_no, e.op_name ? '운전원 ' + e.op_name : '', num(e.default_amt) + '원'].filter(Boolean).join(' · '),
      onclick: () => { e.on = !e.on; if (e.on) e.amount = e.default_amt; S.daily.dirty = true; rnd(); } },
      el('b', { class: 'tg-l' }, lab),
      el('span', { class: 'tg-m' }, ' · ' + (e.vendor || '업체 미입력') + ' · ' + (e.reg_no || '번호 없음')),
      ' ', el('small', null, num(e.default_amt))));
  });
  if (!S.data.equipment.length) chipsBox.append(el('span', { class: 'ksub' }, '회사 DB 장비가 없습니다 — [장비계약]에서 장비를 등록하세요.'));
  else if (!visEqs.length) chipsBox.append(el('div', { class: 'ksub', id: 'eqchips-empty' }, yEqLines.length
    ? '어제 사용한 장비가 없습니다 — [🔍 장비 검색·추가]에서 오늘 쓸 장비를 찾아 추가하세요.'
    : '전일 기록이 없습니다 — [🔍 장비 검색·추가]로 오늘 투입 장비를 찾아 추가하세요.'));
  const onEq = draft.equipment.filter(e => e.on);
  if (!onEq.length && visEqs.length) eqRows.append(el('div', { class: 'ksub', id: 'eq-empty', style: 'margin-top:8px' }, '켜진 장비가 없습니다 — [🔍 장비 검색·추가]에서 오늘 쓸 장비를 찾거나, 위 칩을 누르면 기본단가(일대 또는 월대 ÷ 30)가 자동으로 들어갑니다.'));
  draft.equipment.forEach((e, i) => {
    if (!e.on) return;
    const lab = eqDisplay(e);
    const diff = Number(e.amount) - Number(e.default_amt);
    const basis = e.basis === 'month30' ? '월대 ' + num(e.month_rate) + ' ÷ 30 = ' + num(e.default_amt) : '일대 ' + num(e.default_amt);
    const amtInp = moneyInput({ value: num(e.amount), disabled: locked || null, 'data-input': 'equipAmt', 'data-k': e.key, 'aria-label': lab + ' 오늘 금액 — 장비 금액 수정',
      onchange: ev => { e.amount = Math.max(0, unc(ev.target.value)); S.daily.dirty = true; rnd(); } });
    eqRows.append(el('div', { class: 'eqrow', 'data-eq': e.key },
      el('div', { class: 'eqmain' }, el('b', null, lab), el('span', null, [e.vendor || '업체 미입력', e.reg_no || '', e.op_name ? '운전원 ' + e.op_name : '', basis].filter(Boolean).join(' · '))),
      el('label', { class: 'eqamt' }, el('span', null, '오늘 금액'), amtInp),
      el('span', { class: 'chip ' + (diff === 0 ? 'ok' : 'warn'), id: 'eqbadge-' + e.key }, diff === 0 ? '기본 단가' : '예외 ' + (diff > 0 ? '+' : '−') + num(Math.abs(diff))),
      el('button', { type: 'button', class: 'btn sm', id: 'eqreset-' + e.key, disabled: locked || diff === 0 || null, onclick: () => { e.amount = e.default_amt; S.daily.dirty = true; rnd(); } }, '기본으로')));
  });
  wrap.append(el('section', { class: 'card', id: 'equip-card' },
    secHead(3, '장비 체크', '오늘 금액 1칸 수정 · 계약 단가(일대 단가 또는 월대 ÷ 30) · 현장 조건별 조정',
      el('div', { class: 'row', style: 'align-items:center;gap:8px' }, el('button', { type: 'button', class: 'btn sm pri', id: 'btn-dbsearch-equip', onclick: openEquipSearch }, '🔍 장비 검색·추가'), el('b', { id: 'daily-eq', class: 'bigcount' }, t.eqN + '대'))),
    el('div', { class: 'ksub', id: 'dbnote-e', style: 'margin-top:2px' }, '회사 DB 상시 유지 · 전일 미투입·타 현장 장비는 [🔍 장비 검색·추가]에서 찾아 변동사항 확인 후 투입합니다.'),
    chipsBox,
    visEqs.length ? el('div', { class: 'ksub', style: 'margin-top:8px' }, '기본단가 = 일대 단가 또는 월대 ÷ 30. 반일·야근 등으로 다르면 아래 ', el('b', null, '오늘 금액'), ' 한 칸만 고치세요.') : null,
    eqRows));

  /* ---------- ④ 오늘의 작업 내용 (여러 줄 자유 입력 — 엔터로 줄바꿈) ---------- */
  const autoGrow = ta => { try { ta.style.height = 'auto'; ta.style.height = Math.min(420, Math.max(132, ta.scrollHeight + 4)) + 'px'; } catch (e) { /* */ } };
  const workInp = el('textarea', { class: 'workline', id: 'dl-work', rows: '5', value: draft.work || '', disabled: locked || null,
    placeholder: '예: 2층 슬래브 거푸집 조립\n3층 벽체 철근 배근\n현장 내 자재 정리·양생', 'aria-label': '오늘의 작업 내용 (엔터로 줄을 바꿔 자유롭게 작성)',
    oninput: ev => { draft.work = ev.target.value; S.daily.dirty = true; autoGrow(ev.target); } });
  // 날씨 · 특이사항 — 시제품(현장일보)과 같은 구성 (날씨 칩 4개 · 특이사항 한 줄)
  const weatherBox = el('div', { class: 'tgs', id: 'dl-weather', style: 'margin:0 0 4px' },
    ['맑음', '흐림', '비', '눈'].map(w => el('button', { type: 'button', class: 'tg', 'aria-pressed': String((draft.weather || '맑음') === w), disabled: locked || null,
      onclick: () => { draft.weather = w; S.daily.dirty = true; rnd(); } }, w)));
  const noteInp = el('input', { class: 'workline', id: 'dl-note', type: 'text', value: draft.note || '', disabled: locked || null,
    placeholder: '특이사항 (선택) — 예: 타설 18시 완료', 'aria-label': '특이사항', style: 'min-height:44px;height:44px;font-size:14.5px;font-weight:600',
    oninput: ev => { draft.note = ev.target.value; S.daily.dirty = true; } });
  wrap.append(el('section', { class: 'card', id: 'daily-work-card' },
    secHead(4, '오늘 한 작업 내용', '날씨 · 공정별 작업 내용 (여러 줄) · 특이사항', el('span', { class: 'chip or' }, '제출 전 마지막')),
    el('div', { class: 'ksub', style: 'margin:0 0 2px' }, '날씨'), weatherBox,
    workInp,
    el('div', { class: 'ksub', style: 'margin:8px 0 2px' }, '특이사항 (선택)'), noteInp,
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '한 줄에 하나씩 적어도 되고 문단으로 적어도 됩니다. 줄바꿈은 저장·보기(확인·마감 포함)에서 그대로 유지됩니다.')));
  requestAnimationFrame(() => autoGrow(workInp));

  /* ---------- 제출 ---------- */
  const sumBox = el('div', { class: 'sumbox', id: 'daily-sum-box' },
    el('span', { id: 'daily-sum-top' }, '출역 ' + t.people + '명 · ' + fg(t.gongsu) + '공수 · 장비 ' + t.eqN + '대', (t.ovN + t.eqExN) ? el('span', { class: 'chip warn', id: 'daily-chg-badge' }, '변동사항 확인 ' + (t.ovN + t.eqExN) + '건') : null),
    el('b', { id: 'daily-sum' }, '노무비 ' + num(t.labor) + '원 · 업체(외주) ' + num(t.vendor) + '원 · 장비 ' + num(t.eq) + '원'),
    el('span', { id: 'daily-break', style: 'font-weight:600' }, '직영 ' + num(t.direct) + '원 · 인력사무소 ' + num(t.officeGross) + '원 (지급 ' + num(t.officePay) + ' + 수수료 10% ' + num(t.officeFee) + ') · 업체(외주) ' + num(t.vendor) + '원' + (t.ovN ? ' · ' : '') + (t.ovN ? el('b', { style: 'color:var(--warn)' }, '당일 단가 변경 ' + t.ovN + '명') : '')));
  const editing = !!S.daily.editing;
  const submitBtn = el('button', { type: 'button', class: 'btn pri big', id: editing ? 'btn-daily-resubmit' : 'btn-submit', disabled: locked || null, onclick: onSubmit }, editing ? '수정 내용 다시 제출' : '현장일보 제출');
  if (!locked) wrap.append(el('div', { class: 'submitbar' }, sumBox, el('div', { class: 'btns' }, submitBtn,
    editing ? el('button', { type: 'button', class: 'btn big', id: 'btn-cancel-reedit', onclick: () => { S.daily.editing = false; S.daily.draft = null; S.daily.draftFor = ''; S.daily.dirty = false; S.daily.date = today(); flash('일보 수정을 취소했습니다 — 제출한 내용은 그대로입니다.'); render(); } }, '취소') : null)));
  wrap.append(el('div', { class: 'ksub' }, '개인별 출역 원장(4대보험 8일 룰·일용근로소득 신고) 그대로 · 최저임금(' + minW.year + '년 ' + num(minW.hourly) + '원/시 · 8시간 ' + num(minW.daily8) + '원) 미달 일당은 저장되지 않습니다.'));

  wrap.append(sojangStatusNode(S.daily.site));

  /* ---------- 제출 처리 ---------- */
  async function onSubmit() {
    const draft0 = S.daily.draft;
    if (!draft0 || draft0.locked) return;
    const tr = dailyTotals(draft0);
    if (!tr.people && !tr.eqN && !(draft0.work || '').trim()) { flash('직영 출역 0명이어도 작업 내용이 있으면 그대로 저장됩니다 — 오늘의 작업 내용을 적어 주세요.', 'warn'); return; }
    const activeEx = draft0.photos.filter(p => !p.removed);
    const photoTotal = activeEx.length + draft0.newPhotos.length;
    if (!photoTotal) {
      flash('현장 사진이 1장 이상 필요합니다 — 사진을 찍거나 파일을 골라 주세요.', 'bad');
      const c = document.getElementById('daily-photo-card'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const payload = {
      is_off: false, weather: draft0.weather || '맑음', work: draft0.work || '', note: draft0.note || null,
      workers: draft0.workers.filter(w => w.present && (Number(w.qty) || 0) > 0).map(w => ({
        worker_id: w.worker_id || null, name: w.name, job: w.job || null, org: w.org || null, pay_type: w.pay_type || '직영',
        work_qty: Number(w.qty) || 0, is_overtime: Number(w.qty) === 1.5, is_night: Number(w.qty) === 2.0, is_manual: w.manual || ![1, 1.5, 2].includes(Number(w.qty)),
        wage: Number(w.wage) || 0, base_wage: Number(w.base_wage) || 0, fee_rate: w.pay_type === '사무소' ? (Number(w.fee_rate) || 0.1) : 0,
        base_job: w.base_job || w.job || null, wage_reason: (w.reason || '').trim() || null,
      })),
      equipment: draft0.equipment.filter(e => e.on).map(e => ({
        equipment_id: e.equipment_id || null, name: e.name, kind: e.kind || null, reg_no: e.reg_no || null, vendor: e.vendor || null,
        monthly: false, amount: Math.max(0, Math.round(Number(e.amount) || 0)), base_amount: Math.max(0, Math.round(Number(e.default_amt) || 0)),
        basis: e.basis || 'day', is_exception: Number(e.amount) !== Number(e.default_amt),
        work: null, time_text: '08:00~17:00', memo: e.basis === 'month30' ? '월대÷30' : null,
      })),
    };
    const prev = logBySiteDate(S.daily.site, S.daily.date);
    submitBtn.disabled = true; submitBtn.textContent = '제출 중…';
    const res = await saveDailyLog({ siteId: S.daily.site, date: S.daily.date, draft: payload, existingLog: prev, companyId: S.company.id, actorName: isHQ() ? '본사' : ((S.membership.name || '현장') + ' 소장') });
    if (!res.ok) {
      flash(res.message || '저장하지 못했습니다.', 'bad');
      submitBtn.disabled = false; submitBtn.textContent = '현장일보 제출';
      return;
    }
    // 사진 정리 → site_photos (사진대지 원천): ① 빼기로 표시한 기존 사진 삭제 ② 기존 사진 메모 수정 ③ 새 사진 각각 1행씩 업로드
    const photoErrors = [];
    let phDel = 0, phCap = 0, phUp = 0;
    for (const p of draft0.photos.filter(x => x.removed && x.id)) {
      const r = await deleteSitePhoto({ id: p.id, photo_path: p.path });
      if (r.ok) phDel++; else photoErrors.push(r.message);
    }
    for (const p of activeEx) {
      const nextCap = (p.caption || '').trim();
      if (p.id && nextCap !== String(p.origCaption || '').trim()) {
        const r = await updateSitePhotoCaption(p.id, nextCap || null);
        if (r.ok) phCap++; else photoErrors.push(r.message);
      }
    }
    for (let i = 0; i < draft0.newPhotos.length; i++) {
      const ph = draft0.newPhotos[i];
      const up = await uploadSitePhoto({ companyId: S.company.id, siteId: S.daily.site, date: S.daily.date, file: ph.file,
        caption: (ph.caption || '').trim() || null, logId: res.logId, idx: phUp + 1 });
      if (up.ok) phUp++; else photoErrors.push(up.message);
    }
    for (const ph of draft0.newPhotos) { try { URL.revokeObjectURL(ph.preview); } catch (e) { /* */ } }
    const keptCount = activeEx.length + phUp;
    if (photoErrors.length) {
      flash('현장일보는 저장했지만 사진 일부가 빠졌습니다(' + photoErrors.length + '건): ' + photoErrors[0] + ' — 현장일보를 다시 열어 확인해 주세요.', 'bad');
    } else {
      flash('현장일보를 제출했습니다 — 사진 ' + keptCount + '장' + (phDel ? ' · 기존 사진 ' + phDel + '장 삭제' : '') + (phCap ? ' · 메모 ' + phCap + '건 수정' : '') + ' · 본사 확인 후 확정됩니다.');
    }
    S.daily.draft = null; S.daily.draftFor = ''; S.daily.dirty = false; S.daily.editing = false;
    await reloadNow();
  }

  /* ---------- 당일 직종·일당 변경 모달 ---------- */
  /* ---------- 회사 DB에서 불러오기 — 변동사항 확인 모달 (v4.6) ---------- */
  function openDbWorker(w) {
    const basePay = w.pay_type === '사무소' ? '사무소' : (w.pay_type || '직영');
    const m = { qty: 1, job: w.job || '보통인부', wage: Number(w.wage) || 0, reason: '' };
    const badW = () => !(m.wage >= minW.daily8);
    const chg = () => (m.job !== (w.job || '보통인부') || Number(m.wage) !== (Number(w.wage) || 0) || Number(m.qty) !== 1);
    const chk = el('input', { type: 'checkbox', id: 'dbwConfirm', style: 'width:22px;min-height:22px' });
    const addBtn = el('button', { type: 'button', class: 'btn pri', id: 'dbw-add-final', disabled: true }, '오늘 출역에 추가');
    const note = el('div', { class: 'note', id: 'dbw-note' });
    const calc = el('div', { class: 'mcalc', id: 'dbw-calc' });
    const jobInp = el('input', { id: 'dbw-job', value: m.job, 'aria-label': '오늘 직종', oninput: e => { m.job = e.target.value; paint(); } });
    const wageInp = el('input', { id: 'dbw-wage', type: 'number', inputmode: 'numeric', step: '1000', min: '0', value: String(m.wage), 'aria-label': '오늘 일당', oninput: e => { m.wage = Number(e.target.value) || 0; paint(); } });
    const reasonInp = el('input', { id: 'dbw-reason', value: m.reason, placeholder: '예: 당일 작업 배정 변경', 'aria-label': '변동 사유', oninput: e => { m.reason = e.target.value; } });
    const qtyBtns = WAGE_QTY.map(q => el('button', { type: 'button', class: 'tg', 'data-q': String(q), 'aria-pressed': String(m.qty === q), onclick: () => { m.qty = q; paint(); } }, q.toFixed(1) + '공수'));
    function paint() {
      for (const b of qtyBtns) b.setAttribute('aria-pressed', String(m.qty === Number(b.dataset.q)));
      const bad = badW();
      note.className = 'note ' + (bad ? 'bad' : 'ok');
      note.textContent = bad ? ('최저임금 미달 — 추가할 수 없습니다. ' + minW.year + '년 최저임금 ' + num(minW.hourly) + '원/시(8시간 ' + num(minW.daily8) + '원) 미만입니다.') : ('최저임금 이상 — 시간급 ' + num(Math.round(m.wage / 8)) + '원 (' + minW.year + '년 최저임금 ' + num(minW.hourly) + '원의 ' + fg(Math.round(m.wage / 8) / minW.hourly * 100) + '%)');
      const amt = Math.round(m.qty * m.wage);
      calc.textContent = '오늘 지급액 = ' + fg(m.qty) + '공수 × ' + num(m.wage) + '원 = ' + num(amt) + '원' + (basePay === '사무소' ? ' · 인력사무소 수수료 10% 별도' : '') + (chg() ? ' · 변동사항 있음 — 변동 사유 필수' : ' · 기본값 그대로 (변동 없음)');
      addBtn.disabled = !(chk.checked && !bad);
    }
    chk.addEventListener('change', paint);
    addBtn.addEventListener('click', () => {
      if (!chk.checked) { flash('「변동사항 확인 완료」를 체크해 주세요.', 'warn'); return; }
      if (badW()) { flash('최저임금 미달 일당은 추가할 수 없습니다.', 'bad'); return; }
      if (chg() && !m.reason.trim()) { flash('변동사항이 있으면 변동 사유를 적어 주세요.', 'warn'); reasonInp.focus(); return; }
      let L = draft.workers.find(x => x.worker_id === w.id);
      if (!L) { L = blankLine(w); draft.workers.push(L); }
      L.present = true; L.qty = m.qty; L.job = (m.job || L.base_job).trim(); L.wage = Math.round(m.wage); L.reason = (m.reason || '').trim();
      S.daily.dirty = true; closeModal();
      flash(w.name + ' 님을 오늘 출역에 추가했습니다' + (chg() ? ' — 변동사항 확인 완료' : '') + '.');
      rnd();
    });
    paint();
    openModal(w.name + ' — 회사 DB에서 불러오기 (변동사항 확인)', el('div', { class: 'col', style: 'gap:10px' },
      el('div', { class: 'mbase' }, '회사 DB 기본값 — ' + [w.job || '직종 미입력', w.pay_type === '사무소' ? (w.org || '인력사무소') : (w.org || w.pay_type || '직영'), num(w.wage) + '원', w.phone ? '☎ ' + w.phone : '', w.birth ? '생년월일 ' + w.birth : ''].filter(Boolean).join(' · '), el('span', { class: 'ksub' }, '회사 DB 기본값은 바뀌지 않습니다. 오늘 실제 투입 조건이 다르면 고치고 사유를 적으세요.')),
      el('div', null, el('div', { class: 'mlbl' }, '오늘 공수 (0.5 / 1.0 / 1.5 / 2.0)'), el('div', { class: 'mchips' }, qtyBtns)),
      el('div', { class: 'row' }, el('label', { class: 'f' }, '오늘 직종', jobInp), el('label', { class: 'f' }, '오늘 일당 (원)', wageInp)),
      el('label', { class: 'f' }, '변동 사유 (기본과 다를 때)', reasonInp),
      note, calc,
      el('label', { class: 'ck', style: 'align-items:center' }, chk, '변동사항 확인 완료 — 위 기본 직종·일당·소속·공수를 확인했습니다')),
      [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), addBtn]);
    const mb = document.querySelector('#modal .mbox'); if (mb) mb.id = 'dbw-modal';
  }

  function openDbEquip(x) {
    const def = x.monthly ? Math.round((Number(x.month_rate) || 0) / 30) : (Number(x.day_rate) || 0);
    const m = { amt: def };
    const chk = el('input', { type: 'checkbox', id: 'dbeConfirm', style: 'width:22px;min-height:22px' });
    const addBtn = el('button', { type: 'button', class: 'btn pri', id: 'dbe-add-final', disabled: true }, '오늘 장비에 추가');
    const calc = el('div', { class: 'mcalc', id: 'dbe-calc' });
    const amtInp = moneyInput({ id: 'dbe-amt', value: num(def), 'aria-label': '오늘 금액', oninput: e => { m.amt = Math.max(0, unc(e.target.value)); paint(); } });
    function paint() {
      const diff = Math.round(m.amt) - def;
      calc.textContent = diff === 0 ? ('기본 단가 그대로 — ' + num(def) + '원/일 (변동 없음)') : ('단가 조정 ' + (diff > 0 ? '+' : '−') + num(Math.abs(diff)) + '원 — 기본 ' + num(def) + '원/일 → 오늘 ' + num(m.amt) + '원/일 (변동사항 있음)') + ' · VAT ' + num(Math.floor(m.amt * 0.1)) + ' · 합계 ' + num(m.amt + Math.floor(m.amt * 0.1));
      addBtn.disabled = !chk.checked;
    }
    chk.addEventListener('change', paint);
    addBtn.addEventListener('click', () => {
      if (!chk.checked) { flash('「변동사항 확인 완료」를 체크해 주세요.', 'warn'); return; }
      let L = draft.equipment.find(y => y.equipment_id === x.id);
      if (!L) {
        L = { key: x.id, equipment_id: x.id, name: eqLabel(x.kind, x.spec), kind: x.kind || '', spec: x.spec || '', reg_no: x.reg_no || '', vendor: x.vendor || '', op_name: x.op_name || '', op_phone: x.op_phone || '', day_rate: Number(x.day_rate) || 0, month_rate: Number(x.month_rate) || 0, default_amt: def, on: true, amount: Math.round(m.amt), basis: x.monthly ? 'month30' : 'day' };
        draft.equipment.push(L);
      } else { L.on = true; L.amount = Math.round(m.amt); }
      S.daily.dirty = true; closeModal(); flash(L.name + ' 장비를 오늘 장비에 추가했습니다' + (Math.round(m.amt) !== def ? ' — 변동사항 확인 완료' : '') + '.');
      rnd();
    });
    paint();
    openModal(eqLabel(x.kind, x.spec) + ' — 회사 DB에서 불러오기 (변동사항 확인)', el('div', { class: 'col', style: 'gap:10px' },
      el('div', { class: 'mbase' }, '회사 DB 기본값 — ' + [x.vendor || '업체 미입력', x.reg_no || '', x.op_name ? ('운전원 ' + x.op_name + (x.op_phone ? ' ' + x.op_phone : '')) : '', x.monthly ? ('월대 ' + num(x.month_rate) + '원 ÷ 30') : ('일대 ' + num(x.day_rate) + '원')].filter(Boolean).join(' · '), el('span', { class: 'ksub' }, '업체·차량번호·운전원·일대/월대·기본 단가를 확인했습니다. 오늘 금액이 다르면 고치세요.')),
      el('label', { class: 'f' }, '오늘 금액 (원, 공급가)', amtInp), calc,
      el('label', { class: 'ck', style: 'align-items:center' }, chk, '변동사항 확인 완료 — 업체·구분·기본 단가·오늘 금액을 확인했습니다')),
      [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), addBtn]);
    const mb = document.querySelector('#modal .mbox'); if (mb) mb.id = 'dbe-modal';
  }

  function openWageModal(w) {
    const m = { qty: Number(w.qty) || 1, job: w.job || w.base_job, wage: Number(w.wage) || 0, reason: w.reason || '' };
    const below = () => !(Number(m.wage) >= minW.daily8);
    const note = el('div', { class: 'note', id: 'mMinwage' });
    const calc = el('div', { class: 'mcalc', id: 'mCalc' });
    const save = el('button', { type: 'button', class: 'btn pri', id: 'mSave', 'data-act': 'mSave' }, '오늘 하루만 저장');
    const jobInp = el('input', { class: 'minp', id: 'mJob', type: 'text', value: m.job, 'aria-label': '오늘 직종', oninput: ev => { m.job = ev.target.value; paint(); } });
    const wageInp = el('input', { class: 'minp', id: 'mWage', type: 'number', inputmode: 'numeric', step: '1000', min: '0', value: String(m.wage), 'aria-label': '오늘 일당', oninput: ev => { m.wage = Number(ev.target.value) || 0; paint(); } });
    const reasonInp = el('input', { class: 'minp', id: 'mReason', type: 'text', value: m.reason, placeholder: '예: 당일 잡일 지원', 'aria-label': '단가 변경 사유', oninput: ev => { m.reason = ev.target.value; } });
    const qtyBtns = WAGE_QTY.map(q => el('button', { type: 'button', class: 'tg', 'data-act': 'mqty', 'data-q': String(q), 'aria-pressed': String(m.qty === q), onclick: () => { m.qty = q; paint(); } }, q.toFixed(1) + '공수'));
    const base0 = { job: w.base_job, wage: w.base_wage };
    const presets = [['명부 기본', w.base_job, w.base_wage]].concat((WAGE_PRESETS[w.pay_type] || []).filter(p => !(p[0] === w.base_job && p[1] === w.base_wage)));
    const presetBtns = presets.map(p => el('button', { type: 'button', class: 'tg', 'data-act': 'mpreset', 'data-job': p[1], 'data-wage': String(p[2]), 'aria-pressed': String(m.job === p[1] && m.wage === p[2]),
      onclick: () => { m.job = p[1]; m.wage = p[2]; jobInp.value = m.job; wageInp.value = String(m.wage); paint(); } }, (p[0] === '명부 기본' ? '명부 기본 ' : '') + p[1] + ' ' + num(p[2])));
    const reasonBtns = WAGE_REASONS.map(r => el('button', { type: 'button', class: 'tg sm2', 'data-act': 'mreason', 'data-r': r, 'aria-pressed': String(m.reason === r), onclick: () => { m.reason = r; reasonInp.value = r; paint(); } }, r));

    function paint() {
      for (const b of qtyBtns) b.setAttribute('aria-pressed', String(m.qty === Number(b.dataset.q)));
      for (const b of presetBtns) b.setAttribute('aria-pressed', String(m.job === b.dataset.job && Number(m.wage) === Number(b.dataset.wage)));
      for (const b of reasonBtns) b.setAttribute('aria-pressed', String(m.reason === b.dataset.r));
      const bad = below();
      note.className = 'note ' + (bad ? 'bad' : 'ok');
      note.textContent = bad
        ? '최저임금 미달 — 저장할 수 없습니다. ' + minW.year + '년 최저임금 ' + num(minW.hourly) + '원/시(8시간 일급 ' + num(minW.daily8) + '원) 미만입니다. 일당을 올려 주세요.'
        : '최저임금 이상 — 시간급 ' + num(Math.round(m.wage / 8)) + '원 (' + minW.year + '년 최저임금 ' + num(minW.hourly) + '원의 ' + fg(Math.round(m.wage / 8) / minW.hourly * 100) + '%)';
      const amt = Math.round(m.qty * m.wage);
      const fee = w.pay_type === '사무소' ? ' · 사무소 수수료 10% ' + num(Math.round(amt * 0.1)) + ' 별도 (지급 ' + num(amt - Math.round(amt * 0.1)) + ')' : '';
      const ov = (m.job !== w.base_job || Number(m.wage) !== Number(w.base_wage)) ? ' · 단가 변경 대상' : ' · 명부 기본과 같음';
      calc.textContent = '오늘 지급액 = ' + fg(m.qty) + '공수 × ' + num(m.wage) + '원 = ' + num(amt) + '원' + fee + ov;
      save.disabled = bad;
    }

    save.addEventListener('click', () => {
      if (below()) { flash('최저임금 미달 일당은 저장할 수 없습니다.', 'bad'); return; }
      w.qty = m.qty; w.job = (m.job || w.base_job).trim(); w.wage = Math.round(m.wage); w.reason = (m.reason || '').trim();
      S.daily.dirty = true;
      closeModal();
      rnd();
    });

    const body = el('div', { class: 'col', style: 'gap:10px' },
      el('div', { class: 'mbase' }, '명부 기본 — ' + w.base_job + ' · 일당 ' + num(w.base_wage) + '원', el('span', { class: 'ksub' }, '이 값은 바뀌지 않습니다. 오늘 적용분만 따로 저장합니다.')),
      el('div', null, el('div', { class: 'mlbl' }, '오늘 공수 (0.5 / 1.0 / 1.5 / 2.0)'), el('div', { class: 'mchips' }, qtyBtns)),
      el('div', null, el('div', { class: 'mlbl' }, '오늘 직종·일당 프리셋 (1터치)'), el('div', { class: 'mchips' }, presetBtns)),
      el('div', { class: 'row' }, el('label', { class: 'f' }, '오늘 직종', jobInp), el('label', { class: 'f' }, '오늘 일당 (원)', wageInp)),
      el('div', null, el('div', { class: 'mlbl' }, '단가 변경 사유 (확인서에 기재)'), el('div', { class: 'mchips' }, reasonBtns), reasonInp),
      note, calc);
    paint();
    openModal(w.name + ' — 당일 직종·일당 변경 (오늘 하루만)', body, [
      el('button', { type: 'button', class: 'btn', id: 'mReset', onclick: () => { m.qty = 1; m.job = base0.job; m.wage = base0.wage; m.reason = ''; jobInp.value = m.job; wageInp.value = String(m.wage); reasonInp.value = ''; paint(); } }, '명부 기본으로 되돌리기'),
      save]);
    const mb = document.querySelector('#modal .mbox'); if (mb) mb.id = 'wage-modal';
  }

  return wrap;
}
