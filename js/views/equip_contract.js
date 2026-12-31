// 건설기계 임대차계약서 (v=20261230-7) — 계약 관리 → 장비계약
//   · 회사 전체 장비 명부(전체 보기)·장비 등록 단독 카드·늘 떠 있는 작성 카드를 폐기.
//   · 상단 진입 카드(equipContractsEntry): 현장 선택 → [🔍 장비 불러오기] · [+ 신규 장비 등록·계약]
//   · 하단: 이 현장 장비계약 목록(masters.js viewEquipment) — 행마다 [계약서 보기] / [작성] / [삭제]
//   · [🔍 장비 불러오기] = 회사 전체 DB 검색 팝업(openEquipPicker) → 기본정보 자동 채움 → 작성 모달(openEquipContractEditor)
//   · [+ 신규 장비 등록·계약] = 기본정보 등록(createEquipment, 회사 DB 자동 등록) + 이 현장 계약서 작성 원스톱(openNewEquipModal)
//   · [계약서 보기] = 작성된 계약서 전문 팝업(openEquipContractModal) — 인쇄/PDF · 전달 3종(대표는 열람·인쇄/PDF만)
//   · 사업주(임차인) 5개 정보(S.company) 자동 · 장비(임대인)·운전원·단가 자동 채움 · DB 스키마 변경 없음
import { S } from '../state.js?v=20261231-3';
import { el, dshort, dlabel, today, won, num, unc, moneyInput, flash, openModal, closeModal, deliveryButtons } from '../util.js?v=20261231-3';
import { isHQ, isExec, allSites, mySites, siteById, siteName, who } from '../derive.js?v=20261231-3';
import { live } from '../cost.js?v=20261231-3';
import { insertRow, createEquipment, updateRow, getSignedUrl, uploadSigPng, updateRentalLease } from '../data.js?v=20261231-3';
import { BUCKET } from '../config.js?v=20261231-3';
import { makePad, sigViewBox, distSection, fmtNow } from './sign_dist.js?v=20261231-3';
import { render, reloadNow } from '../shell.js?v=20261231-3';

const BASIS = ['일대', '월대'];
const BURDEN = ['임차인', '임대인'];
const EQ_KINDS = ['굴착기', '지게차', '기중기', '덤프트럭', '카고크레인', '고소작업차', '사다리차', '콘크리트펌프', '살수차', '기타'];
const eqSites = () => (isHQ() || isExec() ? allSites() : mySites());

export function emptyEqc() {
  return { eq: '', site: '', start: '', end: '', basis: '', rate: '', fuel: '임차인', freight: '임차인', payday: '작업 종료 후 10일 이내 (월대는 매월 말일)', memo: '', date: '' };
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

// 장비 하나에 대한 기본값 — 기존 월대 임대차(equipment_rentals)가 있으면 그 값으로 맞춘다.
function defaultsFor(q, sites, base) {
  const F = Object.assign(emptyEqc(), base || {}, { eq: q.id });
  const siteOk = id => sites.some(s => s.id === id);
  const allRentals = (S.data.rentals || []).filter(r => live(r) && r.equipment_id === q.id)
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)));
  // 현장을 지정해 열었으면 그 현장의 월대 임대차를 먼저 쓴다.
  const rental = (base && base.site ? allRentals.find(r => r.site_id === base.site) : null) || allRentals[0] || null;
  if (base && base.eq === q.id && base._touched) return F;   // 사용자가 이미 손댄 폼은 유지
  if (rental) {
    return Object.assign(F, { site: siteOk(rental.site_id) ? rental.site_id : F.site, start: rental.start_date || today(), end: rental.end_date || '',
      basis: '월대', rate: num(rental.monthly_rate || q.month_rate || 0) });
  }
  const basis = q.monthly ? '월대' : '일대';
  return Object.assign(F, {
    site: siteOk(q.site_id) ? q.site_id : (siteOk(F.site) ? F.site : (sites[0] ? sites[0].id : '')),
    start: F.start || today(), end: F.end || '', basis, rate: num(rateOf(q, basis)),
  });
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
  const match = (q, x) => { const hay = nrm([x.kind, x.spec, x.reg_no, x.vendor, x.op_name, x.op_phone, x.drive, x.biz_no].join(' ')); if (hay.includes(q)) return true; const qd = dig(q); return qd.length >= 2 && (dig(x.op_phone).includes(qd) || dig(x.reg_no).includes(qd)); };
  function draw(raw) {
    const q = nrm(raw);
    if (!q) { res.replaceChildren(el('div', { class: 'ksub' }, '회사 전체 DB ' + eqs.length + '대 중 검색 — 장비 종류·규격·업체명·차량번호·운전원(연락처)으로 검색하면 회사 DB 장비가 나옵니다 — [불러오기]를 누르면 기본정보가 채워진 이 현장 장비계약서 작성 폼이 열립니다.')); return; }
    const all = eqs.filter(x => match(q, x));
    if (!all.length) { res.replaceChildren(el('div', { class: 'ksub', id: 'eqc-res-empty' }, '검색어와 맞는 장비가 회사 DB에 없습니다.')); return; }
    res.replaceChildren(el('div', { class: 'ksub', id: 'eqc-res-count' }, '검색 결과 ' + all.length + '대' + (all.length > LIMIT ? ' 중 상위 ' + LIMIT + '대 표시 — 검색어를 좁혀 보세요.' : '')),
      ...all.slice(0, LIMIT).map(x => {
        const basis = x.monthly ? '월대' : '일대';
        const meta = [x.vendor || '업체 미입력', x.reg_no || '번호 없음', x.drive || '', x.op_name ? '운전원 ' + x.op_name + (x.op_phone ? ' ' + x.op_phone : '') : '', basis + ' ' + num(rateOf(x, basis))].filter(Boolean).join(' · ');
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
    flash(eqName(q) + ' 장비를 불러왔습니다 — 기본정보가 채워진 이 현장 장비계약서 작성 폼을 엽니다. 바뀐 항목만 고치고 [계약서 보기 · 인쇄/PDF]를 누르세요.');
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

/* ===================== [+ 신규 장비 등록·계약] — 기본정보 등록 + 이 현장 계약서 작성 원스톱 ===================== */

// v=20261230-7 — [+ 신규 장비 등록·계약] 모달. opts.prefill(검색어: 장비명 또는 차량번호) · opts.onCreated(created) — 현장일보 검색 결과 없음에서도 호출한다.
export function openNewEquipModal(siteId, opts = {}) {
  if (isExec()) return;
  const sites = eqSites();
  const listSite = sites.some(s => s.id === siteId) ? siteId : (sites[0] ? sites[0].id : '');
  const f = {
    kind: el('input', { id: 'ne-kind', placeholder: '예: 굴착기', list: 'ne-kind-list' }),
    spec: el('input', { id: 'ne-spec', placeholder: '규격 (예: 0.6㎥, 25t)' }),
    reg_no: el('input', { id: 'ne-reg', placeholder: '등록번호/차량번호' }),
    vendor: el('input', { id: 'ne-vendor', placeholder: '업체명' }),
    day_rate: moneyInput({ id: 'ne-day', placeholder: '1일 임대료 (원)' }),
    monthly: el('input', { id: 'ne-monthly', type: 'checkbox' }),
    month_rate: moneyInput({ id: 'ne-month', placeholder: '월대 금액 (원)' }),
    op_name: el('input', { id: 'ne-op', placeholder: '운전원 이름' }),
    op_phone: el('input', { id: 'ne-opphone', placeholder: '운전원 연락처', inputmode: 'tel' }),
  };
  const datalist = el('datalist', { id: 'ne-kind-list' }, EQ_KINDS.map(k => el('option', { value: k })));
  const pf = opts && opts.prefill ? String(opts.prefill).trim() : '';
  if (pf) {
    // 차량번호 모양(한글+숫자 붙여쓰기, 예: 부산14가1004)이면 등록번호에, 그 외에는 장비 종류에 미리 채움
    if (/[가-힣]\d{2,4}[가-힣]\d{4}/.test(pf)) f.reg_no.value = pf;
    else f.kind.value = pf;
  }
  let busy = false;
  const okBtn = el('button', { type: 'button', class: 'btn pri', id: 'ne-submit' }, '등록하고 계약서 작성');
  okBtn.addEventListener('click', async () => {
    if (busy) return;
    const kind = f.kind.value.trim();
    if (!kind) { flash('장비 종류를 입력해 주세요.', 'warn'); f.kind.focus(); return; }
    const payload = {
      company_id: S.company.id, kind, spec: f.spec.value.trim() || null, reg_no: f.reg_no.value.trim() || null,
      vendor: f.vendor.value.trim() || null,
      day_rate: Math.max(0, Math.round(unc(f.day_rate.value))), monthly: !!f.monthly.checked,
      month_rate: Math.max(0, Math.round(unc(f.month_rate.value))),
      op_name: f.op_name.value.trim() || null, op_phone: f.op_phone.value.trim() || null,
      site_id: listSite || null,
    };
    if (!isHQ()) { payload.from_site = listSite; payload.from_by = who(); }
    busy = true; okBtn.disabled = true; okBtn.textContent = '등록 중…';
    const res = await createEquipment(payload);
    busy = false; okBtn.disabled = false; okBtn.textContent = '등록하고 계약서 작성';
    if (!res.ok) { flash('장비를 등록하지 못했습니다: ' + res.message, 'bad'); return; }
    closeModal();
    flash(kind + ' ' + (f.spec.value.trim() || '') + ' 장비를 회사 DB에 등록했습니다. 이어서 ' + (siteById(listSite) ? siteName(listSite) : '현장') + ' 장비계약서를 작성합니다.');
    await reloadNow();
    const created = (S.data.equipment || []).find(x => x.id === res.id)
      || Object.assign({ id: res.id || ('new-eq-' + Date.now()), active: true }, payload);
    if (typeof opts.onCreated === 'function') { try { opts.onCreated(created); } catch (e) { /* */ } }
    openEquipContractEditor(created.id, listSite);
  });
  openModal('+ 신규 장비 등록·계약 — ' + (siteById(listSite) ? siteName(listSite) : '현장'),
    el('div', { class: 'col', style: 'gap:8px', id: 'ne-modal' },
      el('div', { class: 'sub' }, '장비 기본정보를 입력해 등록하면 회사 DB에 자동 등록되고, 이어서 이 현장 건설기계 임대차계약서 작성 폼이 열립니다. 사업주·임대인·운전원 정보는 자동으로 채워집니다.'),
      el('div', { class: 'ksub' }, '등록 현장: ' + (siteById(listSite) ? siteName(listSite) : '현장 미선택')),
      el('div', { class: 'row' },
        el('label', { class: 'f' }, '종류 *', f.kind), datalist,
        el('label', { class: 'f' }, '규격', f.spec), el('label', { class: 'f' }, '등록번호/차량번호', f.reg_no),
        el('label', { class: 'f' }, '업체명', f.vendor)),
      el('div', { class: 'row' },
        el('label', { class: 'f' }, '1일 임대료 (원)', f.day_rate),
        el('label', { class: 'ck', style: 'flex:0 1 110px' }, f.monthly, '월대 여부'),
        el('label', { class: 'f' }, '월대 금액 (원)', f.month_rate),
        el('label', { class: 'f' }, '운전원', f.op_name), el('label', { class: 'f' }, '운전원 연락처', f.op_phone))),
    [el('button', { type: 'button', class: 'btn', id: 'ne-cancel', onclick: closeModal }, '취소'), okBtn]);
  setTimeout(() => f.kind.focus(), 30);
}

/* ===================== 계약서 작성 모달 — 바뀐 항목만 수정 → [계약서 보기 · 인쇄/PDF] ===================== */

export function openEquipContractEditor(eqId, siteId) {
  if (isExec()) return;
  const sites = eqSites();
  const eqs = (S.data.equipment || []).filter(q => q.active !== false);
  if (!eqs.length) { flash('먼저 [+ 신규 장비 등록·계약]으로 장비를 등록해 주세요.', 'warn'); return; }
  const cur = eqs.find(q => q.id === eqId) || eqs.find(q => q.id === (S.eqc && S.eqc.eq)) || eqs[0];
  const forcedSite = siteId && sites.some(s => s.id === siteId) ? siteId : '';
  let F;
  if (S.eqc && S.eqc.eq === cur.id) {
    F = Object.assign(emptyEqc(), S.eqc);
    if (forcedSite) F.site = forcedSite;
    else if (sites.length && !sites.some(s => s.id === F.site)) F.site = sites[0].id;
  } else {
    const keep = S.eqc || {};
    F = defaultsFor(cur, sites, forcedSite ? { site: forcedSite } : {});
    F = Object.assign(F, { fuel: keep.fuel || '임차인', freight: keep.freight || '임차인', payday: keep.payday || '작업 종료 후 10일 이내 (월대는 매월 말일)', memo: keep.memo || '', date: keep.date || today() });
    if (forcedSite) F.site = forcedSite;
  }
  S.eqc = F;
  const touch = () => { F._touched = true; };
  const co = S.company || {};

  const siteSel = el('select', { id: 'eqc-site', 'aria-label': '사용 현장', onchange: e => { touch(); F.site = e.target.value; } },
    sites.length ? sites.map(s => el('option', { value: s.id, selected: s.id === F.site }, s.name)) : el('option', { value: '' }, '현장 없음'));
  const rateInp = moneyInput({ id: 'eqc-rate', value: F.rate, placeholder: '예: 600,000 (일) / 2,800,000 (월)', 'aria-label': '임대료', oninput: e => { touch(); F.rate = e.target.value; } });
  const basisSel = el('select', { id: 'eqc-basis', 'aria-label': '임대 구분', onchange: e => { touch(); F.basis = e.target.value; F.rate = num(rateOf(cur, F.basis)); rateInp.value = F.rate; } },
    BASIS.map(b => el('option', { value: b, selected: b === F.basis }, b)));
  const startInp = el('input', { id: 'eqc-start', type: 'date', value: F.start || today(), onchange: e => { touch(); F.start = e.target.value; } });
  const endInp = el('input', { id: 'eqc-end', type: 'date', value: F.end || '', onchange: e => { touch(); F.end = e.target.value; } });
  const fuelSel = el('select', { id: 'eqc-fuel', 'aria-label': '유류비 부담', onchange: e => { touch(); F.fuel = e.target.value; } }, BURDEN.map(b => el('option', { value: b, selected: b === F.fuel }, b)));
  const freightSel = el('select', { id: 'eqc-freight', 'aria-label': '운반비 부담', onchange: e => { touch(); F.freight = e.target.value; } }, BURDEN.map(b => el('option', { value: b, selected: b === F.freight }, b)));
  const paydayInp = el('input', { id: 'eqc-payday', value: F.payday, 'aria-label': '지급 조건', oninput: e => { touch(); F.payday = e.target.value; } });
  const memoInp = el('input', { id: 'eqc-memo', placeholder: '예: 유류 별도 · 현장 내 운반 포함', value: F.memo || '', 'aria-label': '비고', oninput: e => { touch(); F.memo = e.target.value; } });
  const dateInp = el('input', { id: 'eqc-date', type: 'date', value: F.date || today(), onchange: e => { touch(); F.date = e.target.value; } });

  const auto = el('div', { class: 'eqc-auto', id: 'eqc-auto' },
    el('div', null, el('b', null, '임차인 (사업주) — 자동 입력'), el('span', { class: 'ksub' }, ' ' + [co.name, co.ceo_name ? '대표 ' + co.ceo_name : '', co.biz_no ? '사업자등록번호 ' + co.biz_no : '', co.phone ? '연락처 ' + co.phone : '', co.address].filter(Boolean).join(' · '))),
    el('div', null, el('b', null, '임대인 (장비업체) — 자동 입력'), el('span', { class: 'ksub' }, ' ' + [cur.vendor || '업체 미입력', cur.biz_no ? '사업자등록번호 ' + cur.biz_no : '', cur.ceo ? '대표 ' + cur.ceo : '', cur.vphone ? '연락처 ' + cur.vphone : ''].filter(Boolean).join(' · '))),
    el('div', null, el('b', null, '건설기계'), el('span', { class: 'ksub' }, ' ' + [eqName(cur), cur.reg_no ? '등록번호 ' + cur.reg_no : '', cur.drive ? '운전형태 ' + cur.drive : '', cur.op_name ? '운전원 ' + cur.op_name : ''].filter(Boolean).join(' · '))));

  const body = el('div', { class: 'col', style: 'gap:8px', id: 'eqc-editor' },
    el('div', { class: 'sub' }, '기본정보를 자동으로 채웠습니다 — 현장·임대 기간·임대 구분·단가·부담 조건 중 바뀐 항목만 고친 뒤 [계약서 보기 · 인쇄/PDF]를 누르세요.'),
    auto,
    el('div', { class: 'row' },
      el('label', { class: 'f', style: 'flex:2 1 220px' }, '사용 현장', siteSel),
      el('label', { class: 'f' }, '임대 구분', basisSel),
      el('label', { class: 'f' }, '임대료 (원, 공급가)', rateInp)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '임대 시작일', startInp),
      el('label', { class: 'f' }, '임대 종료일 (미정이면 비움)', endInp),
      el('label', { class: 'f', style: 'flex:2 1 220px' }, '지급 조건', paydayInp)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '유류비 부담', fuelSel),
      el('label', { class: 'f' }, '운반비 부담', freightSel),
      el('label', { class: 'f', style: 'flex:2 1 220px' }, '비고', memoInp),
      el('label', { class: 'f', style: 'flex:0 1 170px' }, '계약일', dateInp)),
    el('div', { class: 'ksub' }, '계약서는 인쇄·PDF 저장용 문서입니다. 월대 임대차를 원가 장비비에 반영하려면 계약서 창의 [월대 임대차 저장]을 쓰세요.'));

  openModal('건설기계 임대차계약서 작성 · ' + eqName(cur) + ' · ' + (siteById(F.site) ? siteName(F.site) : '현장'), body,
    [el('button', { type: 'button', class: 'btn', id: 'eqc-cancel', onclick: closeModal }, '닫기'),
      el('button', { type: 'button', class: 'btn pri', id: 'eqc-open', onclick: () => openEquipContractModal(cur.id) }, '계약서 보기 · 인쇄/PDF')]);
}

/* ===================== 계약서 문서 모달 (전문) ===================== */

const drow = (k, v) => el('tr', null, el('th', { scope: 'row' }, k), el('td', null, v));
const txtBlock = lines => el('div', { class: 'tdtext' }, lines.map(t => el('div', null, t)));

const LS_EQ_SIG = id => 'gm_eqsig_' + id;
function lsEqSig(eid) { try { return JSON.parse(localStorage.getItem(LS_EQ_SIG(eid)) || 'null'); } catch (e) { return null; } }
const leaseOf = (cur, F) => {
  const siteId = F.site, rental = (S.data.rentals || []).filter(r => live(r) && r.equipment_id === cur.id && r.site_id === siteId).sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0] || null;
  const lt = (rental && rental.lease_terms) || {};
  return {
    rental,
    workStart: lt.workStart || '08:00', workEnd: lt.workEnd || '17:00', breakStart: lt.breakStart || '12:00', breakEnd: lt.breakEnd || '13:00',
    overtime: lt.overtime || '연장·야간·휴일 작업은 별도 합의(통상임대료의 150% 이상)',
    payDue: lt.payDue || F.payday || '작업 종료 후 10일 이내 (월대는 매월 말일)', guarantee: lt.guarantee || '미교부',
    costFuel: lt.costFuel || F.fuel || '임차인', costRepair: lt.costRepair || '협의', costTransport: lt.costTransport || F.freight || '임차인', costMeal: lt.costMeal || '협의',
    issued: lt.issued !== undefined ? !!lt.issued : true, issuedDate: lt.issuedDate || F.date || today(),
  };
};

export function openEquipContractModal(eqId, siteId) {
  const ro = isExec();
  const eqs = (S.data.equipment || []).filter(q => q.active !== false);
  if (!eqs.length) { flash('먼저 [+ 신규 장비 등록·계약]으로 장비를 등록해 주세요.', 'warn'); return; }
  const sites = eqSites();
  const cur = eqs.find(q => q.id === eqId) || eqs.find(q => q.id === (S.eqc && S.eqc.eq)) || eqs[0];
  const forcedSite = siteId && sites.some(s => s.id === siteId) ? siteId : '';
  let F;
  if (S.eqc && S.eqc.eq === cur.id) {
    F = Object.assign(emptyEqc(), S.eqc);
    if (forcedSite) F.site = forcedSite;
    else if (!sites.some(s => s.id === F.site)) F.site = sites[0] ? sites[0].id : '';
  } else {
    F = defaultsFor(cur, sites, forcedSite ? { site: forcedSite } : {});
    const keep = S.eqc || {};
    F = Object.assign(F, { fuel: keep.fuel || '임차인', freight: keep.freight || '임차인', payday: keep.payday || '작업 종료 후 10일 이내 (월대는 매월 말일)', memo: keep.memo || '', date: keep.date || today() });
    if (forcedSite) F.site = forcedSite;
  }
  const co = S.company || {};
  const site = siteById(F.site) || {};
  const basis = BASIS.includes(F.basis) ? F.basis : (cur.monthly ? '월대' : '일대');
  const rate = Number(String(F.rate || '').replace(/[^\d.-]/g, '')) || 0;
  const s0 = F.start || today(), e0 = F.end || '';
  let days = '';
  if (s0 && e0) { const d = Math.round((new Date(e0 + 'T00:00:00') - new Date(s0 + 'T00:00:00')) / 86400000) + 1; days = d > 0 ? ' (' + d + '일)' : ''; }
  const vat = Math.floor(rate * 0.1), total = rate + vat;
  const perDay = basis === '월대' ? Math.round(rate / 30) : rate;
  const lt = leaseOf(cur, F);
  const lss = lsEqSig(cur.id);
  const lesseePath = (lt.rental && lt.rental.lessee_sig_path) || (lss && lss.lessee_dbg ? null : null);
  const lessorPath = (lt.rental && lt.rental.lessor_sig_path) || null;
  const sigAt = (lt.rental && lt.rental.sig_at) || (lss && lss.at) || '';
  const signed = !!(lesseePath || lessorPath || (lss && (lss.lessee || lss.lessor)));
  const sigAtTxt = sigAt ? String(sigAt).slice(0, 16).replace('T', ' ') : '';

  const leaseTerms = { workStart: lt.workStart, workEnd: lt.workEnd, breakStart: lt.breakStart, breakEnd: lt.breakEnd, overtime: lt.overtime, payMethod: basis + ' ' + won(rate) + (basis === '월대' ? ' / 월' : ' / 일') + ' · ' + (F.payday || lt.payDue), payDue: lt.payDue, guarantee: lt.guarantee, costFuel: lt.costFuel, costRepair: lt.costRepair, costTransport: lt.costTransport, costMeal: lt.costMeal, issued: true, issuedDate: F.date || today(), startDate: s0, endDate: e0, place: (site.name || '') + (site.addr || site.address ? ' (' + (site.addr || site.address) + ')' : ''), duty: basis + ' ' + won(rate) };

  const doc = el('div', { class: 'doc', id: 'eq-doc' },
    el('h3', null, '건설기계 임대차 표준계약서'),
    el('div', { class: 'dsub' }, '건설기계관리법 제22조 · 공정거래위원회 건설기계임대차 표준약관 · ' + (co.name || '')),
    el('table', null, el('tbody', null,
      el('tr', null, el('th', null, '① 임차인 (갑) 상호'), el('td', null, co.name || '—'), el('th', null, '사업자등록번호'), el('td', null, co.biz_no || '—')),
      el('tr', null, el('th', null, '임차인 대표자'), el('td', null, (co.ceo_name || '—') + ' (서명 또는 인)'), el('th', null, '임차인 연락처'), el('td', null, co.phone || '—')),
      el('tr', null, el('th', null, '임차인 주소'), el('td', { colspan: '3' }, co.address || '—')),
      el('tr', null, el('th', null, '② 임대인 (을) 상호'), el('td', null, cur.vendor || '—'), el('th', null, '사업자등록번호'), el('td', null, cur.biz_no || '—')),
      el('tr', null, el('th', null, '임대인 대표자'), el('td', null, (cur.ceo || '—') + ' (서명 또는 인)'), el('th', null, '임대인 연락처'), el('td', null, cur.vphone || cur.op_phone || '—')),
      el('tr', null, el('th', null, '③ 건설기계'), el('td', null, eqName(cur) + (cur.reg_no ? ' · 등록번호 ' + cur.reg_no : '')), el('th', null, '운전형태 · 조종사'), el('td', null, [cur.drive || '', cur.op_name || (cur.op_phone ? cur.op_phone : '')].filter(Boolean).join(' · ') || '—')),
      el('tr', null, el('th', null, '사용 장소'), el('td', { colspan: '3' }, lt.place || ((site.name || '—') + (site.addr ? ' (' + site.addr + ')' : '')))),
      el('tr', null, el('th', null, '임대차 기간'), el('td', { colspan: '3' }, dshort(s0) + ' ~ ' + (e0 ? dshort(e0) + days : '반납(철수)·공사 종료 시까지') + ' (기간의 정함이 있는 임대차 · 일 단위 갱신)')),
      el('tr', null, el('th', null, '가동시간'), el('td', null, '1일 8시간 (' + lt.workStart + '~' + lt.workEnd + ')'), el('th', null, '휴게시간'), el('td', null, lt.breakStart + '~' + lt.breakEnd)),
      el('tr', null, el('th', null, '대여료 (공급가)'), el('td', null, el('b', null, basis + ' ' + won(rate) + (basis === '월대' ? ' / 월' : ' / 일'))), el('th', null, '부가세 · 합계'), el('td', null, '부가세 ' + won(vat) + ' · 합계(VAT 포함) ' + won(total) + (basis === '월대' ? ' · 일환산 ' + won(perDay) + '/일' : ''))),
      el('tr', null, el('th', null, '대여료 지급'), el('td', { colspan: '3' }, lt.payDue + ' · 대여기간 종료일부터 60일 이내(건설기계관리법·표준약관) · 공급가 기준(부가세 별도) · 현장 작업일보(장비 투입 기록)에 따라 정산')),
      el('tr', null, el('th', null, '연장 · 휴일'), el('td', { colspan: '3' }, lt.overtime)),
      el('tr', null, el('th', null, '비용 부담'), el('td', { colspan: '3' }, '유류비 ' + lt.costFuel + ' · 운반비(반입·반출) ' + lt.costTransport + ' · 수리비 ' + lt.costRepair + ' · 식대 ' + lt.costMeal + ' · 지급보증서 ' + lt.guarantee)),
      el('tr', null, el('th', null, '점검 · 보험 · 안전'), el('td', { colspan: '3' }, '임대인은 정기점검·안전검사와 대인·대물 보험을 부담한다. 운전형태가 고용기사인 경우 임대인은 자격을 갖춘 조종사를 배치하며, 사업주 직접 운전인 경우 임차인이 사업주(또는 소속 운전원)로 운전한다.')),
      el('tr', null, el('th', null, '해지 · 반납'), el('td', { colspan: '3' }, '계약 기간 중 해지하려면 상대방에게 7일 전 서면으로 통지한다. 임대 기간 종료 후 임차인은 건설기계를 임대인에게 반환(철수)한다. 월대 장비는 [반납(철수)]로 종료한다.')),
      el('tr', null, el('th', null, '기타 조건'), el('td', { colspan: '3' }, F.memo || '이 계약에 정함이 없는 사항은 건설기계관리법 및 건설기계임대차 표준약관에 따른다. 분쟁은 대한민국 법률을 적용하며 임차인 사업장 소재지 관할 법원을 제1심 법원으로 한다.')),
    )),
    el('table', { style: 'margin-top:8px' }, el('tbody', null,
      el('tr', null, el('th', null, '임차인 (갑)'), el('td', null, (co.name || '') + ' 대표 ' + (co.ceo_name || ''), ' ', el('b', null, '(서명 또는 인)'), el('div', { id: 'eq-lessee-sig-cell' })),
        el('th', null, '임대인 (을)'), el('td', null, (cur.vendor || '') + ' 대표 ' + (cur.ceo || ''), ' ', el('b', null, '(서명 또는 인)'), el('div', { id: 'eq-lessor-sig-cell' }))),
      el('tr', null, el('th', null, '계약일'), el('td', null, F.date || today()), el('th', null, '계약서 교부'), el('td', null, '교부 완료' + (lt.issuedDate ? ' (교부일 ' + lt.issuedDate + ')' : ''))))),
    el('p', null, '위 대여료와 조건으로 건설기계 임대차계약을 체결하며, 건설기계관리법 제22조 및 건설기계임대차 표준약관에 따라 계약서 1부씩을 보관합니다. · 임차인 (서명 또는 인) ' + (co.name || '') + ' · 임대인 (서명 또는 인) ' + (cur.vendor || '')));

  /* 서명 이미지 불러오기 (DB 경로 → 없으면 이 기기 임시 보관) */
  async function loadEqSigs() {
    const boxes = [['#eq-lessee-sig-cell', lesseePath, '임차인'], ['#eq-lessor-sig-cell', lessorPath, '임대인']];
    for (const [sel, path, label] of boxes) {
      const box = doc.querySelector(sel); if (!box) continue;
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
    return ['[공무온] 건설기계 임대차계약 체결 안내', '회사: ' + (co.name || ''), '현장: ' + (site.name || ''),
      '임대인(을): ' + (cur.vendor || '') + (cur.ceo ? ' (대표 ' + cur.ceo + ')' : ''),
      '장비: ' + eqName(cur) + (cur.reg_no ? ' (' + cur.reg_no + ')' : '') + ' · ' + basis,
      '대여료: 공급가 ' + won(rate) + '원 · 부가세 ' + won(vat) + '원 · 합계(VAT 포함) ' + won(total) + '원' + (basis === '월대' ? ' · 일환산 ' + won(perDay) + '원/일' : ''),
      '임대차 기간: ' + s0 + ' ~ ' + (e0 || '반납(철수)·공사 종료 시까지'),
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
          const up = await uploadSigPng(S.company.id, F.site || 'site', 'eq_' + (cur.id || 'eq') + (x.who === 'lessor' ? '_lessor' : '_lessee'), today().slice(0, 7), x.img);
          if (!up.ok) { flash('서명 이미지를 저장하지 못했습니다: ' + up.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
          if (x.who === 'lessee') lPath = up.path; else rPath = up.path;
        } else if (x.who === 'lessee') lPath = null; else rPath = null;
      }
      const atStr = fmtNow();
      let rentalId = lt.rental && lt.rental.id;
      if (!rentalId) {
        const ins = await insertRow('equipment_rentals', { company_id: S.company.id, site_id: F.site, equipment_id: cur.id, name: eqName(cur), vendor: cur.vendor || null, monthly_rate: basis === '월대' ? Math.round(rate) : 0, start_date: s0, end_date: e0 || null });
        if (!ins.ok) { flash('장비계약을 저장하지 못했습니다: ' + ins.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
        rentalId = ins.id;
      }
      const row = { lessee_sig_path: lPath, lessor_sig_path: rPath, sig_at: atStr, lease_terms: leaseTerms };
      const res = await updateRentalLease(rentalId, row);
      if (!res.ok && !res.missing) { flash(res.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
      if (res.missing) {
        // 아직 SQL(sync_v418.sql) 미적용 — 이 기기에만 임시 보관
        try { localStorage.setItem(LS_EQ_SIG(cur.id), JSON.stringify({ at: atStr, lessee: pads.lessee.ink() ? pads.lessee.dataURL() : (lss && lss.lessee) || null, lessor: pads.lessor.ink() ? pads.lessor.dataURL() : (lss && lss.lessor) || null, lease_terms: leaseTerms })); } catch (e) { /* */ }
        flash('서명·날인을 이 기기에 임시 보관했습니다 — DB 서명 컬럼(SQL sync_v418.sql) 적용 후 영구 저장됩니다.', 'warn');
      } else {
        flash('서명·날인 저장 완료 — 계약서 서명란에 서명 이미지가 표시되고 「서명·날인 완료」로 표시됩니다.', 'ok');
      }
      await reloadNow();
      closeModal();
      setTimeout(() => openEquipContractModal(cur.id, F.site), 80);
    } }, '서명·날인 저장');
    sigArea.push(el('div', { class: 'sigsec noprint', id: 'eqSigSec' },
      el('div', { class: 'sigsec-h' }, el('b', null, '스마트폰 전자 서명·날인'), el('span', null, '계약서 서명란에 임차인(갑)·임대인(을)이 직접 서명합니다. 터치 또는 마우스로 이름을 쓰고 [서명·날인 저장]을 누르세요.')),
      el('div', { class: 'sigpads' }, pLessee.wrap, pLessor.wrap),
      el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, saveBtn, el('span', { class: 'ksub', id: 'eqSigSaveNote' }, '저장하면 계약서 서명란에 서명 이미지가 들어가고 상태가 「서명·날인 완료」로 바뀝니다.'))));
    sigArea.push(distSection({
      idPrefix: 'eq-dist', docId: 'eq-doc', getText: eqDistText, getPhone: () => cur.vphone || cur.op_phone || '', getTitle: () => eqName(cur) + ' 건설기계 임대차계약서',
      getFileName: () => '건설기계임대차계약서_' + (cur.kind || '장비') + '_' + (F.date || today()),
      onRecord: async rec => {
        if (!lt.rental || !lt.rental.id) return;
        const old = (lt.rental && lt.rental.dist) || { hist: [] }; const hist = (old.hist || []).concat([{ at: rec.at, method: rec.method }]).slice(-10);
        await updateRentalLease(lt.rental.id, { dist: { at: rec.at, method: rec.method, hist } });
      },
    }));
  }

  const doPrint = () => {
    const old = document.title; document.title = '건설기계임대차계약서_' + (cur.kind || '장비') + '_' + (F.date || today());
    try { window.print(); } catch (e) { flash('이 화면에서는 인쇄가 막혀 있습니다.', 'warn'); }
    setTimeout(() => { document.title = old; }, 800);
  };
  const acts = [el('button', { type: 'button', class: 'btn pri sm', id: 'eq-doc-print', onclick: doPrint }, '인쇄 / PDF')];
  if (!ro) {
    acts.unshift(el('button', { type: 'button', class: 'btn sm', id: 'eq-doc-edit', onclick: () => openEquipContractEditor(cur.id, F.site) }, '작성 폼으로'));
    if (basis === '월대' && rate > 0) {
      acts.push(el('button', { type: 'button', class: 'btn dark sm', id: 'eq-doc-save', onclick: async ev => {
        ev.target.disabled = true;
        const dup = (S.data.rentals || []).some(r => live(r) && r.equipment_id === cur.id && r.start_date === s0);
        if (dup) { flash('같은 장비·같은 시작일의 월대 임대차가 이미 등록되어 있습니다.', 'warn'); ev.target.disabled = false; return; }
        const res = await insertRow('equipment_rentals', { company_id: S.company.id, site_id: F.site, equipment_id: cur.id, name: eqName(cur), vendor: cur.vendor || null, monthly_rate: Math.round(rate), start_date: s0, end_date: e0 || null });
        if (!res.ok) { flash(res.message, 'bad'); ev.target.disabled = false; return; }
        flash('월대 임대차를 저장했습니다 — 현장 원가 장비비에 반영됩니다.'); closeModal(); await reloadNow();
      } }, '월대 임대차 저장'));
    }
  }
  acts.push(el('span', { class: 'ksub', style: 'align-self:center' }, ro ? '대표 · 보기 전용 — 열람·인쇄/PDF만 가능합니다' : '브라우저 인쇄 창의 대상을 PDF로 저장으로 고르면 PDF 계약서가 만들어집니다'));
  openModal('건설기계 임대차 표준계약서 · ' + eqName(cur) + (ro ? ' (보기 전용)' : ''), el('div', { class: 'col', style: 'gap:10px', id: 'eqc-preview' }, statusRow, doc, ...sigArea), acts);
  setTimeout(loadEqSigs, 60);
}
