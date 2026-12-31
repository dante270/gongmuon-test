// 기성·외주·추가공사 — 본사(hq) : 시제품(app.html v4.18) viewHqBill 구조 그대로 (v=20261231-3)
//   현장바 + 제목 '기성·외주·추가공사' + jumpchips 3 + KPI 4칸
//   ① 실행예산 대비표 (공정률 슬라이더·입력 + 5항목 막대 + [실행예산 편성·수정] + [공정률 저장])
//   ② 외주(협력업체) 도급계약 · 기성 · 지급 (3단계 카드 + 처리 이력 + 업체별 표 + [지급 처리] · [변경계약])
//   ③ 추가공사 · 설계변경 ([+ 추가공사 · 설계변경 등록])
//   현장소장(대표의 현장소장 보기 모드 포함)은 viewBillMgr 의 4섹션 화면.
import { S } from '../state.js?v=20261231-3';
import { saveSiteProgress } from '../data.js?v=20261231-3';
import { el, col, num, fg, unc, moneyInput, flash, openModal, closeModal, today } from '../util.js?v=20261231-3';
import { isHQ, isExec, execMode, mySites, siteById, siteName } from '../derive.js?v=20261231-3';
import { insertRow } from '../data.js?v=20261231-3';
import { budgetCalc } from './ceo.js?v=20261231-3';
import { liveContracts, openSub, openSubPay } from './subcon.js?v=20261231-3';
import { openNewSubModal } from './subcon.js?v=20261231-3';
import { render, reloadNow } from '../shell.js?v=20261231-3';
import { viewBillMgr } from './bill_mgr.js?v=20261231-3';
import { secHead, jumpChips, siteBarHTML } from './exec_common.js?v=20261231-3';
import { finKpis, finRows, subkFlow, subkTable, chgSection, f1, openBudgetModal } from './fin_common.js?v=20261231-3';

const N = v => Number(v) || 0;

export function viewBill() {
  const ro = isExec();   // 대표 · 보기 전용 — 공정률·실행예산·승인·지급·등록 버튼을 숨긴다
  // v=20261231-3 — 현장소장 + 대표의 「현장소장」 보기 모드는 시제품과 같은 4개 섹션(기성·외주·추가공사)
  const mgrView = !isHQ() && (!ro || execMode() === 'manager');
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, (isHQ() || ro) ? '등록된 현장이 없습니다. [계약 관리 → 원도급 계약]에서 현장을 먼저 등록해 주세요.' : '권한이 부여된 현장이 없습니다. 본사가 [계약 관리 → 원도급 계약]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.bill.site || !sites.some(s => s.id === S.bill.site)) { S.bill.site = sites[0].id; S.bill.prg = null; S.bill.prev = null; }
  const sid = S.bill.site;
  const site = siteById(sid) || {};
  const wrap = col();

  // 현장소장 화면(대표의 「현장소장」 보기 모드 포함) — ① 실행예산 대비표(조회 전용) ② 기성 청구 검토·상신 ③ 외주 계약 현황 ④ 추가공사·설계변경
  if (mgrView) {
    wrap.append(el('div', { class: 'row' },
      el('div', { style: 'flex:1 1 100%; min-width:0' }, el('h1', { text: '기성·외주·추가공사' }),
        el('div', { class: 'sub' }, '현장 원가 · 외주 지급 · 추가공사를 한 화면에서 봅니다. 원도급 기성청구는 현장별 계약 조건·대출 관계에 따라 오프라인으로 진행합니다.')),
      el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
        el('select', { id: 'bl-site', onchange: e => { S.bill.site = e.target.value; S.bill.draft = false; S.bill.bud = {}; S.bill.prg = null; S.bill.prev = null; render(); } },
          sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name))))));
    if (site.name) wrap.append(el('div', { class: 'ksub', style: 'margin-top:-8px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name)));
    wrap.append(el('div', { class: 'note ok', id: 'bill-mgr-mode' }, ro
      ? '대표 · 보기 전용 — 현장소장 화면을 그대로 봅니다. 기성 청구 접수·검토 상신·추가공사 등록은 현장소장이 하고, 승인·지급 확정은 본사·대표가 합니다.'
      : '현장소장 화면 — ① 실행예산 대비표(조회 전용 · 편성·수정은 본사) ② 기성 청구 검토·상신 ③ 외주 계약 현황(현황 조회) ④ 추가공사·설계변경 등록. 계약·예산 편성은 본사가 합니다.'));
    for (const sec of viewBillMgr(sid, site)) wrap.append(sec);
    return wrap;
  }

  /* ===================== 본사(대표의 「본사」 보기 모드 포함) — 시제품 viewHqBill ===================== */
  let progress = S.bill.prg != null && S.bill.prg !== '' ? Number(S.bill.prg) : N(site.progress);
  let prevP = S.bill.prev != null && S.bill.prev !== '' ? Number(S.bill.prev) : N(site.prev_progress);
  const f = budgetCalc(sid, { progress, prevProgress: prevP });
  const cs = liveContracts().filter(c => c.k.site_id === sid);

  const head = el('div', null,
    el('h1', null, '기성·외주·추가공사'),
    el('div', { class: 'sub' }, '현장 원가 · 외주 지급 · 추가공사를 한 화면에서 봅니다. 원도급 기성청구는 현장별 계약 조건·대출 관계에 따라 오프라인으로 진행합니다. 상단 탭의 하위 메뉴(모바일은 바로가기 칩)로 섹션을 바로 이동합니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || '')));

  const bar = siteBarHTML(sites, sid, id => { S.bill.site = id; S.bill.prg = null; S.bill.prev = null; render(); });
  const chips = jumpChips([['sec-budget', '실행예산 대비표', 1], ['sec-subk', '외주 · 도급 · 지급', 2], ['sec-chg', '추가공사 · 설계변경', 3]]);
  const stats = el('div', { class: 'stats k4', id: 'fin-kpis' }, finKpis(f));

  /* ---------- ① 실행예산 대비표 (현장 원가) ---------- */
  const noteEl = el('div', { class: 'sub', id: 'prg-note' });
  const rowsBox = el('div', { id: 'fin-rows', style: 'margin-top:6px' });
  const paintNote = ff => noteEl.replaceChildren(
    '금회 기성률 ', el('b', null, f1(ff.curRate * 100) + '%p'), ' = 이번 달 누계 ' + fg(progress) + '% − 전월 누계 ' + fg(prevP) + '% · 도급금액 × ' + f1(ff.curRate * 100) + '% = ', el('b', null, num(ff.curAmt) + '원'));
  const repaint = () => {
    const ff = budgetCalc(sid, { progress, prevProgress: prevP });
    paintNote(ff); rowsBox.replaceChildren(...finRows(ff)); stats.replaceChildren(...finKpis(ff));
  };
  const rangeInp = el('input', { type: 'range', id: 'prg', min: String(prevP), max: '100', step: '0.1', value: String(progress), 'aria-label': '이번 달 누계 공정률', disabled: ro || null });
  const numInp = el('input', { type: 'number', id: 'prgNum', min: String(prevP), max: '100', step: '0.1', value: String(progress), 'aria-label': '이번 달 누계 공정률 퍼센트', disabled: ro || null });
  const prevInp = el('input', { type: 'number', id: 'prgPrev', min: '0', max: '100', step: '0.1', value: String(prevP), 'aria-label': '전월 누계 공정률 퍼센트', disabled: ro || null, style: 'width:72px;min-height:32px;padding:2px 6px;text-align:right' });
  const clampP = v => Math.max(prevP, Math.min(100, Math.round((Number(v) || 0) * 10) / 10));
  rangeInp.addEventListener('input', () => { S.bill.prg = clampP(rangeInp.value); numInp.value = String(S.bill.prg); progress = S.bill.prg; repaint(); });
  numInp.addEventListener('input', () => { const v = clampP(numInp.value); S.bill.prg = v; rangeInp.value = String(v); progress = v; repaint(); });
  prevInp.addEventListener('input', () => { const v = Math.max(0, Math.min(100, Number(prevInp.value) || 0)); S.bill.prev = v; prevP = v; rangeInp.min = String(v); numInp.min = String(v); if (progress < v) { progress = v; S.bill.prg = v; rangeInp.value = String(v); numInp.value = String(v); } repaint(); });
  const savePrgBtn = el('button', { type: 'button', class: 'btn pri sm', id: 'btn-save-progress', onclick: async ev => {
    const p = clampP(progress), pv = Math.max(0, Math.min(100, Number(prevP) || 0));
    if (pv > p) { flash('전월 누계 공정률이 이번 달 누계보다 클 수 없습니다.', 'warn'); return; }
    ev.target.disabled = true;
    const res = await saveSiteProgress(sid, p, pv);
    ev.target.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    S.bill.prg = null; S.bill.prev = null;
    flash('공정률을 저장했습니다 — 이번 달 누계 ' + fg(p) + '% (전월 ' + fg(pv) + '%).');
    await reloadNow();
  } }, '공정률 저장');

  paintNote(f); rowsBox.append(...finRows(f));

  const budget = el('section', { class: 'card', id: 'sec-budget' },
    secHead(1, '실행예산 대비표 (현장 원가)', '집행 = 지금까지 쓴 돈 · 예상 최종 = 집행 누계 ÷ 공정률',
      ro ? el('span', { class: 'chip' }, '조회 전용') : el('button', { type: 'button', class: 'btn sm', id: 'btn-budget', onclick: () => openBudgetModal(sid, site) }, '실행예산 편성·수정')),
    el('div', { class: 'prgbox' },
      el('div', { class: 'sectionhead' }, el('h3', { class: 'prgttl' }, '이번 달 누계 공정률'),
        el('span', { class: 'row', style: 'gap:4px;align-items:center;flex-wrap:nowrap' }, el('span', { class: 'chip or' }, '전월 누계'), prevInp, el('span', { class: 'ksub' }, '%'))),
      el('div', { class: 'slider-row' }, rangeInp, el('div', { class: 'prg-num' }, numInp, el('span', null, '%'))),
      noteEl,
      ro ? null : el('div', { class: 'row', style: 'margin-top:8px;align-items:center' }, savePrgBtn,
        el('span', { class: 'ksub' }, '슬라이더·숫자를 고친 뒤 [공정률 저장]을 누르면 이번 달 누계·전월 누계가 저장되고 집행률·예상 원가가 다시 계산됩니다.'))),
    rowsBox);

  /* ---------- ② 외주(협력업체) 도급계약 · 기성 · 지급 ---------- */
  const subkHeadRight = ro ? el('span', { class: 'chip' }, '조회 전용') : el('span', { class: 'row', style: 'gap:6px' },
    el('button', { type: 'button', class: 'btn pri sm', id: 'btn-claim-create', onclick: () => openClaimCreate(sid, cs) }, '+ 기성 청구 접수'),
    el('button', { type: 'button', class: 'btn sm', id: 'btn-reg-sub', onclick: () => openNewSubModal() }, '+ 외주 도급계약 등록'));
  const subk = el('section', { class: 'card', id: 'sec-subk' },
    secHead(2, '외주(협력업체) 도급계약 · 기성 · 지급', '① 협력업체 청구 접수(현장소장·본사) → ② 현장소장 검토·본사 상신 → ③ 본사·대표 승인(지급 확정)', subkHeadRight),
    ro ? null : el('div', { class: 'ksub', style: 'margin-bottom:4px' }, '협력사 청구(구두·서류)는 현장소장·본사가 [+ 기성 청구 접수]로 등록(① 접수) → 반드시 현장소장 검토·본사 상신(②)을 거쳐야 본사·대표 승인(③)으로 넘어갑니다. 접수 상태에서는 승인할 수 없습니다.'),
    el('div', { class: 'mlbl', style: 'margin:2px 0 2px' }, '진행 중인 기성 청구 (3단계)'),
    ...subkFlow(cs, { mode: ro ? 'exec' : 'hq' }),
    el('div', { class: 'mlbl', style: 'margin:14px 0 4px' }, '협력업체별 계약·기성·지급 현황'),
    ...subkTable(cs, ro ? { mode: 'exec' } : { mode: 'hq', onPay: c => openSubPay(c), onChange: c => openSub(c.id) }));

  /* ---------- ③ 추가공사 · 설계변경 ---------- */
  const chg = chgSection(sid, { mode: ro ? 'exec' : 'hq', num: 3 });

  wrap.append(head, bar, chips, stats, budget, subk, chg);
  return wrap;
}

/* ===================== [+ 기성 청구 접수] (본사) ===================== */

function openClaimCreate(sid, cs) {
  if (isExec()) return;
  if (!cs.length) { flash('이 현장에 등록된 외주 도급계약이 없습니다 — [+ 외주 도급계약 등록]으로 먼저 계약을 등록하세요.', 'warn'); return; }
  const sel = el('select', { id: 'cc-contract' }, cs.map(c => el('option', { value: c.id }, c.v.name + ' · ' + (c.k.trade || '') + ' · 계약 ' + num(c.amt) + '원')));
  const dateInp = el('input', { id: 'cc-date', type: 'date', value: today() });
  const reqInp = moneyInput({ id: 'cc-req', placeholder: '업체 청구액 (공급가액)' });
  const msg = el('div', { class: 'ksub', id: 'cc-msg' });
  const okBtn = el('button', { type: 'button', class: 'btn pri', id: 'cc-submit', onclick: async () => {
    const req = unc(reqInp.value);
    if (!req) { flash('청구액을 적어 주세요.', 'warn'); reqInp.focus(); return; }
    okBtn.disabled = true; okBtn.textContent = '접수 중…';
    const contract = cs.find(c => c.id === sel.value);
    const nextNo = contract ? contract.claims.reduce((m, x) => Math.max(m, Number(x.no) || 0), 0) + 1 : 1;
    const r = await insertRow('sub_claims', { contract_id: sel.value, no: nextNo, claimed_on: dateInp.value || today(), req_amount: req, status: '청구' });
    okBtn.disabled = false; okBtn.textContent = '기성 청구 접수';
    if (!r.ok) { msg.textContent = r.message; flash(r.message, 'bad'); return; }
    closeModal();
    flash('기성 청구를 접수했습니다 (① 협력업체 청구 접수). 현장소장 검토·본사 상신(②) 후 [승인]으로 지급 확정합니다.');
    await reloadNow();
  } }, '기성 청구 접수');
  openModal('+ 기성 청구 접수 — ① 협력업체 청구 접수', el('div', { class: 'col', style: 'gap:8px', id: 'cc-modal' },
    el('div', { class: 'sub' }, '협력업체가 구두·서류(카톡·PDF)로 청구한 기성을 최초로 등록합니다. 접수 상태에서는 승인할 수 없고, 현장소장 검토·본사 상신(②)을 거쳐야 본사 승인(③ 지급 확정)으로 넘어갑니다.'),
    el('div', { class: 'ksub' }, siteName(sid) + ' · 접수 → 소장 검토·상신 → 본사 승인'),
    el('label', { class: 'f' }, '외주 계약 (업체 · 공종)', sel),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '청구일', dateInp), el('label', { class: 'f' }, '업체 청구액 (공급가액, 원)', reqInp)), msg),
    [el('button', { type: 'button', class: 'btn', id: 'cc-cancel', onclick: closeModal }, '취소'), okBtn]);
  setTimeout(() => reqInp.focus(), 30);
}
