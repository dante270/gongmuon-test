// v=20261231-4 — 시제품(app.html v4.18 · 0790969) 건설기계 임대차계약 원문 1:1 복원:
//   · 3섹션 표준계약서 등록/수정 폼(① 임차인(갑) ② 임대인(을)·건설기계 🔍 회사 장비 DB ③ 법정 필수 임대차 조건 + 대여료 자동 계산 + 법정 조항 4개 + 교부 확인 체크) — openEquipFormModal
//   · 계약서보기 팝업(건설기계 임대차 표준계약서 전문 — 제1조~제14조·표준약관 제10059호 원문 = leaseDocHTML) + 쌍방 터치 서명·날인 패드 + 배포(카톡·문자·공유·PNG)
//   · [+ 장비등록/계약] = 신규 장비 등록 + 이 현장 계약서 원스톱 · 행 [작성] = 같은 폼으로 수정 · [계약서보기] = 전문 팝업
//   · DB 연결: equipment / equipment_private / equipment_rentals(lease_terms·서명·배포) — 새 컬럼 없으면 이 기기 임시 보관
import { S } from '../state.js?v=20261231-8';
import { el, dshort, today, won, num, unc, moneyInput, flash, openModal, closeModal } from '../util.js?v=20261231-8';
import { isHQ, isExec, allSites, mySites, siteById, siteName, who } from '../derive.js?v=20261231-8';
import { live } from '../cost.js?v=20261231-8';
import { insertRow, createEquipment, updateRow, getSignedUrl, uploadSigPng, updateRentalLease } from '../data.js?v=20261231-8';
import { BUCKET } from '../config.js?v=20261231-8';
import { sb } from '../client.js?v=20261231-8';
import { makePad, sigViewBox, distSection, fmtNow } from './sign_dist.js?v=20261231-8';
import { render, reloadNow } from '../shell.js?v=20261231-8';

const eqSites = () => (isHQ() || isExec() ? allSites() : mySites());
const fH = n => String(Math.round((n || 0) * 10) / 10);
const hhmm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const siteAddrTxt = s => String((s && (s.addr || s.address)) || '').trim();

/* 시제품 DEFAULT_LEASE · LEASE_GUARANTEE_OPTS · LEASE_COST_OPTS 원문 그대로 */
export const LEASE_DEFAULT = {
  workStart: '08:00', workEnd: '17:00', breakStart: '12:00', breakEnd: '13:00',
  overtime: '연장·야간·휴일 작업은 표준약관 제3조③ 조정율로 별도 정산 · 임대인 귀책 미가동은 연장 제공 또는 대여료 공제 · 임차인 귀책 대기는 기준 가동으로 간주',
  payMethod: '계좌 입금 (세금계산서 발행 후)',
  payDue: '대여기간 종료일부터 60일 이내의 가능한 짧은 기한',
  guarantee: '미교부',
  costFuel: '임차인', costRepair: '협의', costTransport: '임차인', costMeal: '협의',
  issued: false,
};
export const LEASE_GUARANTEE_OPTS = ['교부 완료', '미교부', '대상 아님 (200만원 이하)'];
export const LEASE_COST_OPTS = ['임차인', '임대인', '협의'];

function contractHours(t) {
  const a = hhmm(t.workStart), b = hhmm(t.workEnd), ba = hhmm(t.breakStart), bb = hhmm(t.breakEnd);
  const total = a != null && b != null && b > a ? (b - a) / 60 : 8;
  const br = ba != null && bb != null && bb > ba && (a == null || ba >= a) && (b == null || bb <= b) ? (bb - ba) / 60 : 0;
  let work = total - br; if (!(work > 0)) work = 8;
  return { total, br, work };
}
export const leasePeriodNote = m => el('span', null, '임대차 기간: ', el('b', null, (m.startDate || today()) + ' ~ ' + (m.endDate ? m.endDate : '반납(철수)·공사 종료 시까지')), m.endDate ? null : ' · 종료일을 비우면 「기간의 정함 없음」으로 기재됩니다.');
export const leaseHoursNote = m => { const h = contractHours(m); return el('span', null, '가동시간 1일 ', el('b', null, fH(h.work) + '시간'), ' (' + m.workStart + '~' + m.workEnd + ', 휴게 ' + m.breakStart + '~' + m.breakEnd + ' ' + fH(h.br) + '시간 제외) — 표준약관 제3조① 1일 8시간 · 월 200시간 기준'); };
export function leasePayHTML(m) {
  const supply = Math.round(unc(m.rate));
  if (!(supply > 0)) return el('span', { class: 'ksub' }, '계약 단가(공급가)를 입력하면 공급가 · 부가세 10% · 합계(VAT 포함)가 자동 계산됩니다. 월대는 일환산 참고값(÷30)도 함께 표시됩니다.');
  const mon = m.monthly === '1', vat = Math.floor(supply * 0.1), tot = supply + vat;
  return el('div', null,
    el('div', { class: 'pc-h' }, el('b', null, '대여료 자동 계산 (' + (mon ? '월대' : '일대') + ')'), el('span', null, '공급가 기준 · 부가세 10% (원 미만 절사)')),
    el('div', { class: 'pc-grid' },
      el('div', null, el('span', null, '공급가 (세금계산서 공급가액)'), el('b', null, won(supply)), el('em', null, mon ? '월대 계약 단가' : '일대 계약 단가')),
      el('div', null, el('span', null, '부가세 (10%)'), el('b', null, won(vat)), el('em', null, '공급가 × 10% (원 미만 절사)')),
      el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, won(tot)), el('em', null, '공급가 + 부가세')),
      mon ? el('div', null, el('span', null, '일환산 참고'), el('b', null, won(Math.round(supply / 30)) + '/일'), el('em', null, '월대 ÷ 30 (일보·일할 정산 기준)'))
        : el('div', null, el('span', null, '일환산'), el('b', null, won(supply) + '/일'), el('em', null, '일대는 1일 사용 단가 그대로'))));
}

// 장비명 — kind 와 spec 이 같은 말을 되풀이하지 않게 합친다 ('굴착기' + '굴착기' → '굴착기', '굴착기' + '017W 굴착기' → '017W 굴착기')
function eqLabel(kind, spec) {
  const k = String(kind || '').trim(), s = String(spec || '').trim();
  if (!k && !s) return '장비';
  if (!k) return s;
  if (!s || s === k) return k;
  const kl = k.toLowerCase().replace(/\s+/g, ''), sl = s.toLowerCase().replace(/\s+/g, '');
  if (sl.includes(kl)) return s;
  if (kl.includes(sl)) return k;
  return k + ' ' + s;
}
const eqName = q => eqLabel(q.kind, q.spec);
const rateOf = (q, basis) => (basis === '월대' ? Number(q.month_rate) || 0 : Number(q.day_rate) || 0);

// 이 장비·이 현장의 가장 최근 살아 있는 임대차(월대 사용 중이면 그 행)
function rentalOf(qid, siteId) {
  return (S.data.rentals || []).filter(r => live(r) && r.equipment_id === qid && (!siteId || r.site_id === siteId))
    .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')))[0] || null;
}
function leaseTermsOf(q, rental, site) {
  const lt = (rental && rental.lease_terms) || {};
  const base = Object.assign({}, LEASE_DEFAULT, {
    startDate: today(), endDate: (site && (site.end_date || site.end)) || '',
    sitePlace: site ? (site.name + (siteAddrTxt(site) ? ' (' + siteAddrTxt(site) + ')' : '')) : '',
    workContent: '', contractDate: today(), issued: false, issuedDate: '',
  });
  if (rental) { base.startDate = rental.start_date || base.startDate; base.endDate = rental.end_date || ''; }
  Object.keys(lt).forEach(k => { if (lt[k] !== undefined && lt[k] !== null) base[k] = lt[k]; });
  return base;
}

/* ===================== 상단 진입 카드 — 현장 선택 → [🔍 장비 불러오기] [+ 신규 장비 등록·계약] ===================== */

export function equipContractsEntry() {
  const sites = eqSites();
  if (!sites.length) return null;
  const listSite = sites.some(s => s.id === S.masters.equipListSite) ? S.masters.equipListSite : sites[0].id;
  S.masters.equipListSite = listSite;
  const ro = isExec();
  // 시제품 v4.17 — 상단 제목 블록 없이 현장 선택·[🔍 장비 불러오기] 한 줄 필터만.
  return el('div', { class: 'expfbar', id: 'eq-entry-card' },
    el('label', null, '현장 ', el('select', { id: 'eq-list-site', 'aria-label': '장비계약 현장', onchange: e => { S.masters.equipListSite = e.target.value; render(); } },
      sites.map(s => el('option', { value: s.id, selected: s.id === listSite }, s.name)))),
    ro ? null : el('button', { type: 'button', class: 'btn sm pri', id: 'eqc-search', onclick: () => openEquipPicker(listSite) }, '🔍 장비 불러오기'),
    el('span', { class: 'ksub', id: 'eq-entry-hint' }, ro ? '대표 · 보기 전용 — 계약서 보기·인쇄/PDF만 할 수 있습니다.' : '불러오기 = 회사 전체 DB 검색 → 기본정보 자동 채움 → 계약서 작성'));
}

/* ===================== [🔍 장비 불러오기] — 회사 전체 DB 장비 검색 팝업 ===================== */

export function openEquipPicker(siteId) {
  if (isExec()) return;
  const sites = eqSites();
  const listSite = sites.some(s => s.id === siteId) ? siteId : (sites[0] ? sites[0].id : '');
  const eqs = (S.data.equipment || []).filter(q => q.active !== false);
  const res = el('div', { class: 'dbres', id: 'eqc-res' });
  const nrm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  const dig = s => String(s || '').replace(/\D/g, '');
  const inp = el('input', { id: 'eqc-q', type: 'search', placeholder: '장비 종류·규격 · 업체명 · 차량번호 · 운전원 · 전화번호', 'aria-label': '회사 DB 장비 검색', oninput: e => draw(e.target.value) });
  const LIMIT = 20;
  const match = (q, x) => { const hay = nrm([x.kind, x.spec, x.reg_no, x.vendor, x.op_name, x.op_phone, x.vphone].join(' ')); if (hay.includes(q)) return true; const qd = dig(q); return qd.length >= 2 && (dig(x.op_phone).includes(qd) || dig(x.reg_no).includes(qd)); };
  function draw(raw) {
    const q = nrm(raw);
    if (!q) { res.replaceChildren(el('div', { class: 'ksub' }, '회사 전체 DB ' + eqs.length + '대 중 검색 — 장비 종류·규격·업체명·차량번호·운전원(연락처)으로 검색하면 회사 DB 장비가 나옵니다 — [불러오기]를 누르면 기본정보가 채워진 이 현장 장비계약서 작성 폼이 열립니다.')); return; }
    const all = eqs.filter(x => match(q, x));
    if (!all.length) { res.replaceChildren(el('div', { class: 'ksub', id: 'eqc-res-empty' }, '검색어와 맞는 장비가 회사 DB에 없습니다.')); return; }
    res.replaceChildren(el('div', { class: 'ksub', id: 'eqc-res-count' }, '검색 결과 ' + all.length + '대' + (all.length > LIMIT ? ' 중 상위 ' + LIMIT + '대 표시 — 검색어를 좁혀 보세요.' : '')),
      ...all.slice(0, LIMIT).map(x => {
        const basis = x.monthly ? '월대' : '일대';
        const meta = [x.vendor || '업체 미입력', x.reg_no || '번호 없음', x.op_name ? '운전원 ' + x.op_name + (x.op_phone ? ' ' + x.op_phone : '') : '', basis + ' ' + num(rateOf(x, basis))].filter(Boolean).join(' · ');
        return el('div', { class: 'dbrow', 'data-eqc-eq': x.id },
          el('div', { class: 'dbmain' }, el('b', null, eqName(x)), ' ', el('span', { class: 'ksub dbmeta' }, meta)),
          el('button', { type: 'button', class: 'btn sm pri', id: 'eqc-load-' + x.id, 'data-eqc-load': x.id, onclick: () => load(x) }, '불러오기'));
      }));
  }
  function load(q) {
    if (!S.equipExtra || typeof S.equipExtra !== 'object') S.equipExtra = {};
    const arr = S.equipExtra[listSite] || (S.equipExtra[listSite] = []);
    if (!arr.includes(q.id)) arr.push(q.id);
    closeModal();
    render();
    flash(eqName(q) + ' 장비를 불러왔습니다 — 기본정보가 채워진 이 현장 장비계약서 작성 폼을 엽니다. 바뀐 항목만 고치고 [저장하고 임대차계약서 보기]를 누르세요.');
    openEquipContractEditor(q.id, listSite);
  }
  openModal('🔍 장비 불러오기 (회사 DB) — ' + (siteById(listSite) ? siteName(listSite) : '현장'),
    el('div', { class: 'col', style: 'gap:8px' },
      el('div', { class: 'sub' }, '회사 DB에 저장된 장비 기본정보(종류·규격·차량번호·업체·운전원·연락처·단가)를 검색해 이 현장 건설기계 임대차계약서 작성 폼에 자동으로 채웁니다. 현장·임대 기간·바뀐 단가만 고치세요.'),
      el('div', { class: 'ksub', id: 'eqc-total' }, '회사 전체 DB ' + eqs.length + '대 중 검색합니다.'),
      el('label', { class: 'f' }, '검색어', inp), res),
    [el('button', { type: 'button', class: 'btn', id: 'eqc-q-close', onclick: closeModal }, '닫기')]);
  draw('');
  setTimeout(() => inp.focus(), 30);
}

/* ===================== [+ 신규 장비 등록·계약] — 시제품 regEquip 3섹션 표준계약서 폼 ===================== */

export function openNewEquipModal(siteId, opts = {}) {
  if (isExec()) return;
  return openEquipFormModal(null, siteId, opts);
}

/* 행 [작성] — 기존 장비를 같은 3섹션 표준계약서 폼으로 불러와 수정 */
export function openEquipContractEditor(eqId, siteId) {
  if (isExec()) return;
  const eq = (S.data.equipment || []).find(q => q.id === eqId) || null;
  return openEquipFormModal(eq, siteId, {});
}

function openEquipFormModal(eq, siteId, opts = {}) {
  const sites = eqSites();
  const listSite = sites.some(s => s.id === siteId) ? siteId : (eq && sites.some(s => s.id === eq.site_id) ? eq.site_id : (sites[0] ? sites[0].id : ''));
  const site = siteById(listSite) || {};
  const k = S.company || {};
  const rental = eq ? rentalOf(eq.id, listSite) : null;
  const lt = leaseTermsOf(eq, rental, site);
  const isNew = !eq;
  const q = eq || {};
  const basis0 = q.monthly ? '1' : (lt.basis === '1' ? '1' : '0');
  const rate0 = String(basis0 === '1' ? (Number(q.month_rate) || Number(rental && rental.monthly_rate) || '') : (Number(q.day_rate) || ''));

  /* ① 임차인 (갑 · 당사) — 회사 정보 자동 입력, 수정하면 저장 시 회사 정보(사업자)에 반영 */
  const f = {
    cName: el('input', { class: 'minp', type: 'text', id: 'cName', value: k.name || '', placeholder: '예: ○○건설(주)' }),
    cBizNo: el('input', { class: 'minp', type: 'text', id: 'cBizNo', value: k.biz_no || '', placeholder: '000-00-00000' }),
    cCeo: el('input', { class: 'minp', type: 'text', id: 'cCeo', value: k.ceo_name || '', placeholder: '대표자 성명' }),
    cPhone: el('input', { class: 'minp', type: 'text', id: 'cPhone', value: k.phone || '', placeholder: '051-000-0000' }),
    cAddr: el('input', { class: 'minp', type: 'text', id: 'cAddr', value: k.address || '', placeholder: '사업장 주소' }),
  };
  /* ② 임대인 (을 · 장비업체) · 건설기계 정보 */
  f.kind = el('input', { class: 'minp', type: 'text', id: 'eKind', value: q.kind || (opts.prefill && !/[가-힣]\d{2,4}[가-힣]\d{4}/.test(opts.prefill) ? opts.prefill : ''), placeholder: '예: 굴착기' });
  f.spec = el('input', { class: 'minp', type: 'text', id: 'eSpec', value: q.spec || '', placeholder: '예: 0.6㎥' });
  f.regNo = el('input', { class: 'minp', type: 'text', id: 'eRegNo', value: q.reg_no || (opts.prefill && /[가-힣]\d{2,4}[가-힣]\d{4}/.test(opts.prefill) ? opts.prefill : ''), placeholder: '예: 경남00-0001' });
  f.operator = el('input', { class: 'minp', type: 'text', id: 'eOperator', value: q.op_name || '', placeholder: '예: 박기수' });
  f.operatorPhone = el('input', { class: 'minp', type: 'text', id: 'eOperatorPhone', value: q.op_phone || '', placeholder: '010-0000-0000' });
  f.cond = el('input', { class: 'minp', type: 'text', id: 'eCond', value: lt.cond || '', placeholder: '예: 기사·유류 포함 / 평탄작업 전용' });
  f.vendor = el('input', { class: 'minp', type: 'text', id: 'eVendor', value: q.vendor || '', placeholder: '예: C중기' });
  f.vendorBizNo = el('input', { class: 'minp', type: 'text', id: 'eVendorBizNo', value: q.biz_no || '', placeholder: '000-00-00000' });
  f.vendorCeo = el('input', { class: 'minp', type: 'text', id: 'eVendorCeo', value: q.ceo || '', placeholder: '대표자 성명' });
  f.vendorPhone = el('input', { class: 'minp', type: 'text', id: 'eVendorPhone', value: q.vphone || '', placeholder: '055-000-0000' });
  f.vendorAddr = el('input', { class: 'minp', type: 'text', id: 'eVendorAddr', value: lt.vendorAddr || '', placeholder: '예: 경남 김해시 ○○로 00' });
  /* ③ 법정 필수 임대차 조건 */
  f.startDate = el('input', { class: 'minp', type: 'date', id: 'eStartDate', value: lt.startDate || today() });
  f.endDate = el('input', { class: 'minp', type: 'date', id: 'eEndDate', value: lt.endDate || '' });
  f.sitePlace = el('input', { class: 'minp', type: 'text', id: 'eSitePlace', value: lt.sitePlace || ((site.name || '') + (siteAddrTxt(site) ? ' (' + siteAddrTxt(site) + ')' : '')) });
  f.workContent = el('input', { class: 'minp', type: 'text', id: 'eWorkContent', value: lt.workContent || '', placeholder: '예: 터파기·기초 굴착 및 상차' });
  f.workStart = el('input', { class: 'minp', type: 'time', id: 'eWorkStart', value: lt.workStart });
  f.workEnd = el('input', { class: 'minp', type: 'time', id: 'eWorkEnd', value: lt.workEnd });
  f.breakStart = el('input', { class: 'minp', type: 'time', id: 'eBreakStart', value: lt.breakStart });
  f.breakEnd = el('input', { class: 'minp', type: 'time', id: 'eBreakEnd', value: lt.breakEnd });
  f.overtime = el('input', { class: 'minp', type: 'text', id: 'eOvertime', value: lt.overtime });
  f.monthly = el('select', { class: 'minp', id: 'eMonthly' },
    el('option', { value: '0', selected: basis0 === '0' }, '일대 (1일 사용)'), el('option', { value: '1', selected: basis0 === '1' }, '월대 (월 계약)'));
  f.rate = el('input', { class: 'minp', type: 'number', id: 'eRate', inputmode: 'numeric', step: '10000', min: '0', value: rate0, placeholder: basis0 === '1' ? '예: 2800000' : '예: 750000' });
  f.payMethod = el('input', { class: 'minp', type: 'text', id: 'ePayMethod', value: lt.payMethod });
  f.payDue = el('input', { class: 'minp', type: 'text', id: 'ePayDue', value: lt.payDue });
  f.guarantee = el('select', { class: 'minp', id: 'eGuarantee' }, LEASE_GUARANTEE_OPTS.map(o => el('option', { selected: o === (lt.guarantee || '미교부') }, o)));
  f.costFuel = el('select', { class: 'minp', id: 'eCostFuel' }, LEASE_COST_OPTS.map(o => el('option', { selected: o === (lt.costFuel || '임차인') }, o)));
  f.costRepair = el('select', { class: 'minp', id: 'eCostRepair' }, LEASE_COST_OPTS.map(o => el('option', { selected: o === (lt.costRepair || '협의') }, o)));
  f.costTransport = el('select', { class: 'minp', id: 'eCostTransport' }, LEASE_COST_OPTS.map(o => el('option', { selected: o === (lt.costTransport || '임차인') }, o)));
  f.costMeal = el('select', { class: 'minp', id: 'eCostMeal' }, LEASE_COST_OPTS.map(o => el('option', { selected: o === (lt.costMeal || '협의') }, o)));
  f.issued = el('input', { type: 'checkbox', id: 'eIssued', checked: !!lt.issued });

  const periodNote = el('div', { class: 'ksub', id: 'regePeriod' });
  const hoursNote = el('div', { class: 'ksub', id: 'regeHours' });
  const payBox = el('div', { class: 'paycalc', id: 'regePay' });
  const rateLabel = el('label', null, '계약 단가 (원, 공급가 · ' + (basis0 === '1' ? '월대' : '일대') + ')', f.rate);
  const refreshLease = () => {
    const mon = f.monthly.value === '1';
    periodNote.replaceChildren(leasePeriodNote({ startDate: f.startDate.value, endDate: f.endDate.value }));
    hoursNote.replaceChildren(leaseHoursNote({ workStart: f.workStart.value, workEnd: f.workEnd.value, breakStart: f.breakStart.value, breakEnd: f.breakEnd.value }));
    payBox.replaceChildren(leasePayHTML({ rate: f.rate.value, monthly: f.monthly.value }));
    const lab = '계약 단가 (원, 공급가 · ' + (mon ? '월대' : '일대') + ')';
    if (rateLabel.firstChild && rateLabel.firstChild.nodeType === 3) rateLabel.firstChild.textContent = lab; else rateLabel.prepend(document.createTextNode(lab));
    f.rate.placeholder = mon ? '예: 2800000' : '예: 750000';
  };
  [f.startDate, f.endDate, f.workStart, f.workEnd, f.breakStart, f.breakEnd, f.monthly, f.rate].forEach(i => { i.addEventListener('input', refreshLease); i.addEventListener('change', refreshLease); });

  /* 🔍 회사 장비 DB 검색 패널 */
  const dbRes = el('div', { class: 'regdb-list', id: 'regeDbRes' });
  const dbQ = el('input', { type: 'search', id: 'regedDbQ', placeholder: '장비명·규격·등록번호·업체명·조종사·연락처 검색 (예: 굴착기 · C중기 · 박기수)', 'aria-label': '회사 장비 DB 검색', autocomplete: 'off', oninput: e => drawDb(e.target.value) });
  const dbClear = el('button', { type: 'button', class: 'btn sm', id: 'btn-reged-db-clear', hidden: true, onclick: () => { dbQ.value = ''; dbClear.hidden = true; drawDb(''); } }, '지우기');
  const dbPanel = el('div', { class: 'regdb', id: 'rege-dbpanel', hidden: true },
    el('div', { class: 'regdb-h' }, el('span', null, el('b', null, '회사 장비 DB 검색'), ' · 장비명·규격·등록번호·업체명·조종사·연락처로 검색 — 선택하면 업체명·사업자등록번호·대표자·주소·연락처·장비명·규격·등록번호·조종사명·조종사 연락처·구분(일대/월대)·단가가 자동으로 채워집니다')),
    el('div', { class: 'dbsearch' }, dbQ, dbClear, el('button', { type: 'button', class: 'btn sm', id: 'btn-reged-db-close', onclick: () => { dbPanel.hidden = true; dbBtn.setAttribute('aria-expanded', 'false'); } }, '접기')),
    dbRes);
  let pickedEqId = eq ? eq.id : null;
  const nrm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  const dig = s => String(s || '').replace(/\D/g, '');
  function pickEq(x) {
    pickedEqId = x.id;
    f.kind.value = x.kind || ''; f.spec.value = x.spec || ''; f.regNo.value = x.reg_no || '';
    f.vendor.value = x.vendor || ''; f.vendorBizNo.value = x.biz_no || ''; f.vendorCeo.value = x.ceo || '';
    f.vendorPhone.value = x.vphone || x.op_phone || ''; f.vendorAddr.value = x.vendor_addr || '';
    f.operator.value = x.op_name || ''; f.operatorPhone.value = x.op_phone || '';
    f.monthly.value = x.monthly ? '1' : '0'; f.rate.value = String(x.monthly ? (x.month_rate || '') : (x.day_rate || ''));
    const rt = rentalOf(x.id, listSite);
    const lt2 = leaseTermsOf(x, rt, site);
    f.startDate.value = lt2.startDate || today(); f.endDate.value = lt2.endDate || '';
    if (lt2.sitePlace) f.sitePlace.value = lt2.sitePlace;
    ['workStart', 'workEnd', 'breakStart', 'breakEnd', 'overtime', 'payMethod', 'payDue', 'guarantee', 'costFuel', 'costRepair', 'costTransport', 'costMeal'].forEach(k2 => { if (f[k2] && lt2[k2] != null) f[k2].value = lt2[k2]; });
    f.issued.checked = !!lt2.issued;
    dbPanel.hidden = true; dbBtn.setAttribute('aria-expanded', 'false');
    const pickedNote = document.getElementById('regePicked');
    if (pickedNote) { pickedNote.hidden = false; pickedNote.replaceChildren('회사 장비 DB에서 ', el('b', null, eqName(x)), ' 정보를 불러왔습니다. 바뀐 항목만 수정하고 저장하세요.'); }
    refreshLease();
    flash(eqName(x) + ' — 회사 장비 DB에서 업체·사업자·대표자·주소·연락처·장비명·규격·등록번호·조종사·구분·단가를 불러왔습니다.', 'ok');
  }
  function drawDb(raw) {
    const qs = nrm(raw);
    if (dbClear) dbClear.hidden = !(dbQ.value || '').trim();
    const all = (S.data.equipment || []).filter(x => x.active !== false);
    const list = all.filter(x => !qs || nrm([x.kind, x.spec, x.vendor, x.reg_no, x.op_name, x.op_phone, x.vphone].join(' ')).includes(qs) || (dig(qs).length >= 2 && (dig(x.op_phone).includes(dig(qs)) || dig(x.reg_no).includes(dig(qs)))));
    if (!list.length) { dbRes.replaceChildren(el('div', { class: 'empty', id: 'regedDbEmpty' }, qs ? '회사 장비 DB에서 “' + raw + '”와 맞는 장비가 없습니다. 검색어를 바꾸거나, 입력한 내용 그대로 신규 장비로 등록하세요.' : '회사 장비 DB에 등록된 장비가 없습니다. 입력한 내용 그대로 신규로 등록하세요.')); return; }
    dbRes.replaceChildren(
      el('div', { class: 'regdb-h' }, el('span', null, el('b', null, '회사 장비 DB 검색 결과 ' + list.length + '대'), ' · ' + (qs ? '“' + raw + '”' : '전체') + ' — [선택] 시 업체·사업자·대표자·주소·연락처·장비명·규격·등록번호·조종사·구분·단가 자동 채움')),
      ...list.slice(0, 20).map(x => el('div', { class: 'dbitem', 'data-eid': x.id },
        el('div', { class: 'dbmain' }, el('b', null, eqName(x) + ' ', el('span', { class: 'chip ' + (x.monthly ? 'or' : '') }, x.monthly ? '월대' : '일대')),
          el('span', null, [x.vendor || '업체 미입력', x.monthly ? ('월대 ' + won(x.month_rate)) : ('일대 ' + won(x.day_rate)), x.reg_no ? ('등록번호 ' + x.reg_no) : '', x.op_name ? ('조종사 ' + x.op_name) : '', x.op_phone || ''].filter(Boolean).join(' · '))),
        el('div', { class: 'dbact' }, el('button', { type: 'button', class: 'btn pri sm', id: 'rege-pick-' + x.id, onclick: () => pickEq(x) }, '선택')))));
  }
  const dbBtn = el('button', { type: 'button', class: 'btn sm dbicon', id: 'btn-rege-db', 'aria-label': '회사 장비 DB 검색', title: 'DB 검색', 'aria-expanded': 'false', 'aria-controls': 'rege-dbpanel', onclick: () => { const open = dbPanel.hidden; dbPanel.hidden = !open; dbBtn.setAttribute('aria-expanded', String(open)); if (open) { drawDb(dbQ.value); setTimeout(() => dbQ.focus(), 30); } } }, '🔍');

  const body = el('div', { class: 'cform', id: 'lrf-body' },
    el('div', { class: 'ksub', style: 'margin-bottom:6px' }, '건설기계관리법 제22조 · 공정거래위원회 표준약관 제10059호 · 등록 → 장비 목록 → 임대차계약서'),
    el('div', { class: 'csec', id: 'csec-lessee' },
      el('div', { class: 'csec-h' }, el('i', null, '1'), el('b', null, '임차인 (갑 · 당사)'), el('span', null, '회사 정보가 자동 입력됩니다 · 수정하고 저장하면 회사 정보(사업자)에 반영되어 다음 계약부터 자동 입력됩니다')),
      el('div', { class: 'mgrid' }, el('label', null, '상호', f.cName), el('label', null, '사업자등록번호', f.cBizNo)),
      el('div', { class: 'mgrid' }, el('label', null, '대표자', f.cCeo), el('label', null, '전화번호', f.cPhone)),
      el('label', { class: 'mcol' }, '사업장 주소', f.cAddr)),
    el('div', { class: 'csec', id: 'csec-lessor' },
      el('div', { class: 'csec-h' }, el('i', null, '2'), el('b', null, '임대인 (을 · 장비업체) · 건설기계 정보'), el('span', null, '장비명 옆 🔍 로 회사 장비 DB를 불러오면 업체명·사업자등록번호·대표자·주소·연락처·장비명·규격·등록번호·조종사명·조종사 연락처·구분(일대/월대)·단가가 자동 입력됩니다')),
      el('div', { class: 'mgrid' },
        el('div', { class: 'mlab' }, el('label', { for: 'eKind' }, '장비명 (건설기계명)'), el('div', { class: 'namefind' }, f.kind, dbBtn)),
        el('label', null, '규격', f.spec)),
      el('div', { class: 'mgrid' }, el('label', null, '등록번호', f.regNo), el('label', null, '조종사명', f.operator)),
      el('div', { class: 'mgrid' }, el('label', null, '조종사 연락처', f.operatorPhone), el('label', null, '현장별 조건 (선택)', f.cond)),
      el('div', { class: 'mlab' }, el('label', { for: 'eVendor' }, '업체명 (임대인)'), el('div', { class: 'namefind' }, f.vendor, el('button', { type: 'button', class: 'btn sm dbicon', id: 'btn-rege-db2', 'aria-label': '회사 장비 DB 검색 (업체명)', title: 'DB 검색', onclick: () => dbBtn.click() }, '🔍'))),
      el('div', { class: 'mgrid' }, el('label', null, '사업자등록번호', f.vendorBizNo), el('label', null, '대표자', f.vendorCeo)),
      el('div', { class: 'mgrid' }, el('label', null, '연락처', f.vendorPhone), el('label', null, '사업장 주소', f.vendorAddr)),
      dbPanel,
      el('div', { class: 'note ok', id: 'regePicked', hidden: true })),
    el('div', { class: 'csec', id: 'csec-lease' },
      el('div', { class: 'csec-h' }, el('i', null, '3'), el('b', null, '법정 필수 임대차 조건 (건설기계관리법 제22조③ · 시행령 · 표준약관)'), el('span', null, '저장하면 입력한 임차인·임대인·장비·임대차 조건 값 그대로 건설기계 임대차 표준계약서 전문이 열립니다')),
      el('div', { class: 'mgrid' }, el('label', null, '임대차 개시일', f.startDate), el('label', null, '임대차 종료일 (기본: 현장 준공일)', f.endDate)),
      periodNote,
      el('label', { class: 'mcol' }, '사용 현장 (현재 선택 현장명·주소 자동 입력)', f.sitePlace),
      el('label', { class: 'mcol' }, '작업 내용', f.workContent),
      el('div', { class: 'mgrid' }, el('label', null, '가동 시작', f.workStart), el('label', null, '가동 종료', f.workEnd), el('label', null, '휴게 시작', f.breakStart), el('label', null, '휴게 종료', f.breakEnd)),
      hoursNote,
      el('label', { class: 'mcol' }, '연장 · 휴일 · 대기 기준', f.overtime),
      el('div', { class: 'mgrid' }, el('label', null, '구분 (대여 구분)', f.monthly), rateLabel),
      payBox,
      el('div', { class: 'mgrid' }, el('label', null, '지급방법', f.payMethod), el('label', null, '지급기일', f.payDue)),
      el('div', { class: 'ksub', id: 'regeDueNote' }, '지급기한 기준: 대여기간 1개월 초과 시 매월 종료일부터, 1개월 이하 시 기간 종료일부터 60일 이내의 가능한 짧은 기한(표준약관 제6조① · 하도급법 제13조) — 발주자로부터 기성·준공금을 받은 날부터는 15일 이내 현금 지급(표준약관 제6조②).'),
      el('div', { class: 'mgrid' }, el('label', null, '대여대금 지급보증서 교부 여부', f.guarantee), el('label', null, '보증 기준', el('input', { class: 'minp', type: 'text', value: '대여계약 200만원 초과 시 교부', disabled: true }))),
      el('div', { class: 'ksub' }, '건설산업기본법 시행규칙 제34조의4 — 건설기계 대여계약 금액(분할계약 합산)이 200만 원을 초과하면 임대인(을)에게 대여대금 지급보증서를 교부하여야 합니다(표준약관 제6조의2).'),
      el('div', { class: 'mgrid' }, el('label', null, '유류비 부담', f.costFuel), el('label', null, '수선 · 정비비 부담', f.costRepair), el('label', null, '운반비 부담', f.costTransport), el('label', null, '조종사 식대 · 숙박비 부담', f.costMeal)),
      el('div', { class: 'clause' }, el('b', null, '비용 부담 (표준약관 제5조)'), el('span', null, '유류비·운반비는 임차인(갑)이 부담하는 것을 원칙으로 하되 기종·현장 여건을 고려하여 합의로 정하고, 조종사의 숙식 제공·소모품·수선·정비비 등은 합의로 정한 바에 따릅니다.')),
      el('div', { class: 'clause' }, el('b', null, '보험 · 안전관리 (산재 / 배상책임)'), el('span', null, '임대인(을)은 의무 보험(자동차보험·건설기계공제 또는 산재보험) 가입과 정기검사를 유지하고 증빙을 제시합니다. 조종사의 산재보험은 조종사의 고용주인 임대인(을)이 법령에 따라 이행하며, 제3자 배상책임은 관계 법령과 책임보험(공제)에 따릅니다. 조종사는 임차인(갑) 현장의 안전수칙과 현장책임자의 지휘·감독에 따르고, 임차인(갑)은 지하매설물·지상위험물을 작업 전 고지합니다. (표준약관 제8조·제9조)')),
      el('div', { class: 'clause' }, el('b', null, '계약 해제 · 해지 (표준약관 제10조)'), el('span', null, '일방이 계약조건을 위반하여 목적을 달성할 수 없다고 인정되면 서면으로 상당한 기간을 정해 이행을 최고하고 기한 내 이행하지 않으면 해제·해지할 수 있습니다. 건설기계가 5일 이상의 정비를 필요로 하면 협의하여 계약을 해지할 수 있으며(동일 장비 대체 시 제외), 천재지변 등 불가항력으로 발생한 손해는 각자 부담합니다.')),
      el('div', { class: 'clause' }, el('b', null, '분쟁조정 (표준약관 제11조)'), el('span', null, '분쟁은 쌍방 합의로 해결하고, 합의가 성립하지 않으면 건설산업기본법에 따라 설치된 건설분쟁조정위원회에 조정을 신청하거나 다른 법령에 따른 중재기관에 중재를 요청할 수 있습니다.')),
      el('label', { class: 'dbw-chk' }, f.issued, el('span', null, '이 계약서 2통을 작성하여 서명·날인 후 임차인(갑)과 임대인(을)이 각 1부씩 교부·보관합니다 — ', el('b', null, '계약서 교부 확인 (건설기계관리법 제22조③)')))));

  const submit = el('button', { type: 'button', class: 'btn pri', id: 'btn-save-equip' }, '저장하고 임대차계약서 보기');
  submit.addEventListener('click', async () => {
    if (!f.cName.value.trim() || !f.cBizNo.value.trim() || !f.cCeo.value.trim() || !f.cAddr.value.trim() || !f.cPhone.value.trim()) { flash('임차인(갑) 정보 — 상호·사업자등록번호·대표자·사업장 주소·전화번호를 입력해 주세요.', 'bad'); return; }
    if (!f.kind.value.trim()) { flash('장비명(건설기계명)을 입력해 주세요.', 'bad'); return; }
    if (!f.regNo.value.trim()) { flash('건설기계 등록번호를 입력해 주세요.', 'bad'); return; }
    if (!f.vendor.value.trim()) { flash('임대인(을) 업체명을 입력해 주세요.', 'bad'); return; }
    if (!f.vendorBizNo.value.trim() || !f.vendorCeo.value.trim() || !f.vendorAddr.value.trim() || !f.vendorPhone.value.trim()) { flash('임대인(을) 정보 — 업체명·사업자등록번호·대표자·사업장 주소·연락처를 입력해 주세요.', 'bad'); return; }
    const rate = Math.round(unc(f.rate.value));
    if (!(rate > 0)) { flash('계약 단가(공급가)를 입력해 주세요.', 'bad'); return; }
    if (!f.startDate.value) { flash('임대차 개시일을 입력해 주세요.', 'bad'); return; }
    if (f.endDate.value && f.endDate.value < f.startDate.value) { flash('임대차 종료일은 개시일보다 뒤여야 합니다.', 'bad'); return; }
    if (!f.sitePlace.value.trim()) { flash('사용 현장을 입력해 주세요.', 'bad'); return; }
    submit.disabled = true; submit.textContent = '저장 중…';
    const fail = msg => { submit.disabled = false; submit.textContent = '저장하고 임대차계약서 보기'; flash(msg, 'bad'); };
    const mon = f.monthly.value === '1';

    /* 임차인(갑) 정보 변경 → 회사 정보(companies) 반영 */
    const cNew = { name: f.cName.value.trim(), biz_no: f.cBizNo.value.trim(), ceo_name: f.cCeo.value.trim(), address: f.cAddr.value.trim(), phone: f.cPhone.value.trim() };
    if (cNew.name !== (k.name || '') || cNew.biz_no !== (k.biz_no || '') || cNew.ceo_name !== (k.ceo_name || '') || cNew.address !== (k.address || '') || cNew.phone !== (k.phone || '')) {
      try { await sb.from('companies').update(cNew).eq('id', S.company.id).select('id'); } catch (e) { /* */ }
      S.company = Object.assign({}, S.company, cNew);
    }

    const eqFields = {
      kind: f.kind.value.trim(), spec: f.spec.value.trim(), reg_no: f.regNo.value.trim(), vendor: f.vendor.value.trim(), biz_no: f.vendorBizNo.value.trim(),
      monthly: mon, day_rate: mon ? 0 : rate, month_rate: mon ? rate : 0, op_name: f.operator.value.trim() || null, op_phone: f.operatorPhone.value.trim() || null,
    };
    let eid = pickedEqId;
    if (!eid) {
      const cr = await createEquipment(Object.assign({ company_id: S.company.id, site_id: listSite || null, from_site: !isHQ() ? listSite : undefined, from_by: !isHQ() ? who() : undefined }, eqFields));
      if (!cr.ok) { fail('장비를 등록하지 못했습니다: ' + cr.message); return; }
      eid = cr.id;
      await reloadNow();
      try { await sb.from('equipment_private').update({ ceo: f.vendorCeo.value.trim(), vphone: f.vendorPhone.value.trim() }).eq('equipment_id', eid); } catch (e) { /* */ }
    } else {
      const r = await updateRow('equipment', eid, eqFields);
      if (!r.ok) { fail(r.message); return; }
      try { await sb.from('equipment_private').update({ ceo: f.vendorCeo.value.trim(), vphone: f.vendorPhone.value.trim(), op_phone: f.operatorPhone.value.trim() || null }).eq('equipment_id', eid); } catch (e) { /* */ }
      await reloadNow();
    }

    const lease = {
      startDate: f.startDate.value, endDate: f.endDate.value || '', sitePlace: f.sitePlace.value.trim(), workContent: f.workContent.value.trim(),
      workStart: f.workStart.value, workEnd: f.workEnd.value, breakStart: f.breakStart.value, breakEnd: f.breakEnd.value,
      overtime: f.overtime.value.trim(), payMethod: f.payMethod.value.trim(), payDue: f.payDue.value.trim(), guarantee: f.guarantee.value,
      costFuel: f.costFuel.value, costRepair: f.costRepair.value, costTransport: f.costTransport.value, costMeal: f.costMeal.value,
      issued: !!f.issued.checked, issuedDate: f.issued.checked ? today() : '',
      contractDate: today(), updatedAt: today(), cond: f.cond.value.trim(), vendorAddr: f.vendorAddr.value.trim(),
    };
    /* 임대차 행(equipment_rentals) — 월대는 monthly_rate>0, 일대는 계약서·서명 보관용 monthly_rate 0 행 */
    const rt = rentalOf(eid, listSite);
    if (rt) {
      const r2 = await updateRow('equipment_rentals', rt.id, { monthly_rate: mon ? rate : 0, start_date: f.startDate.value, end_date: f.endDate.value || null, name: eqName({ kind: eqFields.kind, spec: eqFields.spec }), vendor: eqFields.vendor, lease_terms: lease });
      if (!r2.ok) { fail(r2.message); return; }
      /* 월대 → 일대 전환 시 사용 중이던 월대 계약은 오늘로 종료 */
      if (!mon && !rt.end_date) { try { await updateRow('equipment_rentals', rt.id, { end_date: today() }); } catch (e) { /* */ } }
    } else {
      const ins = await insertRow('equipment_rentals', { company_id: S.company.id, site_id: listSite, equipment_id: eid, name: eqName({ kind: eqFields.kind, spec: eqFields.spec }), vendor: eqFields.vendor, monthly_rate: mon ? rate : 0, start_date: f.startDate.value, end_date: f.endDate.value || null, lease_terms: lease });
      if (!ins.ok) { fail(ins.message); return; }
    }
    await reloadNow();
    closeModal();
    flash(eqFields.kind + (isNew ? ' 등록 완료 — ' : ' 임대차계약 갱신 — ') + '건설기계 임대차 표준계약서를 확인하세요.', 'ok');
    if (typeof opts.onCreated === 'function') { try { opts.onCreated((S.data.equipment || []).find(x => x.id === eid) || Object.assign({ id: eid }, eqFields)); } catch (e) { /* */ } }
    render();
    setTimeout(() => openEquipContractModal(eid, listSite), 80);
  });

  refreshLease();
  openModal((isNew ? '장비 등록 · 건설기계 임대차 표준계약서' : '장비계약 수정 · 건설기계 임대차 표준계약서') + ' — ' + (site.name || siteName(listSite)), body,
    [el('button', { type: 'button', class: 'btn', id: 'lrf-cancel', onclick: closeModal }, '취소'), submit]);
  drawDb('');
}

/* ===================== 계약서 문서 모달 (전문) — 시제품 leaseDocHTML 원문 1:1 ===================== */

const LS_EQ_SIG = id => 'gm_eqsig_' + id;
function lsEqSig(eid) { try { return JSON.parse(localStorage.getItem(LS_EQ_SIG(eid)) || 'null'); } catch (e) { return null; } }

function leaseDocHTML(q, rental, site, lt, opts = {}) {
  const co = S.company || {};
  const mon = !!q.monthly || !!(rental && Number(rental.monthly_rate) > 0);
  const supply = mon ? (Number(rental && rental.monthly_rate) > 0 ? Number(rental.monthly_rate) : Number(q.month_rate) || 0) : Number(q.day_rate) || 0;
  const vat = Math.floor(supply * 0.1), total = supply + vat, perDay = mon ? Math.round(supply / 30) : supply;
  const cdate = lt.contractDate || today();
  const issuedTxt = lt.issued ? ('교부 완료 (교부일 ' + (lt.issuedDate || cdate) + ')') : '미교부 — 서명·교부 후 확인';
  const periodTxt = (lt.startDate || today()) + ' ~ ' + (lt.endDate ? lt.endDate + ((site && (site.end_date || site.end) === lt.endDate) ? ' (현장 준공일)' : '') : '기간의 정함 없음 (반납·철수 시까지)');
  const statusLine = mon ? (rental && !rental.end_date ? '월대 사용 중 · 시작 ' + rental.start_date : (rental && rental.end_date ? '반납 완료 · ' + rental.end_date + ' 종료' : '계약 전')) : '일대 사용';
  const h = contractHours(lt);
  const party = v => (v == null || v === '' ? '—' : v);
  const costTxt = '유류비: ' + lt.costFuel + ' · 수선·정비비: ' + lt.costRepair + ' · 운반비: ' + lt.costTransport + ' · 조종사 식대·숙박비: ' + lt.costMeal;
  const guaranteeTxt = lt.guarantee === '교부 완료' ? ('교부 완료' + ((lt.issuedDate || lt.contractDate) ? ' (교부일 ' + (lt.issuedDate || lt.contractDate) + ')' : '')) : (lt.guarantee || '미교부');
  const r3 = (k, v) => el('tr', null, el('th', null, k), el('td', { colspan: '3' }, v));
  const r4 = (k, v, k2, v2) => el('tr', null, el('th', null, k), el('td', null, v), el('th', null, k2), el('td', null, v2));
  const s3 = (k, v) => el('tr', null, el('th', null, k), el('td', { colspan: '3' }, v));

  const doc = el('div', { class: 'doc', id: 'eq-doc' },
    el('h3', null, '건설기계 임대차 표준계약서'),
    el('div', { class: 'dsub' }, '건설기계관리법 제22조 · 공정거래위원회 표준약관 제10059호 · ' + (site.name || '') + ' · 작성일 ' + cdate),
    el('table', null, el('tbody', null,
      r4('임차인 (갑)', party(co.name), '사업자등록번호', party(co.biz_no)),
      r4('임차인 대표자', party(co.ceo_name) + ' (서명 또는 인)', '임차인 연락처', party(co.phone)),
      r3('임차인 주소', party(co.address)),
      r4('임대인 (을)', party(q.vendor), '사업자등록번호', party(q.biz_no)),
      r4('임대인 대표자', party(q.ceo) + ' (서명 또는 인)', '임대인 연락처', party(q.vphone)),
      r3('임대인 주소', party(lt.vendorAddr)),
      r4('건설기계명', eqName(q) + ' (' + (mon ? '월대' : '일대') + ')', '등록번호', party(q.reg_no)),
      r4('조종사명', party(q.op_name), '조종사 연락처', party(q.op_phone)),
      r3('사용 현장', party(lt.sitePlace)),
      r3('작업 내용', (lt.workContent || '현장 작업 배정에 따른 건설기계 작업') + (lt.cond ? ' · 현장 조건: ' + lt.cond : '')),
      r3('임대차 기간', periodTxt + ' · 계약일 ' + cdate),
      r3('가동시간', '1일 8시간 기준 (' + lt.workStart + '~' + lt.workEnd + ', 휴게 ' + lt.breakStart + '~' + lt.breakEnd + ' ' + fH(h.br) + '시간 제외) · 월 200시간 기준 (표준약관 제3조①)'),
      r3('연장·휴일·대기', lt.overtime || '표준약관 제3조에 따름'),
      r3('대여료', [el('b', null, (mon ? '월대' : '일대') + ' 공급가 ' + won(supply)), ' · 부가세 ' + won(vat) + '(10%, 별도) · 합계(VAT 포함) ' + won(total) + (mon ? ' · 일환산 참고 = 월대 ÷ 30 = ' + won(perDay) + '/일' : '') + ' — 대여료에는 조종사 급여·기계손료(상각비·정비비·관리비)가 포함됩니다(제4조①②).']),
      r3('지급방법·지급기일', lt.payMethod + ' · ' + lt.payDue + ' — 대여기간 1개월 초과 시 매월 종료일부터, 1개월 이하 시 기간 종료일부터 60일 이내의 가능한 짧은 기한(제6조①) · 발주자로부터 준공금·기성금을 받은 날부터 15일 이내 현금 지급(제6조②) · 미지급 시 발주자 직접지급 요청(제6조③④)'),
      r3('대여대금 지급보증', guaranteeTxt + ' — 건설산업기본법 시행규칙 제34조의4: 건설기계 대여계약 금액(분할계약 합산)이 200만 원을 초과하면 임대인에게 대여대금 지급보증서를 교부하여야 합니다(제6조의2).'),
      r3('비용 부담', costTxt + ' (제5조)'))),
    el('table', { style: 'margin-top:8px' }, el('tbody', null,
      s3('제1조 (총칙)', '임차인(갑)과 임대인(을)은 대등한 입장에서 서로 협력하여 신의에 따라 성실히 계약을 이행한다(건설기계관리법 제22조②).'),
      s3('제2조 (사용기간)', '사용기간은 계약서에 명시된 기간으로 한다. 기간을 연장하려면 임차인(갑)과 임대인(을)이 협의하여 정한다.'),
      s3('제3조 (가동시간)', '① 가동시간은 1일 8시간, 월 200시간을 기준으로 한다. ② 임대인(을)의 귀책사유로 기준시간에 미달하면 연장작업을 제공하거나 대여료에서 공제하고, 임차인(갑)의 귀책사유로 미달하면 기준시간을 가동한 것으로 본다. ③ 야간작업과 기준시간 초과 작업의 시간당 대여료는 주간 시간당 대여료에 시간당 기계손료 및 조종사 임금(1.5배)을 반영한 조정율을 곱하여 산정하되 별도 정산하고, 야간 조종사 인건비는 근로기준법 제56조에 따른다. ④ 작업시간은 임차인(갑)과 임대인(을)이 서로 확인한 작업일보에 따른다.'),
      s3('제4조 (대여료 등)', '① 대여료는 계약서에 명시된 금액으로 한다. ② 대여료에는 조종사 급여, 기계손료(상각비·정비비·관리비)가 포함된다. ③ 분해·조립비는 원칙적으로 임차인(갑)이 부담하되 그 금액은 합의하여 정한다. 다만 임대인(을)의 책임 있는 사유로 대체·해지하는 경우에는 임대인(을)이 부담한다. ④ 1개월 이상 임차 중 고장·천재지변 등으로 1개월에 5일 이상 가동하지 못하면 당월 대여료에서 공제한다.'),
      s3('제5조 (경비 등의 부담)', '① 가동에 필요한 유류비 및 운반비는 임차인(갑)이 부담하는 것을 원칙으로 하되 기종·현장 여건을 고려하여 협의로 정한다. ② 조종사의 숙식 제공, 소모품, 수선·정비비 등 그 밖의 비용은 합의로 정한다(위 비용 부담란).'),
      s3('제6조 (대여료 지불조건)', '① 임차인(갑)은 대여기간이 1개월을 초과하면 매월 종료하는 날부터, 1개월 이하이면 그 기간이 종료하는 날부터 각각 60일 이내의 가능한 짧은 기한으로 정한 지급기일까지 대여료를 지급한다. ② 발주자로부터 준공금을 받으면 그 날부터, 기성금을 받으면 해당 대여료를 받은 날부터 15일 이내에 현금으로 지급한다. ③④ 미지급 시 임대인(을)은 발주자에게 직접지급을 요청할 수 있다. ⑤ 그 밖의 사항은 건설산업기본법 제32조 제4항에 따른다.'),
      s3('제6조의2 (대여대금 지급보증)', '임차인(갑)은 건설산업기본법 시행규칙 제34조의4에 따라 건설기계 대여계약 금액(분할계약 시 합산)이 200만 원을 초과하는 경우 임대인(을)에게 그 대금의 지급을 보증하는 보증서를 교부하여야 한다.'),
      s3('제7조 (전대·목적 외 사용금지)', '① 임대인(을)은 건설기계를 임대차 목적 외로 사용하거나 타인에게 전대할 수 없다. ② 각 당사자는 계약상 권리·의무를 제3자에게 양도·처분할 수 없다. 다만 상대방의 서면 승낙을 받은 경우에는 그러하지 아니하다.'),
      s3('제8조 (임대인(을)의 권리·의무)', '① 정상 가동을 위하여 예방정비를 철저히 한다. ② 임차인(갑)의 요구가 있으면 건설기계등록증·보험(공제) 가입증명서·조종사 면허증을 제시한다. ③ 의무 보험(자동차보험·건설기계공제 또는 산재보험) 가입과 정기검사 사실을 증명하는 서류를 제시한다. ④ 조종사는 임차인(갑) 현장책임자의 지휘·감독에 따라 작업하고, 작업지시 불응·조종미숙·태만으로 작업에 지장을 주면 임차인(갑)의 요구에 따라 협의하여 교체한다.'),
      s3('제9조 (임차인(갑)의 권리·의무)', '① 현장 내 지하매설물·지상위험물 등을 조종사에게 작업 전에 충분히 고지하고 건설기계가 안전하게 작업할 수 있도록 한다. ② 계약기간 중 정기검사 등에 해당하면 임대인(을)이 검사받을 수 있도록 조치하고, 검사기간이 1일을 초과하면 임대인(을)은 동일한 장비로 대체한다.'),
      s3('보험·안전관리 (산재·배상책임)', '조종사의 산재보험은 고용주인 임대인(을)이 법령에 따라 가입·이행하고, 제3자 배상책임은 관계 법령과 책임보험(자동차보험·건설기계공제)에 따른다. 조종사는 임차인(갑) 현장의 안전수칙에 따른다.'),
      s3('제10조 (계약해제·해지)', '① 일방이 계약조건을 위반하여 계약의 목적을 달성할 수 없다고 인정되면 상대방은 서면으로 상당한 기간을 정하여 이행을 최고하고, 기한 내 이행하지 않으면 계약을 해제·해지할 수 있다. ② 임차인(갑)은 건설기계가 5일 이상의 정비를 필요로 하면 임대인(을)과 합의하여 계약을 해지할 수 있다. 다만 동일한 건설기계로 대체한 경우에는 그러하지 아니하다. ③ 천재지변 등 불가항력으로 발생한 손해는 각자 부담한다.'),
      s3('제11조 (분쟁의 해결)', '① 계약에서 발생하는 분쟁은 쌍방의 합의에 의하여 해결한다. ② 합의가 성립하지 않으면 당사자는 건설산업기본법에 따라 설치된 건설분쟁조정위원회에 조정을 신청하거나 다른 법령에 따라 설치된 중재기관에 중재를 요청할 수 있다.'),
      s3('제12조 (기타)', '이 계약서에 명시하지 않은 사항은 일반 상관례 및 제반 법령에 따른다.'),
      s3('제13조 (특약사항)', '이 계약에서 정하지 않은 사항은 임차인(갑)과 임대인(을)이 합의하여 별도의 특약으로 정할 수 있다.' + (lt.cond ? ' (현장별 조건: ' + lt.cond + ')' : '')),
      mon ? s3('제14조 (반납·철수 및 정산)', ['월대 계약은 장비를 현장에 투입하여 사용 중일 때만 유효하다. 임차인(갑)은 장비가 현장에서 철수하는 날 [반납(철수)]으로 계약을 종료하고, 종료일까지 ', el('b', null, '일할 계산(월대 ÷ 30 × 사용일수)'), '으로 정산한다.'])
        : s3('제14조 (일대 사용기간)', '회당 1일(일대) 사용 계약이며, 당일 사용·작업일보 금액 확인으로 종료된다.'),
      s3('계약서 교부', '임차인(갑)과 임대인(을)은 이 계약서 2통을 작성하여 서명·날인한 후 각 1부씩 보관한다(건설기계관리법 제22조③④). 교부 확인: ' + issuedTxt),
      s3('현재 상태', el('b', null, statusLine)))),
    el('table', { style: 'margin-top:8px' }, el('tbody', null,
      el('tr', null,
        el('th', null, '임차인 (갑)'), el('td', null, (co.name || '') + ' 대표 ' + (co.ceo_name || ''), ' ', el('b', null, '(서명 또는 인)'), opts.sigCells ? el('div', { id: 'eq-lessee-sig-cell' }) : null),
        el('th', null, '임대인 (을)'), el('td', null, (q.vendor || '') + ' 대표 ' + (q.ceo || ''), ' ', el('b', null, '(서명 또는 인)'), opts.sigCells ? el('div', { id: 'eq-lessor-sig-cell' }) : null)),
      el('tr', null, el('th', null, '계약일'), el('td', null, cdate), el('th', null, '계약서 교부 확인'), el('td', null, issuedTxt)))),
    el('p', null, '임차인(갑)과 임대인(을)은 건설기계관리법 제22조 및 공정거래위원회 표준약관(제10059호 건설기계임대차 표준약관)에 따라 위 건설기계의 임대차 계약을 체결하며, 이 계약의 증거로 계약서 2통을 작성하여 서명·날인 후 각 1부씩 보관합니다. · 임차인 (서명 또는 인) ' + (co.name || '') + ' 대표 ' + (co.ceo_name || '') + ' · 임대인 (서명 또는 인) ' + (q.vendor || '') + ' 대표 ' + (q.ceo || '')));
  return doc;
}

export function openEquipContractModal(eqId, siteId) {
  const ro = isExec();
  const eqs = (S.data.equipment || []).filter(q => q.active !== false);
  if (!eqs.length) { flash('먼저 [+ 장비등록/계약]으로 장비를 등록해 주세요.', 'warn'); return; }
  const sites = eqSites();
  const cur = eqs.find(q => q.id === eqId) || eqs.find(q => q.id === (S.equipExtra && S.equipExtra.site)) || eqs[0];
  const sid = (siteId && sites.some(s => s.id === siteId)) ? siteId : (sites.some(s => s.id === S.masters.equipListSite) ? S.masters.equipListSite : (sites.some(s => s.id === cur.site_id) ? cur.site_id : (sites[0] ? sites[0].id : '')));
  const site = siteById(sid) || {};
  const rental = rentalOf(cur.id, sid);
  const lt = leaseTermsOf(cur, rental, site);
  const co = S.company || {};
  const vat = Math.floor((cur.monthly ? (Number(rental && rental.monthly_rate) > 0 ? Number(rental.monthly_rate) : Number(cur.month_rate) || 0) : Number(cur.day_rate) || 0) * 0.1);
  const supply = cur.monthly ? (Number(rental && rental.monthly_rate) > 0 ? Number(rental.monthly_rate) : Number(cur.month_rate) || 0) : Number(cur.day_rate) || 0;

  const lss = lsEqSig(cur.id);
  const lesseePath = (rental && rental.lessee_sig_path) || null;
  const lessorPath = (rental && rental.lessor_sig_path) || null;
  const sigAt = (rental && rental.sig_at) || (lss && lss.at) || '';
  const signed = !!(lesseePath || lessorPath || (lss && (lss.lessee || lss.lessor)));
  const sigAtTxt = sigAt ? String(sigAt).slice(0, 16).replace('T', ' ') : '';

  const docWrap = el('div', { id: 'doc-lease-wrap', style: 'margin-top:12px' }, leaseDocHTML(cur, rental, site, lt, { sigCells: true }));

  /* 서명 이미지 불러오기 (DB 경로 → 없으면 이 기기 임시 보관) */
  async function loadEqSigs() {
    const boxes = [['#eq-lessee-sig-cell', lesseePath, '임차인'], ['#eq-lessor-sig-cell', lessorPath, '임대인']];
    for (const [sel, path, label] of boxes) {
      const box = docWrap.querySelector(sel); if (!box) continue;
      if (path) { try { const u = await getSignedUrl(BUCKET.signatures, path); if (u) { box.replaceChildren(sigViewBox(u, sigAtTxt, label) || ''); const p = label === '임차인' ? pads.lessee : pads.lessor; if (p) p.load(u); } } catch (e) { /* */ } }
      else if (lss && lss[label === '임차인' ? 'lessee' : 'lessor']) { const durl = lss[label === '임차인' ? 'lessee' : 'lessor']; box.replaceChildren(sigViewBox(durl, sigAtTxt, label) || ''); const p = label === '임차인' ? pads.lessee : pads.lessor; if (p) p.load(durl); }
    }
  }

  const statusRow = el('div', { class: 'sigstatus', id: 'eqSigStatusBox' },
    signed
      ? [el('span', { class: 'chip ok', id: 'eqSigStatusChip' }, '서명·날인 완료'), el('span', { class: 'ksub', id: 'eqSigStatusAt' }, (sigAtTxt ? sigAtTxt + ' 저장' : '서명 일시 미기록') + ((lesseePath || (lss && lss.lessee) ? ' · 임차인(갑)' : '') + (lessorPath || (lss && lss.lessor) ? ' · 임대인(을)' : '')) + ' 서명 이미지')]
      : [el('span', { class: 'chip warn', id: 'eqSigStatusChip' }, '미서명'), el('span', { class: 'ksub', id: 'eqSigStatusAt' }, ro ? '아직 서명·날인이 저장되지 않았습니다.' : '아래 서명 패드에서 임차인(갑)·임대인(을) 서명·날인을 받아 [서명·날인 저장]을 누르세요.')]);

  const pads = { lessee: null, lessor: null };
  const sigArea = [];
  function eqDistText() {
    return ['[공무온] 건설기계 임대차계약 체결 안내', '회사: ' + (co.name || ''), '현장: ' + ((site && site.name) || ''),
      '임대인(을): ' + (cur.vendor || '') + (cur.ceo ? ' (대표 ' + cur.ceo + ')' : ''),
      '장비: ' + eqName(cur) + (cur.reg_no ? ' (' + cur.reg_no + ')' : '') + ' · ' + (cur.monthly ? '월대' : '일대'),
      '대여료: 공급가 ' + won(supply) + ' · 부가세 ' + won(vat) + ' · 합계(VAT 포함) ' + won(supply + vat) + (cur.monthly ? ' · 일환산 ' + won(Math.round(supply / 30)) + '/일' : ''),
      '임대차 기간: ' + (lt.startDate || today()) + ' ~ ' + (lt.endDate || '반납(철수)·공사 종료 시까지'),
      '가동시간: 1일 8시간 (' + lt.workStart + '~' + lt.workEnd + ', 휴게 ' + lt.breakStart + '~' + lt.breakEnd + ')',
      '서명·날인: ' + (signed ? '완료' + (sigAtTxt ? ' (' + sigAtTxt + ')' : '') : '미완료'),
      '건설기계관리법 제22조 · 건설기계임대차 표준약관에 따라 계약하며, 서명·날인한 계약서 1부씩을 보관합니다.'].join('\n');
  }
  if (!ro) {
    const pLessee = makePad({ id: 'eqSigPad-lessee', label: '임차인 (갑)', sub: (co.name || '') + ' 대표 ' + (co.ceo_name || ''), hasSaved: !!(lesseePath || (lss && lss.lessee)) });
    const pLessor = makePad({ id: 'eqSigPad-lessor', label: '임대인 (을)', sub: (cur.vendor || '') + (cur.ceo ? ' 대표 ' + cur.ceo : ''), hasSaved: !!(lessorPath || (lss && lss.lessor)) });
    pads.lessee = pLessee; pads.lessor = pLessor;
    const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'btn-eq-sig-save', onclick: async () => {
      const ch = [];
      for (const who of ['lessee', 'lessor']) { const p = pads[who]; if (p && p.isDirty()) ch.push({ who, img: p.ink() ? p.dataURL() : null }); }
      if (!ch.length) { flash('새로 그린 서명이 없습니다 — 저장된 서명·날인을 그대로 유지합니다.', 'ok'); return; }
      saveBtn.disabled = true; saveBtn.textContent = '저장 중…';
      let lPath = lesseePath, rPath = lessorPath;
      for (const x of ch) {
        if (x.img) {
          const up = await uploadSigPng(S.company.id, sid || 'site', 'eq_' + (cur.id || 'eq') + (x.who === 'lessor' ? '_lessor' : '_lessee'), today().slice(0, 7), x.img);
          if (!up.ok) { flash('서명 이미지를 저장하지 못했습니다: ' + up.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
          if (x.who === 'lessee') lPath = up.path; else rPath = up.path;
        } else if (x.who === 'lessee') lPath = null; else rPath = null;
      }
      const atStr = fmtNow();
      let rentalId = rental && rental.id;
      if (!rentalId) {
        const ins = await insertRow('equipment_rentals', { company_id: S.company.id, site_id: sid, equipment_id: cur.id, name: eqName(cur), vendor: cur.vendor || null, monthly_rate: cur.monthly ? supply : 0, start_date: lt.startDate || today(), end_date: lt.endDate || null, lease_terms: lt });
        if (!ins.ok) { flash('장비계약을 저장하지 못했습니다: ' + ins.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
        rentalId = ins.id;
      }
      const row = { lessee_sig_path: lPath, lessor_sig_path: rPath, sig_at: atStr, lease_terms: lt };
      const res = await updateRentalLease(rentalId, row);
      if (!res.ok && !res.missing) { flash(res.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
      if (res.missing) {
        // 아직 SQL(sync_v418.sql) 미적용 — 이 기기에만 임시 보관
        try { localStorage.setItem(LS_EQ_SIG(cur.id), JSON.stringify({ at: atStr, lessee: pads.lessee.ink() ? pads.lessee.dataURL() : (lss && lss.lessee) || null, lessor: pads.lessor.ink() ? pads.lessor.dataURL() : (lss && lss.lessor) || null, lease_terms: lt })); } catch (e) { /* */ }
        flash('서명·날인을 이 기기에 임시 보관했습니다 — DB 서명 컬럼(SQL sync_v418.sql) 적용 후 영구 저장됩니다.', 'warn');
      } else {
        flash('서명·날인 저장 완료 — 계약서 서명란에 서명 이미지가 표시되고 「서명·날인 완료」로 표시됩니다.', 'ok');
      }
      await reloadNow();
      closeModal();
      setTimeout(() => openEquipContractModal(cur.id, sid), 80);
    } }, '서명·날인 저장');
    sigArea.push(el('div', { class: 'sigsec noprint', id: 'eqSigSec' },
      el('div', { class: 'sigsec-h' }, el('b', null, '스마트폰 전자 서명·날인'), el('span', null, '계약서 서명란에 임차인(갑)·임대인(을)이 직접 서명합니다. 터치 또는 마우스로 이름을 쓰고 [서명·날인 저장]을 누르세요.')),
      el('div', { class: 'sigpads' }, pLessee.wrap, pLessor.wrap),
      el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, saveBtn, el('span', { class: 'ksub', id: 'eqSigSaveNote' }, '저장하면 계약서 서명란에 서명 이미지가 들어가고 상태가 「서명·날인 완료」로 바뀝니다.'))));
    sigArea.push(distSection({
      idPrefix: 'eq-dist', docId: 'eq-doc', getText: eqDistText, getPhone: () => cur.vphone || cur.op_phone || '', getTitle: () => eqName(cur) + ' 건설기계 임대차계약서',
      getFileName: () => '건설기계임대차계약서_' + (cur.kind || '장비') + '_' + (lt.contractDate || today()),
      headingSub: '배포 문구에는 회사명·현장명·임대인·장비·대여료·임대차 기간·가동시간·서명 상태만 담습니다. 사업자등록번호·상세주소·계좌번호는 넣지 않습니다.',
      noteText: '※ 원본 이미지에는 사업자등록번호·주소·조종사 연락처가 포함됩니다. 수신자 확인 후 전달하세요.',
      onRecord: async rec => {
        if (!rental || !rental.id) return;
        const old = (rental && rental.dist) || { hist: [] }; const hist = (old.hist || []).concat([{ at: rec.at, method: rec.method }]).slice(-10);
        await updateRentalLease(rental.id, { dist: { at: rec.at, method: rec.method, hist } });
      },
    }));
  }

  const doPrint = () => {
    const old = document.title; document.title = '건설기계임대차계약서_' + (cur.kind || '장비') + '_' + (lt.contractDate || today());
    try { window.print(); } catch (e) { flash('이 화면에서는 인쇄가 막혀 있습니다.', 'warn'); }
    setTimeout(() => { document.title = old; }, 800);
  };
  const acts = [el('button', { type: 'button', class: 'btn pri sm', id: 'eq-doc-print', onclick: doPrint }, '인쇄 / PDF')];
  if (!ro) {
    acts.unshift(el('button', { type: 'button', class: 'btn sm', id: 'eq-doc-edit', onclick: () => openEquipContractEditor(cur.id, sid) }, '작성 폼으로'));
  }
  acts.push(el('span', { class: 'ksub', style: 'align-self:center' }, ro ? '대표 · 보기 전용 — 열람·인쇄/PDF만 가능합니다' : '브라우저 인쇄 창의 대상을 PDF로 저장으로 고르면 PDF 계약서가 만들어집니다'));
  openModal('건설기계 임대차 표준계약서 · ' + eqName(cur) + (ro ? ' (보기 전용)' : ''), el('div', { class: 'col', style: 'gap:10px', id: 'eqc-preview' }, statusRow, docWrap, ...sigArea), acts);
  setTimeout(loadEqSigs, 60);
}
