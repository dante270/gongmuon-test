// v=20261231-4 — 시제품(app.html v4.18 · 0790969) 근로계약 원문 1:1 복원:
//   · 3섹션 표준계약서 등록/수정 폼(① 사업주(갑) ② 근로자(을) 🔍 회사 DB ③ 근로조건 + 임금 자동 계산 + 법정 조항 4개 + 교부 확인 체크) — openLaborForm
//   · 계약서보기 팝업(건설일용근로자 표준 근로계약서 전문 = contractDocHTML) + 쌍방 터치 서명·날인 패드 + 서명·날인 완료
//     + PNG 저장 / 이미지 공유 / 카톡·문자 복사 / 문자(sms:) / 공유하기 / 인쇄·PDF — openLaborDoc
//   · 서류>1 [월별 근로계약서 미리보기] 도 같은 contractDocHTML 전문을 그대로 쓴다(docs.js).
//   · 새 DB 컬럼(terms·owner_sig_path·sig_at·dist)이 아직 없어도 기존 JSONB 컬럼 안에 접어 넣어 저장한다(data.js).
import { S } from '../state.js?v=20261231-4';
import { el, dshort, today, won, num, unc, moneyInput, flash, openModal, closeModal, mfull, mlabel, monthEnd } from '../util.js?v=20261231-4';
import { isExec, siteById, siteName, workerById, signedContractOf } from '../derive.js?v=20261231-4';
import { minWageFor, WORKER_PAY_TYPES, BUCKET } from '../config.js?v=20261231-4';
import { getSignedUrl, uploadSigPng, insertLaborContractV2, updateLaborContractV2, createWorker, updateRow } from '../data.js?v=20261231-4';
import { render, reloadNow } from '../shell.js?v=20261231-4';
import { sb } from '../client.js?v=20261231-4';
import { makePad, sigViewBox, distSection, fmtNow } from './sign_dist.js?v=20261231-4';

const co = () => S.company || {};
const fH = n => String(Math.round((n || 0) * 10) / 10);
const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);
const hhmm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const siteAddr = s => String((s && (s.addr || s.address)) || '').trim();

/* 시제품 DEFAULT_TERMS 와 같은 근로조건 기본값 (근로기준법 제17조 · 고용노동부 건설일용근로자 표준근로계약서) */
export const LABOR_DEFAULT_TERMS = {
  workStart: '08:00', workEnd: '17:00', breakStart: '12:00', breakEnd: '13:00',
  workdays: '월~금 (현장 공정에 따라 조정)', holiday: '일요일 (주 15시간 이상 개근 시)',
  payMethod: '근로자 본인 명의 예금계좌 입금', payDay: '매월 10일 (전월분)',
};

/* ---------- 근로조건(terms) · 서명·배포 읽기 (새 컬럼 우선, 없으면 기존 JSONB 폴백) ---------- */
export function termsOf(c) {
  const wb = (c && c.wage_breakdown) || {};
  const t = Object.assign({}, (c && c.terms) || wb.terms || {});
  const def = {
    workStart: LABOR_DEFAULT_TERMS.workStart, workEnd: LABOR_DEFAULT_TERMS.workEnd, breakStart: LABOR_DEFAULT_TERMS.breakStart, breakEnd: LABOR_DEFAULT_TERMS.breakEnd,
    workdays: LABOR_DEFAULT_TERMS.workdays, holiday: LABOR_DEFAULT_TERMS.holiday, payMethod: LABOR_DEFAULT_TERMS.payMethod,
    payDay: (c && c.payday) || LABOR_DEFAULT_TERMS.payDay,
    startDate: c && c.contract_month ? c.contract_month + '-01' : today(),
    endDate: c && c.contract_month ? c.contract_month + '-' + monthEnd(c.contract_month) : '',
    place: '', duty: (c && c.job) || '', issued: true, issuedDate: (c && c.signed_at ? String(c.signed_at).slice(0, 10) : ''),
  };
  return Object.assign(def, t);
}
export const ownerSigPathOf = c => (c && (c.owner_sig_path || (c.employer && c.employer.owner_sig_path))) || null;
export const workerSigPathOf = c => (c && c.signature_path) || null;
export const sigAtOf = c => (c && (c.sig_at || (c.wage_breakdown && c.wage_breakdown.sig_at) || c.signed_at)) || '';
export const distOf = c => (c && (c.dist || (c.wage_breakdown && c.wage_breakdown.dist))) || null;
export const isLaborSigned = c => !!(c && (sigAtOf(c) || ownerSigPathOf(c) || workerSigPathOf(c)));

export function contractHours(t) {
  const a = hhmm(t.workStart), b = hhmm(t.workEnd), ba = hhmm(t.breakStart), bb = hhmm(t.breakEnd);
  const total = a != null && b != null && b > a ? (b - a) / 60 : 8;
  const br = ba != null && bb != null && bb > ba && (a == null || ba >= a) && (b == null || bb <= b) ? (bb - ba) / 60 : 0;
  let work = total - br; if (!(work > 0)) work = 8;
  return { total, br, work };
}

const wInfo = (c, w) => {
  const wi = (c && c.worker_info) || {};
  return {
    name: (c && c.worker_name) || wi.name || (w && w.name) || '',
    birth: wi.birth || (w && w.birth) || '', phone: wi.phone || (w && w.phone) || '', addr: wi.addr || (w && w.addr) || '',
    job: (c && c.job) || wi.job || (w && w.job) || '', org: wi.org || (w && w.org) || '', pay_type: wi.pay_type || (w && w.pay_type) || '직영',
    bank: wi.bank || (w && w.bank) || '', acct: wi.acct || (w && w.acct) || '',
  };
};
const empInfo = (c) => {
  const e = (c && c.employer) || {}, k = co();
  return { name: e.name || k.name || '', ceo_name: e.ceo_name || k.ceo_name || '', biz_no: e.biz_no || k.biz_no || '', address: e.address || k.address || '', phone: e.phone || k.phone || '' };
};

/* ---------- 배포 문구 (민감정보 제외) ---------- */
export function distText(c) {
  const t = termsOf(c), h = contractHours(t), wk = wInfo(c), e = empInfo(c);
  const signed = isLaborSigned(c);
  return [
    '[공무온] 근로계약 체결 안내',
    '회사: ' + e.name,
    '현장: ' + ((t.place || '').split(' (')[0] || siteName(c.site_id)),
    '근로자: ' + wk.name + ' (' + (c.job || wk.job || '—') + ')',
    '계약기간: ' + (t.startDate || today()) + ' ~ ' + (t.endDate || '공사 종료 시까지'),
    '소정근로시간: 1일 ' + fH(h.work) + '시간 (' + t.workStart + '~' + t.workEnd + ', 휴게 ' + t.breakStart + '~' + t.breakEnd + ')',
    '일당: ' + won(c.wage),
    '서명·날인: ' + (signed ? '완료' + (sigAtOf(c) ? ' (' + fmtAt(sigAtOf(c)) + ')' : '') : '미완료'),
    '근로계약서 사본 1부는 근로기준법 제17조 제2항에 따라 교부합니다.',
  ].join('\n');
}
const fmtAt = iso => { const d = new Date(iso); if (isNaN(d)) return String(iso).slice(0, 16).replace('T', ' '); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

/* ===================== 근로조건 계산 문구 (시제품 contractHoursNote · contractPayHTML · minWageNote 원문) ===================== */
export function contractHoursNote(t) {
  const h = contractHours(t);
  return el('span', null, '소정근로시간 1일 ', el('b', null, fH(h.work) + '시간'), ' (' + (t.workStart || '') + '~' + (t.workEnd || '') + ', 휴게 ' + (t.breakStart || '') + '~' + (t.breakEnd || '') + ' ' + fH(h.br) + '시간 제외)');
}
export function minWageNote(wage, month) {
  const mw = minWageFor(month);
  const w = +wage || 0, hourly = Math.round(w / 8);
  if (!(w >= mw.daily8)) {
    return el('span', null, el('b', null, '최저임금 미달 — 저장할 수 없습니다.'), ' ' + mw.year + '년 최저임금 ' + won(mw.hourly) + '/시(8시간 일급 ' + won(mw.daily8) + ') 미만입니다. 일당을 올려 주세요.');
  }
  return el('span', null, '최저임금 이상 — 시간급 ' + won(hourly) + ' (' + mw.year + '년 최저임금 ' + won(mw.hourly) + '의 ' + f1(hourly / mw.hourly * 100) + '%)');
}
export function contractPayHTML(t, month) {
  const mw = minWageFor(month);
  const wage = +t.wage || 0;
  if (!(wage > 0)) return el('span', { class: 'ksub' }, '일당을 입력하면 통상시급 · 기본급 · 주휴수당 · 연장 기준이 자동 계산됩니다.');
  const h = contractHours(t), dh = h.work || 8;
  const hourly = Math.round(wage / dh), weekly = Math.round(hourly * 8), ot = Math.round(hourly * 1.5), ot2 = Math.round(hourly * 2);
  return el('div', null,
    el('div', { class: 'pc-h' }, el('b', null, '임금 자동 계산'), el('span', null, mw.year + '년 최저임금 ' + won(mw.hourly) + '/시 · 8시간 ' + won(mw.daily8) + ' 기준')),
    el('div', { class: 'pc-grid' },
      el('div', null, el('span', null, '통상시급'), el('b', null, won(hourly) + '/시'), el('em', null, '일급 ' + won(wage) + ' ÷ 1일 소정근로 ' + fH(dh) + '시간')),
      el('div', null, el('span', null, '기본급 (일급)'), el('b', null, won(wage)), el('em', null, '1일 ' + fH(dh) + '시간 × 통상시급 ' + won(hourly))),
      el('div', null, el('span', null, '주휴수당 (1일분)'), el('b', null, won(weekly)), el('em', null, '1주 15시간 이상 개근 시 주휴일 1일분 = 통상시급 × 8시간 (§55)')),
      el('div', null, el('span', null, '연장근로 (×1.5)'), el('b', null, won(ot) + '/시'), el('em', null, '야간 150% · 휴일 150% · 휴일 8시간 초과 200% (' + won(ot2) + '/시) (§56)'))));
}

/* ===================== 건설일용근로자 표준 근로계약서 전문 (시제품 contractDocHTML 원문 1:1) =====================
   c: labor_contracts 행과 같은 모양(값 없으면 합리적 기본값) · site: 현장 · opts.sigCells: 서명란 자리 표시(팝업에서만) */
export function contractDocHTML(c, site, opts = {}) {
  const e = empInfo(c), wk = wInfo(c, workerById(c.worker_id));
  const t = termsOf(c);
  site = site || siteById(c.site_id) || {};
  const h = contractHours(t), dh = h.work || 8;
  const wage = Number(c.wage) || 0, hourly = Math.round(wage / dh);
  const mw = minWageFor(c.contract_month);
  const pct = f1(hourly / mw.hourly * 100);
  const weekly = Math.round(hourly * 8), ot = Math.round(hourly * 1.5), ot2 = Math.round(hourly * 2);
  const paySrc = wk.pay_type === '사무소' || wk.pay_type === '업체' ? (wk.pay_type + ' · ' + (wk.org || '')) : '직영';
  const periodTxt = (t.startDate || today()) + ' ~ ' + (t.endDate
    ? t.endDate + ' (기간의 정함이 있는 근로계약 · 일 단위 갱신' + (site && (site.end_date || site.end) === t.endDate ? ' · 현장 준공일' : '') + ')'
    : ' (현장 공사 종료 시까지 · 일 단위 갱신)');
  const issuedTxt = t.issued ? ('교부 완료 (교부일 ' + (t.issuedDate || t.contractDate || today()) + ')') : '미교부 — 서명·교부 후 확인';
  const cdate = t.contractDate || (c.signed_at ? String(c.signed_at).slice(0, 10) : today());
  const placeTxt = t.place || ((site.name || '') + ' (' + (siteAddr(site) || '주소 미입력') + ')');

  const row = (k, v, k2, v2) => el('tr', null, el('th', null, k), el('td', null, v), el('th', null, k2), el('td', null, v2));
  const row3 = (k, v) => el('tr', null, el('th', null, k), el('td', { colspan: '3' }, v));

  return el('div', { class: 'doc', id: 'doc-contract' },
    el('h3', null, '건설일용근로자 표준 근로계약서'),
    el('div', { class: 'dsub' }, '근로기준법 제17조(근로조건의 명시) · ' + e.name),
    el('table', null, el('tbody', null,
      row('사업주 상호', e.name || '—', '사업자등록번호', e.biz_no || '—'),
      row('사업주 대표자', (e.ceo_name || '—') + ' (서명 또는 인)', '사업주 연락처', e.phone || '—'),
      row3('사업주 주소', e.address || '—'),
      row('근로자 성명', (wk.name || '—') + ' (서명 또는 인)', '생년월일', wk.birth || '—'),
      row('근로자 연락처', wk.phone || '—', '직종 · 지급유형', (c.job || wk.job || '—') + ' · ' + paySrc),
      row3('근로자 주소', wk.addr || '—'),
      row3('계약기간', '근로개시일 ' + (t.startDate || today()) + ' · 계약기간 ' + periodTxt),
      row3('취업의 장소', placeTxt),
      row('종사할 업무 내용', (t.duty || c.job || wk.job || '—') + ' — 현장 작업 배정에 따른 직종·공종', '공수 기준', '1.0 기본 · 연장 1.5 · 야간 2.0'),
      row('소정근로시간', '1일 ' + fH(dh) + '시간 (' + t.workStart + '~' + t.workEnd + ')', '휴게시간', t.breakStart + '~' + t.breakEnd + ' (' + fH(h.br) + '시간, §54)'),
      row3('근로일·주휴일', '근로일: ' + t.workdays + ' · 주휴일: ' + t.holiday + ' · 4주 평균 1주 15시간 미만은 §55·§60 미적용(§18③)'),
      row3('임금 (일급)', [el('b', null, (c.job || wk.job || '') + ' ' + won(wage)), ' · 통상시급 ' + won(hourly) + ' (' + mw.year + '년 최저임금 ' + won(mw.hourly) + '/시의 ' + pct + '%)']),
      row3('임금 구성항목', '기본급(일급 ' + won(wage) + ' = 1일 ' + fH(dh) + '시간 × 통상시급 ' + won(hourly) + ') · 제수당: 연장·야간·휴일 가산(§56: 연장 150% ' + won(ot) + '/시 · 휴일 8시간 초과 200% ' + won(ot2) + '/시) · 주휴수당 별도(1주 15시간 이상 개근 시 1일분 ' + won(weekly) + ', §55)'),
      row3('계산·지급방법', '계산: 일급 × 공수(1.0공수 = 1일 ' + fH(dh) + '시간) · 지급방법: ' + t.payMethod),
      row3('임금 지급일', t.payDay + ', 휴일이면 전날 지급 · 임금명세서(§48) 서면/전자 교부 · 4대보험·소득세는 법정 요율로 원천징수'),
      row3('제4조 (직종별 단가표)', '현장 작업 배정에 따라 타 직종 업무를 수행한 날에는 사전 고지된 직종별 단가표에 따라 당일 일당을 적용한다. (별첨 직종별 단가표 · 당일 변경은 「당일 단가 변경 확인서」로 확인)'),
      row3('가산·휴일', '연장 150% · 야간(22:00~06:00) 150% · 휴일 150%(8시간 초과 200%) — §56, 상시 5인 미만 사업장은 가산 제외'),
      row3('연차유급휴가', '근로기준법 제60조에 따라 부여 — 1년간 80% 이상 출근 시 15일 · 1년 미만은 1개월 개근 시 1일 · 일용근로자도 계속근로(고용관계 존속) 시 부여'),
      row3('사회보험', '4대보험(고용·산재·국민연금·건강보험) 가입 원칙 · 일용근로자 월 8일 이상 출역(또는 월 노무비 220만 원 이상) 시 국민연금·건강보험 직장가입'),
      row3('계약서 사본 교부', '사업주는 근로계약 체결과 동시에 본 계약서 사본 1부를 근로자의 교부 요구와 관계없이 근로자에게 교부함(근로기준법 제17조 제2항) · 교부 확인: ' + issuedTxt + ' · 근로자 서명 ____________'),
      row3('그 밖의 사항', '이 계약에 정함이 없는 사항은 근로기준법 등 근로관계법령에 따름 · 사업주와 근로자는 근로계약을 성실히 이행함'))),
    el('table', { style: 'margin-top:8px' }, el('tbody', null,
      el('tr', null,
        el('th', null, '사업주 (사용자)'), el('td', null, e.name + ' 대표 ' + (e.ceo_name || ''), ' ', el('b', null, '(서명 또는 인)'), opts.sigCells ? el('div', { id: 'lc-owner-sig-cell' }) : null),
        el('th', null, '근로자'), el('td', null, el('b', null, (wk.name || '') + ' (서명 또는 인)'), opts.sigCells ? el('div', { id: 'lc-worker-sig-cell' }) : null)),
      el('tr', null, el('th', null, '계약일'), el('td', null, cdate), el('th', null, '계약서 사본 교부 확인'), el('td', null, issuedTxt)))),
    el('p', null, '위 근로조건을 확인하고 근로계약을 체결하며, 법에서 정한 근로계약서(근로기준법 제17조) 사본 1부를 교부받았습니다. · 근로자 (서명) ' + (wk.name || '') + ' · 사업주 (서명 또는 인) ' + e.name + ' 대표 ' + (e.ceo_name || '')));
}

/* ===================== 계약서보기 팝업 (전문 + 서명 패드 + 배포) ===================== */
export function openLaborDoc(contractOrId, opts = {}) {
  if (!contractOrId) return;
  const ro = isExec();
  const find = () => (S.data.laborContracts || []).find(x => x.id === (typeof contractOrId === 'string' ? contractOrId : contractOrId.id)) || null;
  const c = (typeof contractOrId === 'string' ? find() : find()) || (typeof contractOrId === 'string' ? null : contractOrId);
  if (!c) { flash('계약서를 찾지 못했습니다.', 'bad'); return; }
  const site = siteById(c.site_id) || {}, t = termsOf(c), wk = wInfo(c, workerById(c.worker_id));
  const signedNow = isLaborSigned(c);
  const ownerPath = ownerSigPathOf(c), workerPath = workerSigPathOf(c);
  const sigAtTxt = sigAtOf(c) ? fmtAt(sigAtOf(c)) : '';

  const docWrap = el('div', { id: 'doc-contract-wrap', style: 'margin-top:12px' }, contractDocHTML(c, site, { sigCells: true }));

  /* 서명 이미지 불러오기 */
  async function loadSigs() {
    const oBox = docWrap.querySelector('#lc-owner-sig-cell'), wBox = docWrap.querySelector('#lc-worker-sig-cell');
    for (const [path, box, label] of [[ownerPath, oBox, '사업주'], [workerPath, wBox, '근로자']]) {
      if (!path || !box) continue;
      try { const u = await getSignedUrl(BUCKET.signatures, path); if (u) { box.replaceChildren(sigViewBox(u, sigAtTxt, label) || ''); if (label === '사업주' && pads.owner) pads.owner.load(u); if (label === '근로자' && pads.worker) pads.worker.load(u); } } catch (e) { /* */ }
    }
  }

  const statusRow = el('div', { class: 'sigstatus', id: 'sigStatus' },
    signedNow
      ? [el('span', { class: 'chip ok', id: 'sigStatusChip' }, '서명·날인 완료'), el('span', { class: 'ksub', id: 'sigStatusAt' }, (sigAtTxt ? sigAtTxt + ' 저장' : '서명 일시 미기록') + ((ownerPath ? ' · 사업주(갑)' : '') + (workerPath ? (ownerPath ? ' · ' : ' · ') + '근로자(을)' : '')) + ' 서명 이미지')]
      : [el('span', { class: 'chip warn', id: 'sigStatusChip' }, '미서명'), el('span', { class: 'ksub', id: 'sigStatusAt' }, ro ? '아직 서명·날인이 저장되지 않았습니다.' : '아래 서명 패드에서 사업주(갑)·근로자(을) 서명·날인을 받아 [서명·날인 저장]을 누르세요.')]);

  const e = empInfo(c);
  const pads = { owner: null, worker: null };
  const sigArea = [];
  if (!ro && !opts.readOnly) {
    const pOwner = makePad({ id: 'sigPad-owner', label: '사업주 (갑)', sub: e.name + ' 대표 ' + (e.ceo_name || ''), hasSaved: !!ownerPath });
    const pWorker = makePad({ id: 'sigPad-worker', label: '근로자 (을)', sub: wk.name, hasSaved: !!workerPath });
    pads.owner = pOwner; pads.worker = pWorker;
    const saveNote = el('span', { class: 'ksub', id: 'sigSaveNote' }, '저장하면 계약서 서명란에 서명 이미지가 들어가고 상태가 「서명·날인 완료」로 바뀝니다.');
    const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'btn-sig-save', onclick: async () => {
      const ch = [];
      for (const who of ['owner', 'worker']) {
        const p = pads[who]; if (!p || !p.isDirty()) continue;
        ch.push({ who, img: p.ink() ? p.dataURL() : null });
      }
      if (!ch.length) { flash('새로 그린 서명이 없습니다 — 저장된 서명·날인을 그대로 유지합니다.', 'ok'); return; }
      saveBtn.disabled = true; saveBtn.textContent = '저장 중…';
      let ownerPath2 = ownerPath, workerPath2 = workerPath;
      for (const x of ch) {
        if (x.img) {
          const up = await uploadSigPng(S.company.id, c.site_id, (c.worker_id || 'w') + (x.who === 'owner' ? '_owner' : ''), c.contract_month, x.img);
          if (!up.ok) { flash('서명 이미지를 저장하지 못했습니다: ' + up.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
          if (x.who === 'owner') ownerPath2 = up.path; else workerPath2 = up.path;
        } else if (x.who === 'owner') ownerPath2 = null; else workerPath2 = null;
      }
      const atStr = fmtNow(), atIso = new Date().toISOString();
      const patch = { signature_path: workerPath2 || c.signature_path || null, signed_at: atIso };
      const res = await updateLaborContractV2(c, patch, { owner_sig_path: ownerPath2, sig_at: atStr, terms: termsOf(c) });
      if (!res.ok) { flash(res.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '서명·날인 저장'; return; }
      await reloadNow();
      const upd = (S.data.laborContracts || []).find(x => x.id === c.id);
      closeModal();
      flash('서명·날인 저장 완료 — 계약서 서명란에 서명 이미지가 표시되고 「서명·날인 완료」로 표시됩니다.', 'ok');
      if (upd) setTimeout(() => openLaborDoc(upd), 80);
    } }, '서명·날인 저장');
    sigArea.push(el('div', { class: 'sigsec noprint', id: 'sigsec' },
      el('div', { class: 'sigsec-h' }, el('b', null, '스마트폰 전자 서명·날인'), el('span', null, '계약서 서명란에 사업주(갑)·근로자(을)가 직접 서명합니다. 터치 또는 마우스로 이름을 쓰고 [서명·날인 저장]을 누르세요.')),
      el('div', { class: 'sigpads' }, pOwner.wrap, pWorker.wrap),
      el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, saveBtn, saveNote)));
    sigArea.push(distSection({
      idPrefix: 'lc-dist', docId: 'doc-contract', getText: () => distText(c), getPhone: () => wk.phone, getTitle: () => '근로계약 안내 · ' + wk.name,
      getFileName: () => '근로계약서_' + wk.name + '_' + c.contract_month,
      onRecord: async rec => { const old = distOf(c) || { hist: [] }; const hist = (old.hist || []).concat([{ at: rec.at, method: rec.method }]).slice(-10); const dist = { at: rec.at, method: rec.method, hist }; c.dist = dist; await updateLaborContractV2(c, {}, { dist }); },
    }));
  }

  const doPrint = () => {
    const old = document.title; document.title = '근로계약서_' + wk.name + '_' + c.contract_month;
    try { window.print(); } catch (err) { flash('이 화면에서는 인쇄가 막혀 있습니다.', 'warn'); }
    setTimeout(() => { document.title = old; }, 800);
  };
  const actions = [el('button', { type: 'button', class: 'btn', id: 'lc-print', onclick: doPrint }, '인쇄 / PDF')];

  const body = el('div', { class: 'col', id: 'lc-doc-modal-body' }, statusRow, docWrap, ...sigArea,
    ro ? el('div', { class: 'ksub noprint' }, '대표 · 보기 전용 — 열람·인쇄/PDF만 가능합니다.') : null);

  openModal((wk.name || '근로자') + ' · ' + mlabel(c.contract_month) + ' 근로계약서 · ' + siteName(c.site_id) + (ro ? ' (보기 전용)' : ''), body, actions);
  setTimeout(loadSigs, 60);
  return c;
}

/* ===================== 3섹션 표준계약서 등록/수정 폼 (시제품 regWorker 모달 원문 1:1) ===================== */
export function openLaborForm({ siteId, month, worker = null, contract = null, prefill = '' } = {}) {
  if (isExec()) return;
  const sites = S.data.sites.filter(s => s.status !== '준공' || s.id === siteId);
  const defSite = siteId || (worker && worker.site_id) || (contract && contract.site_id) || (sites[0] && sites[0].id) || '';
  const mm = month || (contract && contract.contract_month) || today().slice(0, 7);
  const site0 = siteById(defSite) || {};
  const k = co();
  const editing = !!contract;
  const t0 = contract ? termsOf(contract) : null;
  const wi = contract ? wInfo(contract, worker) : wInfo(null, worker);
  const mw = minWageFor(mm);

  /* ① 사업주 (갑) — 회사 정보 자동 입력, 수정하면 저장 시 회사 정보(사업주)에 반영 */
  const f = {
    cName: el('input', { class: 'minp', type: 'text', id: 'cName', value: k.name || '', placeholder: '예: ○○건설(주)', 'data-field': 'cName' }),
    cBizNo: el('input', { class: 'minp', type: 'text', id: 'cBizNo', value: k.biz_no || '', placeholder: '000-00-00000', 'data-field': 'cBizNo' }),
    cCeo: el('input', { class: 'minp', type: 'text', id: 'cCeo', value: k.ceo_name || '', placeholder: '대표자 성명', 'data-field': 'cCeo' }),
    cPhone: el('input', { class: 'minp', type: 'text', id: 'cPhone', value: k.phone || '', placeholder: '051-000-0000', 'data-field': 'cPhone' }),
    cAddr: el('input', { class: 'minp', type: 'text', id: 'cAddr', value: k.address || '', placeholder: '사업장 주소', 'data-field': 'cAddr' }),
  };
  /* ② 근로자 (을) */
  f.wName = el('input', { class: 'minp', type: 'text', id: 'wName', value: prefill && !worker ? prefill : wi.name, placeholder: '예: 김하루', 'data-field': 'name' });
  f.wBirth = el('input', { class: 'minp', type: 'date', id: 'wBirth', value: wi.birth || '', 'data-field': 'birth' });
  f.wPhone = el('input', { class: 'minp', type: 'text', id: 'wPhone', value: wi.phone || '', placeholder: '010-0000-0000', 'data-field': 'phone' });
  f.wJob = el('input', { class: 'minp', type: 'text', id: 'wJob', value: wi.job || '', placeholder: '예: 형틀목공', 'data-field': 'job' });
  f.wAddr = el('input', { class: 'minp', type: 'text', id: 'wAddr', value: wi.addr || '', placeholder: '예: 부산광역시 ○○구 ○○로 00', 'data-field': 'addr' });
  f.wPay = el('select', { class: 'minp', id: 'wPay', 'data-field': 'payType' }, WORKER_PAY_TYPES.map(p => el('option', { selected: p === (wi.pay_type || '직영') }, p)));
  f.wOrg = el('input', { class: 'minp', type: 'text', id: 'wOrg', value: wi.org || '', placeholder: '예: A인력', 'data-field': 'org' });
  f.wWage = el('input', { class: 'minp', type: 'number', id: 'wWage', inputmode: 'numeric', step: '1000', min: '0', value: (contract ? Number(contract.wage) : Number(worker && worker.wage)) ? String(contract ? contract.wage : worker.wage) : '', placeholder: '예: 250000', 'data-field': 'wage' });
  if (worker) f.wName.readOnly = true;
  /* ③ 근로조건 */
  f.start = el('input', { class: 'minp', type: 'date', id: 'wStartDate', value: (t0 && t0.startDate) || today(), 'data-field': 'startDate' });
  f.end = el('input', { class: 'minp', type: 'date', id: 'wEndDate', value: (t0 && t0.endDate) || (site0.end_date || site0.end || ''), 'data-field': 'endDate' });
  f.place = el('input', { class: 'minp', type: 'text', id: 'wPlace', value: (t0 && t0.place) || ((site0.name || '') + (siteAddr(site0) ? ' (' + siteAddr(site0) + ')' : '')), 'data-field': 'place' });
  f.duty = el('input', { class: 'minp', type: 'text', id: 'wDuty', value: (t0 && t0.duty) || wi.job || '', placeholder: '예: 형틀목공 — 현장 작업 배정에 따른 직종·공종', 'data-field': 'duty' });
  f.workStart = el('input', { class: 'minp', type: 'time', id: 'wWorkStart', value: (t0 && t0.workStart) || LABOR_DEFAULT_TERMS.workStart, 'data-field': 'workStart' });
  f.workEnd = el('input', { class: 'minp', type: 'time', id: 'wWorkEnd', value: (t0 && t0.workEnd) || LABOR_DEFAULT_TERMS.workEnd, 'data-field': 'workEnd' });
  f.breakStart = el('input', { class: 'minp', type: 'time', id: 'wBreakStart', value: (t0 && t0.breakStart) || LABOR_DEFAULT_TERMS.breakStart, 'data-field': 'breakStart' });
  f.breakEnd = el('input', { class: 'minp', type: 'time', id: 'wBreakEnd', value: (t0 && t0.breakEnd) || LABOR_DEFAULT_TERMS.breakEnd, 'data-field': 'breakEnd' });
  f.workdays = el('input', { class: 'minp', type: 'text', id: 'wWorkdays', value: (t0 && t0.workdays) || LABOR_DEFAULT_TERMS.workdays, 'data-field': 'workdays' });
  f.holiday = el('input', { class: 'minp', type: 'text', id: 'wHoliday', value: (t0 && t0.holiday) || LABOR_DEFAULT_TERMS.holiday, 'data-field': 'holiday' });
  f.payMethod = el('input', { class: 'minp', type: 'text', id: 'wPayMethod', value: (t0 && t0.payMethod) || LABOR_DEFAULT_TERMS.payMethod, 'data-field': 'payMethod' });
  f.payDay = el('input', { class: 'minp', type: 'text', id: 'wPayDay', value: (t0 && t0.payDay) || LABOR_DEFAULT_TERMS.payDay, 'data-field': 'payDay' });
  f.issued = el('input', { type: 'checkbox', id: 'wIssued', checked: t0 ? !!t0.issued : true, 'data-field': 'issued' });

  const curTerms = () => ({
    startDate: f.start.value, endDate: f.end.value, place: f.place.value.trim(), duty: f.duty.value.trim(),
    workStart: f.workStart.value, workEnd: f.workEnd.value, breakStart: f.breakStart.value, breakEnd: f.breakEnd.value,
    workdays: f.workdays.value.trim(), holiday: f.holiday.value.trim(), payMethod: f.payMethod.value.trim(), payDay: f.payDay.value.trim(),
    issued: !!f.issued.checked, issuedDate: f.issued.checked ? today() : '', contractDate: today(), wage: f.wWage.value,
  });
  const periodNote = el('div', { class: 'ksub', id: 'regwPeriod' });
  const hoursNote = el('div', { class: 'ksub', id: 'regwHours' });
  const payBox = el('div', { class: 'paycalc', id: 'regwPay' });
  const mwNote = el('div', { class: 'note bad', id: 'mMinwage-w' });
  const refreshPay = () => {
    const t = curTerms();
    periodNote.replaceChildren('계약기간: ', el('b', null, (t.startDate || today()) + ' ~ ' + (t.endDate ? t.endDate : '공사 종료 시까지')), ' · 종료일을 비우면 「현장 공사 종료 시까지」로 기재됩니다.');
    hoursNote.replaceChildren(contractHoursNote(t));
    payBox.replaceChildren(contractPayHTML(t, mm));
    mwNote.className = 'note ' + ((+f.wWage.value || 0) >= mw.daily8 ? 'ok' : 'bad');
    mwNote.replaceChildren(minWageNote(f.wWage.value, mm));
    const ok = (+f.wWage.value || 0) >= mw.daily8;
    if (submit) submit.disabled = !ok;
  };

  /* ② 근로자 — 🔍 회사 DB 검색 패널 (성명 옆 🔍 버튼으로 열고 닫는다) */
  let dbOpen = false;
  const dbRes = el('div', { class: 'regdb-list', id: 'regwDbRes' });
  const dbQ = el('input', { type: 'search', id: 'regwDbQ', placeholder: '성명·직종·소속·연락처 검색 (예: 박정우 · 형틀목공 · A인력)', 'aria-label': '회사 DB 근로자 검색', autocomplete: 'off', oninput: e => drawDb(e.target.value) });
  const dbClear = el('button', { type: 'button', class: 'btn sm', id: 'btn-regw-db-clear', hidden: true, onclick: () => { dbQ.value = ''; dbClear.hidden = true; drawDb(''); } }, '지우기');
  const dbPanel = el('div', { class: 'regdb', id: 'regw-dbpanel', hidden: true },
    el('div', { class: 'regdb-h' }, el('span', null, el('b', null, '회사 DB 근로자 검색'), ' · 성명·직종·소속·연락처·생년월일·주소로 검색 — 선택하면 성명·생년월일·연락처·주소·직종·지급유형·소속·일당이 자동으로 채워집니다')),
    el('div', { class: 'dbsearch' }, dbQ, dbClear, el('button', { type: 'button', class: 'btn sm', id: 'btn-regw-db-close', onclick: () => { dbOpen = false; dbPanel.hidden = true; dbBtn.setAttribute('aria-expanded', 'false'); } }, '접기')),
    dbRes);
  let picked = worker || null;
  const nrm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  const dig = s => String(s || '').replace(/\D/g, '');
  function pick(w) {
    picked = w;
    f.wName.value = w.name || ''; f.wName.readOnly = true;
    f.wBirth.value = w.birth || ''; f.wPhone.value = w.phone || ''; f.wAddr.value = w.addr || '';
    f.wJob.value = w.job || ''; f.wPay.value = w.pay_type || '직영'; f.wOrg.value = w.org || '';
    if (w.wage) f.wWage.value = String(w.wage);
    if (!f.duty.value.trim() || f.duty.value === (worker && worker.job)) f.duty.value = w.job || '';
    dbOpen = false; dbPanel.hidden = true; dbBtn.setAttribute('aria-expanded', 'false');
    const pickedNote = document.getElementById('regwPicked');
    if (pickedNote) { pickedNote.hidden = false; pickedNote.replaceChildren('회사 DB에서 ', el('b', null, w.name), ' 정보를 불러왔습니다. 바뀐 항목만 수정하고 저장하세요.'); }
    refreshPay();
    flash(w.name + ' 님의 회사 DB 정보(성명·생년월일·연락처·주소·직종·지급유형·소속·일당)를 불러왔습니다.', 'ok');
  }
  function drawDb(raw) {
    const q = nrm(raw);
    if (dbClear) dbClear.hidden = !(dbQ.value || '').trim();
    const all = (S.data.workers || []).filter(w => w.active !== false);
    const list = all.filter(w => !q || nrm([w.name, w.job, w.org, w.pay_type, w.phone, w.birth, w.addr].join(' ')).includes(q) || (dig(q).length >= 2 && (dig(w.phone).includes(dig(q)) || dig(w.birth).includes(dig(q)))));
    if (!list.length) {
      dbRes.replaceChildren(el('div', { class: 'empty', id: 'regwDbEmpty' }, q ? '회사 DB에서 “' + raw + '”와 맞는 근로자가 없습니다. 검색어를 바꾸거나, 입력한 이름 그대로 신규 근로자로 등록하세요.' : '회사 DB에 등록된 근로자가 없습니다. 입력한 이름 그대로 신규로 등록하세요.'));
      return;
    }
    dbRes.replaceChildren(
      el('div', { class: 'regdb-h' }, el('span', null, el('b', null, '회사 DB 검색 결과 ' + list.length + '명'), ' · ' + (q ? '“' + raw + '”' : '전체') + ' — [선택] 시 성명·생년월일·연락처·주소·직종·지급유형·소속·일당 자동 채움')),
      ...list.slice(0, 20).map(w => el('div', { class: 'dbitem', 'data-wid': w.id },
        el('div', { class: 'dbmain' }, el('b', null, w.name + ' ', el('span', { class: 'chip' }, w.job || '—'), w.site_id === defSite ? ' ' : null, w.site_id === defSite ? el('span', { class: 'chip ok' }, '이 현장 명부') : null),
          el('span', null, [(w.job || '') + ' · ' + won(w.wage), w.pay_type === '직영' ? '직영' : (w.pay_type + ' · ' + (w.org || '')), w.phone || '', w.birth ? ('생년 ' + w.birth) : '', w.addr || ''].filter(Boolean).join(' · '))),
        el('div', { class: 'dbact' }, el('button', { type: 'button', class: 'btn pri sm', id: 'regw-pick-' + w.id, 'data-act': 'regWorkerDbPick', onclick: () => pick(w) }, '선택')))));
  }
  const dbBtn = el('button', { type: 'button', class: 'btn sm dbicon', id: 'btn-regw-db', 'aria-label': '회사 DB 검색', title: 'DB 검색', 'aria-expanded': 'false', 'aria-controls': 'regw-dbpanel', onclick: () => { dbOpen = !dbOpen; dbPanel.hidden = !dbOpen; dbBtn.setAttribute('aria-expanded', String(dbOpen)); if (dbOpen) { drawDb(dbQ.value); setTimeout(() => dbQ.focus(), 30); } } }, '🔍');

  const body = el('div', { class: 'cform', id: 'lrf-body' },
    el('div', { class: 'ksub', style: 'margin-bottom:6px' }, '근로기준법 제17조(근로조건의 명시) · 등록 → 출역 명부 → 계약서 교부'),
    el('div', { class: 'csec', id: 'csec-owner' },
      el('div', { class: 'csec-h' }, el('i', null, '1'), el('b', null, '사업주 (갑)'), el('span', null, '회사 정보가 자동 입력됩니다 · 수정하고 저장하면 회사 정보(사업주)에 반영되어 다음 계약부터 자동 입력됩니다')),
      el('div', { class: 'mgrid' }, el('label', null, '상호', f.cName), el('label', null, '사업자등록번호', f.cBizNo)),
      el('div', { class: 'mgrid' }, el('label', null, '대표자', f.cCeo), el('label', null, '전화번호', f.cPhone)),
      el('label', { class: 'mcol' }, '사업장 주소', f.cAddr)),
    el('div', { class: 'csec', id: 'csec-worker' },
      el('div', { class: 'csec-h' }, el('i', null, '2'), el('b', null, '근로자 (을)'), el('span', null, '성명 옆 🔍 로 회사 DB를 불러오면 보유 정보(성명·생년월일·연락처·주소·직종·지급유형·소속·일당)가 자동 입력됩니다')),
      el('div', { class: 'mgrid' },
        el('div', { class: 'mlab' }, el('label', { for: 'wName' }, '성명'), el('div', { class: 'namefind' }, f.wName, dbBtn)),
        el('label', null, '생년월일', f.wBirth)),
      el('div', { class: 'mgrid' }, el('label', null, '연락처', f.wPhone), el('label', null, '직종', f.wJob)),
      el('label', { class: 'mcol' }, '주소', f.wAddr),
      el('div', { class: 'mgrid' }, el('label', null, '지급유형', f.wPay), el('label', null, '소속 (직영이면 비움)', f.wOrg)),
      el('label', { class: 'mcol' }, '일당 (원)', f.wWage),
      dbPanel,
      el('div', { class: 'note ok', id: 'regwPicked', hidden: true }),
      mwNote),
    el('div', { class: 'csec', id: 'csec-terms' },
      el('div', { class: 'csec-h' }, el('i', null, '3'), el('b', null, '근로조건 (근로기준법 제17조 · 건설일용근로자 표준근로계약서)'), el('span', null, '저장하면 입력한 사업주·근로자·근로조건 값 그대로 계약서 전문이 열립니다')),
      el('div', { class: 'mgrid' }, el('label', null, '근로개시일', f.start), el('label', null, '계약 종료일 (기본: 현장 준공일)', f.end)),
      periodNote,
      el('label', { class: 'mcol' }, '취업의 장소 (현재 현장명·주소 자동 입력)', f.place),
      el('label', { class: 'mcol' }, '종사할 업무 내용 (직종·공종 자동 연동 · 수정 가능)', f.duty),
      el('div', { class: 'mgrid' }, el('label', null, '소정근로 시작', f.workStart), el('label', null, '소정근로 종료', f.workEnd), el('label', null, '휴게 시작', f.breakStart), el('label', null, '휴게 종료', f.breakEnd)),
      hoursNote,
      el('div', { class: 'mgrid' }, el('label', null, '근로일', f.workdays), el('label', null, '주휴일', f.holiday)),
      payBox,
      el('div', { class: 'mgrid' }, el('label', null, '지급방법', f.payMethod), el('label', null, '지급일', f.payDay)),
      el('div', { class: 'clause' }, el('b', null, '임금명세서 (근로기준법 §48)'), el('span', null, '임금을 지급할 때 임금의 산정 기준시간·임금 구성항목·공제 내역을 적은 임금명세서를 서면 또는 전자적으로 교부합니다.')),
      el('div', { class: 'clause' }, el('b', null, '연차유급휴가 (근로기준법 제60조)'), el('span', null, '1년간 80% 이상 출근 시 15일 · 1년 미만은 1개월 개근 시 1일 · 일용근로자도 계속근로(고용관계 존속) 시 부여')),
      el('div', { class: 'clause' }, el('b', null, '사회보험'), el('span', null, '4대보험(고용·산재·국민연금·건강보험) 가입 원칙 · 일용근로자 월 8일 이상 출역(또는 월 노무비 220만 원 이상) 시 국민연금·건강보험 직장가입')),
      el('div', { class: 'clause' }, el('b', null, '가산·휴일 (근로기준법 §56)'), el('span', null, '연장 150% · 야간(22:00~06:00) 150% · 휴일 150%(8시간 초과 200%) — 상시 5인 미만 사업장은 가산 제외')),
      el('label', { class: 'dbw-chk' }, f.issued, el('span', null, '근로계약 체결과 동시에 이 계약서 사본 1부를 근로자에게 교부했습니다 — ', el('b', null, '계약서 교부 확인 (근로기준법 제17조 제2항)')))));

  /* 실시간 계산 */
  const watch = [f.wWage, f.workStart, f.workEnd, f.breakStart, f.breakEnd, f.start, f.end];
  watch.forEach(i => { i.addEventListener('input', refreshPay); i.addEventListener('change', refreshPay); });
  f.wJob.addEventListener('input', () => { if (!f.duty.value.trim()) f.duty.value = f.wJob.value; });

  const submit = el('button', { type: 'button', class: 'btn pri', id: 'btn-save-worker' }, '저장하고 근로계약서 보기');
  submit.addEventListener('click', async () => {
    if (!f.wName.value.trim() || !f.wJob.value.trim()) { flash('성명과 직종을 입력해 주세요.', 'bad'); return; }
    const wage = Math.round(unc(f.wWage.value));
    if (!(wage >= mw.daily8)) { flash('최저임금 미달 일당은 등록할 수 없습니다.', 'bad'); return; }
    if (!f.cName.value.trim() || !f.cBizNo.value.trim() || !f.cCeo.value.trim() || !f.cAddr.value.trim() || !f.cPhone.value.trim()) { flash('사업주(갑) 정보 — 상호·사업자등록번호·대표자·사업장 주소·전화번호를 입력해 주세요.', 'bad'); return; }
    if (!f.start.value) { flash('근로개시일을 입력해 주세요.', 'bad'); return; }
    if (f.end.value && f.end.value < f.start.value) { flash('계약 종료일은 근로개시일보다 뒤여야 합니다.', 'bad'); return; }
    if (!f.place.value.trim()) { flash('취업의 장소를 입력해 주세요.', 'bad'); return; }
    submit.disabled = true; submit.textContent = '저장 중…';
    const fail = msg => { submit.disabled = false; submit.textContent = '저장하고 근로계약서 보기'; flash(msg, 'bad'); };

    /* 사업주(갑) 정보 변경 → 회사 정보(companies) 반영 */
    const cNew = { name: f.cName.value.trim(), biz_no: f.cBizNo.value.trim(), ceo_name: f.cCeo.value.trim(), address: f.cAddr.value.trim(), phone: f.cPhone.value.trim() };
    if (cNew.name !== (k.name || '') || cNew.biz_no !== (k.biz_no || '') || cNew.ceo_name !== (k.ceo_name || '') || cNew.address !== (k.address || '') || cNew.phone !== (k.phone || '')) {
      try { await sb.from('companies').update(cNew).eq('id', S.company.id).select('id'); } catch (e) { /* */ }
      S.company = Object.assign({}, S.company, cNew);
    }
    const pt = f.wPay.value || '직영';
    const workerFields = { name: f.wName.value.trim(), job: f.wJob.value.trim(), pay_type: pt, org: pt === '직영' ? '직영' : (f.wOrg.value.trim() || pt), wage };
    let wid = picked ? picked.id : (worker ? worker.id : null);
    if (!wid) {
      const cr = await createWorker(Object.assign({ company_id: S.company.id, site_id: defSite, phone: f.wPhone.value.trim() || null, birth: f.wBirth.value || null }, workerFields));
      if (!cr.ok) { fail('근로자를 등록하지 못했습니다: ' + cr.message); return; }
      wid = cr.id;
      await reloadNow();
      const nw = (S.data.workers || []).find(w => w.id === wid);
      if (nw) { try { await sb.from('worker_private').update({ birth: f.wBirth.value || null, phone: f.wPhone.value.trim() || null, addr: f.wAddr.value.trim() || null }).eq('worker_id', wid); } catch (e) { /* */ } }
    } else {
      const r = await updateRow('workers', wid, workerFields);
      if (!r.ok) { fail(r.message); return; }
      try { await sb.from('worker_private').update({ birth: f.wBirth.value || null, phone: f.wPhone.value.trim() || null, addr: f.wAddr.value.trim() || null }).eq('worker_id', wid); } catch (e) { /* */ }
      await reloadNow();
    }
    const t = curTerms();
    const terms = {
      workStart: t.workStart || LABOR_DEFAULT_TERMS.workStart, workEnd: t.workEnd || LABOR_DEFAULT_TERMS.workEnd, breakStart: t.breakStart || LABOR_DEFAULT_TERMS.breakStart, breakEnd: t.breakEnd || LABOR_DEFAULT_TERMS.breakEnd,
      workdays: t.workdays, holiday: t.holiday, payMethod: t.payMethod, payDay: t.payDay,
      startDate: t.startDate, endDate: t.endDate || '', place: t.place, duty: t.duty || workerFields.job,
      issued: !!t.issued, issuedDate: t.issued ? today() : '', contractDate: today(),
    };
    const hrs = contractHours(terms).work || 8;
    const hourly = Math.round(wage / hrs);
    const payload = {
      company_id: S.company.id, site_id: defSite, worker_id: wid, worker_name: workerFields.name, job: workerFields.job, contract_month: mm, wage,
      weekly_pay: null, hours: terms.workStart + '~' + terms.workEnd + ' (휴게 ' + terms.breakStart + '~' + terms.breakEnd + ' ' + fH(contractHours(terms).br) + '시간)',
      payday: terms.payDay, method: editing ? (contract.method || '대면 서명') : '대면 서명',
      delivery: editing ? (contract.delivery || null) : null, delivery_at: editing ? (contract.delivery_at || null) : null,
      signed_at: editing ? (contract.signed_at || null) : null,
      employer: { name: cNew.name, ceo_name: cNew.ceo_name, biz_no: cNew.biz_no, address: cNew.address, phone: cNew.phone },
      worker_info: { name: workerFields.name, job: workerFields.job, org: workerFields.org, pay_type: pt, birth: f.wBirth.value || null, phone: f.wPhone.value.trim() || null, addr: f.wAddr.value.trim() || null, bank: (picked && picked.bank) || (worker && worker.bank) || null, acct: (picked && picked.acct) || (worker && worker.acct) || null, holder: (picked && picked.holder) || null },
      wage_breakdown: { daily_wage: wage, daily_hours: hrs, weekly_included: false, hourly_ordinary: hourly, base_pay: wage, weekly_allowance: 0, weekly_separate: hourly * hrs, min_wage_hourly: mw.hourly, min_wage_pct: Math.round(hourly / mw.hourly * 1000) / 10, terms },
      min_wage_hourly: mw.hourly, min_wage_ok: true, terms_version: '2026-12-31',
    };
    let res;
    if (editing) res = await updateLaborContractV2(contract, Object.assign({}, payload, { worker_id: contract.worker_id }), { terms });
    else res = await insertLaborContractV2(payload, { terms });
    if (!res.ok) { fail(res.message); return; }
    await reloadNow();
    closeModal();
    flash(workerFields.name + (editing ? ' 근로계약 갱신 — ' : ' 등록 완료 — ') + '근로계약서(근로기준법 제17조)를 확인하세요.', 'ok');
    const saved = (S.data.laborContracts || []).find(x => x.id === (editing ? contract.id : res.id));
    render();
    if (saved) setTimeout(() => openLaborDoc(saved), 80);
  });

  refreshPay();
  openModal((editing ? '근로계약서 수정' : '근로자 등록') + ' · 건설일용근로자 표준근로계약서 — ' + (site0.name || siteName(defSite)), body,
    [el('button', { type: 'button', class: 'btn', id: 'lrf-cancel', onclick: closeModal }, '취소'), submit]);
  drawDb('');
}

export { siteAddr };
