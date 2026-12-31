// v=20261231-3 — 시제품(app.html v4.18) 근로계약 이식:
//   · 3섹션 표준계약서 등록/수정 폼(① 사업주 자동 ② 근로자 🔍 DB 검색 자동 채움 ③ 근무조건) — openLaborForm
//   · 계약서보기 팝업(건설일용근로자 표준 근로계약서) + 쌍방 터치 서명·날인 패드(사업주(갑)·근로자(을)) + 서명·날인 완료
//     + PNG 이미지 저장 / 이미지 공유(navigator.share) / 카톡·문자 복사 / 문자(sms:) / 인쇄·PDF — openLaborDoc
//   · 새 DB 컬럼(terms·owner_sig_path·sig_at·dist)이 아직 없어도 기존 JSONB 컬럼 안에 접어 넣어 저장한다(data.js).
import { S } from '../state.js?v=20261231-3';
import { el, dshort, today, won, num, unc, moneyInput, flash, openModal, closeModal, mfull, mlabel, monthEnd, fg } from '../util.js?v=20261231-3';
import { isExec, siteById, siteName, workerById, signedContractOf, otherSiteSignedContract, roleLabel } from '../derive.js?v=20261231-3';
import { minWageFor, WORKER_PAY_TYPES, BUCKET } from '../config.js?v=20261231-3';
import { getSignedUrl, uploadSigPng, insertLaborContractV2, updateLaborContractV2, createWorker } from '../data.js?v=20261231-3';
import { render, reloadNow } from '../shell.js?v=20261231-3';
import { sb } from '../client.js?v=20261231-3';
import { makePad, sigViewBox, distSection, fmtNow } from './sign_dist.js?v=20261231-3';

const co = () => S.company || {};
const fH = n => String(Math.round((n || 0) * 10) / 10);
const hhmm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; };

/* ---------- 근로조건(terms) · 서명·배포 읽기 (새 컬럼 우선, 없으면 기존 JSONB 폴백) ---------- */
export function termsOf(c) {
  const wb = (c && c.wage_breakdown) || {};
  const t = Object.assign({}, (c && c.terms) || wb.terms || {});
  const def = {
    workStart: '08:00', workEnd: '17:00', breakStart: '12:00', breakEnd: '13:00', workdays: '월~금', holiday: '일요일',
    payMethod: '예금계좌 입금', payDay: (c && c.payday) || '매월 10일', startDate: c && c.contract_month ? c.contract_month + '-01' : today(),
    endDate: c && c.contract_month ? c.contract_month + '-' + monthEnd(c.contract_month) : '', place: '', duty: (c && c.job) || '', issued: true, issuedDate: (c && c.signed_at ? String(c.signed_at).slice(0, 10) : ''),
  };
  return Object.assign(def, t);
}
export const ownerSigPathOf = c => (c && (c.owner_sig_path || (c.employer && c.employer.owner_sig_path))) || null;
export const workerSigPathOf = c => (c && c.signature_path) || null;
export const sigAtOf = c => (c && (c.sig_at || (c.wage_breakdown && c.wage_breakdown.sig_at) || c.signed_at)) || '';
export const distOf = c => (c && (c.dist || (c.wage_breakdown && c.wage_breakdown.dist))) || null;
export const isLaborSigned = c => !!(c && (sigAtOf(c) || ownerSigPathOf(c) || workerSigPathOf(c)));

function contractHours(t) {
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
    '일당: ' + won(c.wage) + '원',
    '서명·날인: ' + (signed ? '완료' + (sigAtOf(c) ? ' (' + fmtAt(sigAtOf(c)) + ')' : '') : '미완료'),
    '근로계약서 사본 1부는 근로기준법 제17조 제2항에 따라 교부합니다.',
  ].join('\n');
}
const fmtAt = iso => { const d = new Date(iso); if (isNaN(d)) return String(iso).slice(0, 16).replace('T', ' '); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

/* ===================== 계약서보기 팝업 (전문 + 서명 패드 + 배포) ===================== */
export function openLaborDoc(contractOrId, opts = {}) {
  if (!contractOrId) return;
  const ro = isExec();
  const find = () => (S.data.laborContracts || []).find(x => x.id === (typeof contractOrId === 'string' ? contractOrId : contractOrId.id)) || null;
  const c = (typeof contractOrId === 'string' ? find() : find()) || (typeof contractOrId === 'string' ? null : contractOrId);
  if (!c) { flash('계약서를 찾지 못했습니다.', 'bad'); return; }
  const site = siteById(c.site_id) || {}, k = co(), e = empInfo(c), t = termsOf(c), h = contractHours(t), wk = wInfo(c, workerById(c.worker_id));
  const wage = Number(c.wage) || 0, hourly = Math.round(wage / (h.work || 8));
  const mw = minWageFor(c.contract_month);
  const pct = mw && mw.hourly ? Math.round(hourly / mw.hourly * 1000) / 10 : 0;
  const weekly = Math.round(hourly * 8), ot = Math.round(hourly * 1.5), ot2 = Math.round(hourly * 2);
  const paySrc = (wk.pay_type === '사무소' || wk.pay_type === '업체') ? (wk.pay_type + ' · ' + (wk.org || '')) : '직영';
  const periodTxt = (t.startDate || today()) + ' ~ ' + (t.endDate ? t.endDate : '공사 종료 시까지') + (t.endDate ? ' (기간의 정함이 있는 근로계약 · 일 단위 갱신)' : ' (현장 공사 종료 시까지 · 일 단위 갱신)');
  const issuedTxt = t.issued ? ('교부 완료' + (t.issuedDate ? ' (교부일 ' + t.issuedDate + ')' : '')) : '미교부 — 서명·교부 후 확인';
  const cdate = t.contractDate || (c.signed_at ? String(c.signed_at).slice(0, 10) : today());
  const placeTxt = t.place || ((site.name || '') + ' (' + (site.addr || site.address || '주소 미입력') + ')');

  const signedNow = isLaborSigned(c);
  const ownerPath = ownerSigPathOf(c), workerPath = workerSigPathOf(c);
  const sigAtTxt = sigAtOf(c) ? fmtAt(sigAtOf(c)) : '';

  const docWrap = el('div', { id: 'doc-contract-wrap', style: 'margin-top:12px' },
    el('div', { class: 'doc', id: 'doc-contract' },
      el('h3', null, '건설일용근로자 표준 근로계약서'),
      el('div', { class: 'dsub' }, '근로기준법 제17조(근로조건의 명시) · ' + e.name),
      el('table', null, el('tbody', null,
        el('tr', null, el('th', null, '사업주 상호'), el('td', null, e.name), el('th', null, '사업자등록번호'), el('td', null, e.biz_no || '—')),
        el('tr', null, el('th', null, '사업주 대표자'), el('td', null, (e.ceo_name || '—') + ' (서명 또는 인)'), el('th', null, '사업주 연락처'), el('td', null, e.phone || '—')),
        el('tr', null, el('th', null, '사업주 주소'), el('td', { colspan: '3' }, e.address || '—')),
        el('tr', null, el('th', null, '근로자 성명'), el('td', null, (wk.name || '—') + ' (서명 또는 인)'), el('th', null, '생년월일'), el('td', null, wk.birth || '—')),
        el('tr', null, el('th', null, '근로자 연락처'), el('td', null, wk.phone || '—'), el('th', null, '직종 · 지급유형'), el('td', null, (c.job || wk.job || '—') + ' · ' + paySrc)),
        el('tr', null, el('th', null, '근로자 주소'), el('td', { colspan: '3' }, wk.addr || '—')),
        el('tr', null, el('th', null, '계약기간'), el('td', { colspan: '3' }, '근로개시일 ' + (t.startDate || today()) + ' · 계약기간 ' + periodTxt)),
        el('tr', null, el('th', null, '취업의 장소'), el('td', { colspan: '3' }, placeTxt)),
        el('tr', null, el('th', null, '종사할 업무 내용'), el('td', null, (t.duty || c.job || wk.job || '—') + ' — 현장 작업 배정에 따른 직종·공종'), el('th', null, '공수 기준'), el('td', null, '1.0 기본 · 연장 1.5 · 야간 2.0')),
        el('tr', null, el('th', null, '소정근로시간'), el('td', null, '1일 ' + fH(h.work) + '시간 (' + t.workStart + '~' + t.workEnd + ')'), el('th', null, '휴게시간'), el('td', null, t.breakStart + '~' + t.breakEnd + ' (' + fH(h.br) + '시간, §54)')),
        el('tr', null, el('th', null, '근로일·주휴일'), el('td', { colspan: '3' }, '근로일: ' + t.workdays + ' · 주휴일: ' + t.holiday + ' · 4주 평균 1주 15시간 미만은 §55·§60 미적용(§18③)')),
        el('tr', null, el('th', null, '임금 (일급)'), el('td', { colspan: '3' }, el('b', null, (c.job || wk.job || '') + ' ' + won(wage)), ' · 통상시급 ' + won(hourly) + ' (' + mw.year + '년 최저임금 ' + won(mw.hourly) + '원/시의 ' + pct + '%)')),
        el('tr', null, el('th', null, '임금 구성항목'), el('td', { colspan: '3' }, '기본급(일급 ' + won(wage) + ' = 1일 ' + fH(h.work) + '시간 × 통상시급 ' + won(hourly) + ') · 제수당: 연장·야간·휴일 가산(§56: 연장 150% ' + won(ot) + '원/시 · 휴일 8시간 초과 200% ' + won(ot2) + '원/시) · 주휴수당 별도(1주 15시간 이상 개근 시 1일분 ' + won(weekly) + '원, §55)')),
        el('tr', null, el('th', null, '계산·지급방법'), el('td', { colspan: '3' }, '계산: 일급 × 공수(1.0공수 = 1일 ' + fH(h.work) + '시간) · 지급방법: ' + t.payMethod)),
        el('tr', null, el('th', null, '임금 지급일'), el('td', { colspan: '3' }, t.payDay + ', 휴일이면 전날 지급 · 임금명세서(§48) 서면/전자 교부 · 4대보험·소득세는 법정 요율로 원천징수')),
        el('tr', null, el('th', null, '제4조 (직종별 단가표)'), el('td', { colspan: '3' }, '현장 작업 배정에 따라 타 직종 업무를 수행한 날에는 사전 고지된 직종별 단가표에 따라 당일 일당을 적용한다. (별첨 직종별 단가표 · 당일 변경은 「당일 단가 변경 확인서」로 확인)')),
        el('tr', null, el('th', null, '가산·휴일'), el('td', { colspan: '3' }, '연장 150% · 야간(22:00~06:00) 150% · 휴일 150%(8시간 초과 200%) — §56, 상시 5인 미만 사업장은 가산 제외')),
        el('tr', null, el('th', null, '연차유급휴가'), el('td', { colspan: '3' }, '근로기준법 제60조에 따라 부여 — 1년간 80% 이상 출근 시 15일 · 1년 미만은 1개월 개근 시 1일 · 일용근로자도 계속근로(고용관계 존속) 시 부여')),
        el('tr', null, el('th', null, '사회보험'), el('td', { colspan: '3' }, '4대보험(고용·산재·국민연금·건강보험) 가입 원칙 · 일용근로자 월 8일 이상 출역(또는 월 노무비 220만 원 이상) 시 국민연금·건강보험 직장가입')),
        el('tr', null, el('th', null, '계약서 사본 교부'), el('td', { colspan: '3' }, '사업주는 근로계약 체결과 동시에 본 계약서 사본 1부를 근로자의 교부 요구와 관계없이 근로자에게 교부함(근로기준법 제17조 제2항) · 교부 확인: ' + issuedTxt + ' · 근로자 서명 ____________')),
        el('tr', null, el('th', null, '그 밖의 사항'), el('td', { colspan: '3' }, '이 계약에 정함이 없는 사항은 근로기준법 등 근로관계법령에 따름 · 사업주와 근로자는 근로계약을 성실히 이행함')))),
      el('table', { style: 'margin-top:8px' }, el('tbody', null,
        el('tr', null, el('th', null, '사업주 (사용자)'), el('td', null, e.name + ' 대표 ' + (e.ceo_name || ''), ' ', el('b', null, '(서명 또는 인)'), el('div', { id: 'lc-owner-sig-cell' })),
          el('th', null, '근로자'), el('td', null, el('b', null, (wk.name || '') + ' (서명 또는 인)'), el('div', { id: 'lc-worker-sig-cell' }))),
        el('tr', null, el('th', null, '계약일'), el('td', null, cdate), el('th', null, '계약서 사본 교부 확인'), el('td', null, issuedTxt)))),
      el('p', null, '위 근로조건을 확인하고 근로계약을 체결하며, 법에서 정한 근로계약서(근로기준법 제17조) 사본 1부를 교부받았습니다. · 근로자 (서명) ' + (wk.name || '') + ' · 사업주 (서명 또는 인) ' + e.name + ' 대표 ' + (e.ceo_name || ''))));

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
    try { window.print(); } catch (e) { flash('이 화면에서는 인쇄가 막혀 있습니다.', 'warn'); }
    setTimeout(() => { document.title = old; }, 800);
  };
  const actions = [el('button', { type: 'button', class: 'btn', id: 'lc-print', onclick: doPrint }, '인쇄 / PDF')];

  const body = el('div', { class: 'col', id: 'lc-doc-modal-body' }, statusRow, docWrap, ...sigArea,
    ro ? el('div', { class: 'ksub noprint' }, '대표 · 보기 전용 — 열람·인쇄/PDF만 가능합니다.') : null);

  openModal((wk.name || '근로자') + ' · ' + mlabel(c.contract_month) + ' 근로계약서 · ' + siteName(c.site_id) + (ro ? ' (보기 전용)' : ''), body, actions);
  setTimeout(loadSigs, 60);
  return c;
}

/* ===================== 3섹션 표준계약서 등록/수정 폼 ===================== */
export function openLaborForm({ siteId, month, worker = null, contract = null, prefill = '' } = {}) {
  if (isExec()) return;
  const sites = S.data.sites.filter(s => s.status !== '준공' || s.id === siteId);
  const defSite = siteId || (worker && worker.site_id) || (sites[0] && sites[0].id) || '';
  const mm = month || today().slice(0, 7);
  const site = siteById(defSite) || {};
  const k = co();
  const editing = !!contract;
  const t0 = contract ? termsOf(contract) : null;
  const wi = contract ? wInfo(contract, worker) : wInfo(null, worker);

  const f = {
    name: el('input', { id: 'lrf-name', value: prefill && !worker ? prefill : wi.name, placeholder: '근로자 성명', autocomplete: 'off' }),
    birth: el('input', { id: 'lrf-birth', type: 'date', value: wi.birth || '' }),
    phone: el('input', { id: 'lrf-phone', value: wi.phone || '', placeholder: '010-0000-0000', inputmode: 'tel', autocomplete: 'off' }),
    addr: el('input', { id: 'lrf-addr', value: wi.addr || '', placeholder: '주소', autocomplete: 'off' }),
    job: el('input', { id: 'lrf-job', value: (t0 && t0.duty) || wi.job || '', placeholder: '직종 (예: 철근공)', autocomplete: 'off' }),
    payType: el('select', { id: 'lrf-paytype' }, WORKER_PAY_TYPES.map(v => el('option', { value: v, selected: v === (wi.pay_type || '직영') }, v === '사무소' ? '사무소(인력사무소)' : v))),
    org: el('input', { id: 'lrf-org', value: wi.org || '', placeholder: '소속(사무소·업체명)' }),
    wage: moneyInput({ id: 'lrf-wage', value: (contract ? Number(contract.wage) : Number(worker && worker.wage)) ? num(contract ? contract.wage : worker.wage) : '', placeholder: '일당 (예: 180,000)' }),
    site: el('select', { id: 'lrf-site' }, sites.map(s => el('option', { value: s.id, selected: s.id === defSite }, s.name))),
    start: el('input', { id: 'lrf-start', type: 'date', value: (t0 && t0.startDate) || mm + '-01' }),
    end: el('input', { id: 'lrf-end', type: 'date', value: (t0 && t0.endDate) || (mm + '-' + monthEnd(mm)) }),
    workStart: el('input', { id: 'lrf-ws', type: 'time', value: (t0 && t0.workStart) || '08:00' }),
    workEnd: el('input', { id: 'lrf-we', type: 'time', value: (t0 && t0.workEnd) || '17:00' }),
    breakStart: el('input', { id: 'lrf-bs', type: 'time', value: (t0 && t0.breakStart) || '12:00' }),
    breakEnd: el('input', { id: 'lrf-be', type: 'time', value: (t0 && t0.breakEnd) || '13:00' }),
    workdays: el('input', { id: 'lrf-workdays', value: (t0 && t0.workdays) || '월~금' }),
    holiday: el('input', { id: 'lrf-holiday', value: (t0 && t0.holiday) || '일요일' }),
    payMethod: el('input', { id: 'lrf-paymethod', value: (t0 && t0.payMethod) || '예금계좌 입금' }),
    payDay: el('input', { id: 'lrf-payday', value: (t0 && t0.payDay) || '매월 10일' }),
    place: el('input', { id: 'lrf-place', value: (t0 && t0.place) || ((site.name || '') + (site.addr || site.address ? ' (' + (site.addr || site.address) + ')' : '')), placeholder: '취업의 장소(현장명·주소)' }),
  };
  if (worker) f.name.readOnly = true;

  /* ② 근로자 — 🔍 DB 검색 결과 */
  const dbRes = el('div', { class: 'dbres', id: 'lrf-dbres' });
  const dbQ = el('input', { id: 'lrf-db-q', type: 'search', placeholder: '🔍 회사 DB 근로자 검색 — 성명 · 직종 · 전화번호(뒷자리) · 생년월일', 'aria-label': '회사 DB 근로자 검색', oninput: e => drawDb(e.target.value) });
  const nrm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  const dig = s => String(s || '').replace(/\D/g, '');
  function drawDb(raw) {
    const q = nrm(raw); if (!q) { dbRes.replaceChildren(el('div', { class: 'ksub' }, '회사 DB 근로자 ' + (S.data.workers || []).length + '명 중 검색 — [선택]을 누르면 성명·생년월일·연락처·주소·직종·소속·일당이 자동으로 채워집니다.')); return; }
    const all = (S.data.workers || []).filter(w => { const hay = nrm([w.name, w.job, w.org, w.pay_type, w.phone, w.birth].join(' ')); return hay.includes(q) || (dig(q).length >= 2 && (dig(w.phone).includes(dig(q)) || dig(w.birth).includes(dig(q)))); });
    if (!all.length) { dbRes.replaceChildren(el('div', { class: 'empty', id: 'lrf-db-empty' }, '회사 DB에 맞는 근로자가 없습니다 — 새 근로자로 입력한 내용 그대로 등록됩니다.')); return; }
    dbRes.replaceChildren(el('div', { class: 'ksub', id: 'lrf-db-count' }, '검색 결과 ' + all.length + '명 — [선택] 시 자동 채움'),
      ...all.slice(0, 12).map(w => el('div', { class: 'dbrow', 'data-lrf-w': w.id },
        el('div', { class: 'dbmain' }, el('b', null, w.name), ' ', el('span', { class: 'ksub dbmeta' }, [w.job || '', w.org || w.pay_type || '', won(w.wage), w.phone ? '☎ ' + w.phone : ''].filter(Boolean).join(' · '))),
        el('button', { type: 'button', class: 'btn sm pri', id: 'lrf-pick-' + w.id, 'data-lrf-pick': w.id, onclick: () => pick(w) }, '선택'))));
  }
  let picked = worker || null;
  function pick(w) {
    picked = w;
    f.name.value = w.name || ''; f.name.readOnly = true;
    f.birth.value = w.birth || ''; f.phone.value = w.phone || ''; f.addr.value = w.addr || '';
    f.job.value = w.job || ''; f.payType.value = w.pay_type || '직영'; f.org.value = w.org || '';
    if (w.wage) f.wage.value = num(w.wage);
    const c2 = signedContractOf(w.id, f.site.value, mm);
    flash(c2 ? w.name + ' 님은 이 현장·이 달 계약서가 이미 있습니다 — [계약서보기]로 엽니다.' : w.name + ' 님 저장자료를 불러왔습니다.', c2 ? 'warn' : 'ok');
  }

  const req = el('span', { class: 'req' }, '*');
  const fld = (label, node, need) => el('label', { class: 'f', style: 'flex:1 1 180px;min-width:0' }, label, need ? req : null, node);
  const secTitle = (n, t, s) => el('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:4px' }, el('span', { class: 'secnum' }, String(n)), el('b', { style: 'font-size:15.5px' }, t), s ? el('span', { class: 'ksub' }, s) : null);

  const body = el('div', { class: 'col', id: 'lrf-body', style: 'gap:8px' },
    el('div', { class: 'note noprint' }, '3섹션 표준계약서 — ① 사업주(갑) 자동 입력 · ② 근로자(을) 🔍 DB 검색 자동 채움 · ③ 근무조건. 등록하면 바로 계약서보기 팝업이 열리고 사업주·근로자 서명·날인을 받습니다.'),
    secTitle(1, '사업주 (갑)', k.name || ''),
    el('div', { class: 'eqc-auto', id: 'lrf-emp' },
      el('div', null, el('b', null, k.name || '—'), el('span', { class: 'ksub' }, ' · ' + [k.ceo_name ? '대표 ' + k.ceo_name : '', k.biz_no ? '사업자등록번호 ' + k.biz_no : '', k.phone ? '연락처 ' + k.phone : '', k.address].filter(Boolean).join(' · ')))),
    secTitle(2, '근로자 (을)', '🔍 회사 DB 검색으로 자동 채움'),
    el('label', { class: 'f' }, '회사 DB 검색', dbQ), dbRes,
    el('div', { class: 'row' }, fld('성명', f.name, true), fld('생년월일', f.birth), fld('연락처', f.phone), fld('직종', f.job, true)),
    el('div', { class: 'row' }, fld('주소', f.addr), fld('지급유형', f.payType), fld('소속', f.org)),
    secTitle(3, '근무조건', '근로기준법 §17 명시 사항'),
    el('div', { class: 'row' }, fld('사용 현장', f.site, true), fld('계약 시작일', f.start, true), fld('계약 종료일', f.end), fld('취업의 장소 (현장명·주소)', f.place, true)),
    el('div', { class: 'row' }, fld('소정근로 시작', f.workStart), fld('소정근로 종료', f.workEnd), fld('휴게 시작', f.breakStart), fld('휴게 종료', f.breakEnd)),
    el('div', { class: 'row' }, fld('근로일', f.workdays), fld('주휴일', f.holiday), fld('지급 방법', f.payMethod), fld('임금 지급일', f.payDay, true), fld('일당 (일급, 원)', f.wage, true)),
    el('div', { class: 'ksub', id: 'lrf-hint' }, '최저임금(' + minWageFor(mm).year + '년 ' + won(minWageFor(mm).hourly) + '원/시 · 8시간 ' + won(minWageFor(mm).daily8) + '원) 미달은 등록되지 않습니다.'));

  const submit = el('button', { type: 'button', class: 'btn pri', id: 'lrf-submit' }, editing ? '수정 저장' : '등록하고 계약서 보기');
  submit.addEventListener('click', async () => {
    const name = f.name.value.trim();
    if (!name) { flash('근로자 성명을 입력해 주세요.', 'warn'); f.name.focus(); return; }
    const wage = Math.round(unc(f.wage.value));
    const siteId2 = f.site.value;
    if (!siteId2) { flash('사용 현장을 골라 주세요.', 'warn'); return; }
    const mw = minWageFor(mm);
    const hrs = contractHours({ workStart: f.workStart.value, workEnd: f.workEnd.value, breakStart: f.breakStart.value, breakEnd: f.breakEnd.value }).work || 8;
    if (wage < mw.daily8) { flash('최저임금(' + won(mw.hourly) + '원/시, 8시간 ' + won(mw.daily8) + '원)에 미달합니다. 일당을 올려 주세요.', 'bad'); f.wage.focus(); return; }
    if (!f.place.value.trim()) { flash('취업의 장소(현장명·주소)를 입력해 주세요.', 'warn'); f.place.focus(); return; }
    submit.disabled = true; submit.textContent = '저장 중…';
    let wid = picked ? picked.id : (worker ? worker.id : null);
    if (!wid) {
      const payload = { company_id: S.company.id, name, job: f.job.value.trim() || null, pay_type: f.payType.value, org: f.payType.value === '직영' ? '직영' : (f.org.value.trim() || f.payType.value), wage, phone: f.phone.value.trim() || null, birth: f.birth.value || null, site_id: siteId2 };
      const cr = await createWorker(payload);
      if (!cr.ok) { submit.disabled = false; submit.textContent = editing ? '수정 저장' : '등록하고 계약서 보기'; flash('근로자를 등록하지 못했습니다: ' + cr.message, 'bad'); return; }
      wid = cr.id;
      await reloadNow();
      const nw = (S.data.workers || []).find(w => w.id === wid);
      if (nw && f.addr.value.trim()) { try { await sb.from('worker_private').update({ addr: f.addr.value.trim() }).eq('worker_id', wid); } catch (e) { /* */ } }
    }
    const terms = {
      workStart: f.workStart.value || '08:00', workEnd: f.workEnd.value || '17:00', breakStart: f.breakStart.value || '12:00', breakEnd: f.breakEnd.value || '13:00',
      workdays: f.workdays.value.trim() || '월~금', holiday: f.holiday.value.trim() || '일요일', payMethod: f.payMethod.value.trim() || '예금계좌 입금',
      payDay: f.payDay.value.trim() || '매월 10일', startDate: f.start.value || (mm + '-01'), endDate: f.end.value || '',
      place: f.place.value.trim(), duty: f.job.value.trim() || '', issued: true, issuedDate: today(),
    };
    const hourly = Math.round(wage / hrs);
    const payload = {
      company_id: S.company.id, site_id: siteId2, worker_id: wid, worker_name: name, job: f.job.value.trim() || null, contract_month: mm, wage,
      weekly_pay: null, hours: terms.workStart + '~' + terms.workEnd + ' (휴게 ' + terms.breakStart + '~' + terms.breakEnd + ' ' + fH(contractHours(terms).br) + '시간)', payday: terms.payDay,
      method: editing ? (contract.method || '대면 서명') : '대면 서명', delivery: editing ? (contract.delivery || null) : null, delivery_at: editing ? (contract.delivery_at || null) : null,
      signed_at: editing ? (contract.signed_at || null) : null,
      employer: { name: k.name || '', ceo_name: k.ceo_name || '', biz_no: k.biz_no || '', address: k.address || '', phone: k.phone || '' },
      worker_info: { name, job: f.job.value.trim() || null, org: f.org.value.trim() || (picked ? picked.org : null) || (f.payType.value === '직영' ? '직영' : f.payType.value), pay_type: f.payType.value, birth: f.birth.value || null, phone: f.phone.value.trim() || null, addr: f.addr.value.trim() || null, bank: (picked && picked.bank) || null, acct: (picked && picked.acct) || null, holder: (picked && picked.holder) || null },
      wage_breakdown: { daily_wage: wage, daily_hours: hrs, weekly_included: false, hourly_ordinary: hourly, base_pay: wage, weekly_allowance: 0, weekly_separate: hourly * hrs, min_wage_hourly: mw.hourly, min_wage_pct: Math.round(hourly / mw.hourly * 1000) / 10, terms },
      min_wage_hourly: mw.hourly, min_wage_ok: true, terms_version: '2026-12-31',
    };
    let res;
    if (editing) res = await updateLaborContractV2(contract, Object.assign({}, payload, { worker_id: contract.worker_id }), { terms });
    else res = await insertLaborContractV2(payload, { terms });
    if (!res.ok) { submit.disabled = false; submit.textContent = editing ? '수정 저장' : '등록하고 계약서 보기'; flash(res.message, 'bad'); return; }
    await reloadNow();
    closeModal();
    flash(editing ? '근로계약서를 수정했습니다.' : name + ' 님 근로계약서를 등록했습니다. 이어서 서명·날인을 받습니다.');
    const saved = (S.data.laborContracts || []).find(x => x.id === (editing ? contract.id : res.id));
    render();
    if (saved) setTimeout(() => openLaborDoc(saved), 80);
  });

  openModal((editing ? '근로계약서 수정' : '근로자등록 · 근로계약') + ' — ' + (site.name || siteName(defSite)) + ' · ' + mlabel(mm), body,
    [el('button', { type: 'button', class: 'btn', id: 'lrf-cancel', onclick: closeModal }, '취소'), submit]);
  drawDb('');
}

export { roleLabel };
