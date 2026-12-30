// 기성·외주·추가공사 — 현장소장(manager) 화면 (v=20261230-8)
//   시제품(gongmu-on.co.kr)의 현장소장 화면과 같은 4개 섹션:
//   ① 실행예산 대비표 (현장 원가) — 조회 전용 (편성·수정은 본사)
//   ② 기성 청구 검토·상신 — + 기성 청구 접수 · ① 협력업체 청구 접수 → ② 현장소장 검토·본사 상신 → ③ 본사·대표 승인 3단계 카드 + 처리 완료 내역
//   ③ 외주 계약 현황 — 계약금액 · 기지급액 · 잔액 조회 (계약 등록·변경은 본사)
//   ④ 추가공사 · 설계변경 — + 추가공사 · 설계변경 등록 (사진 · 도면 첨부)
//   · 실제 DB 구조에 맞게 이식: 소장은 RLS 로 직접 못 읽는 표(sub_* · extra_works · site_budgets · site_finance)를
//     RPC my_bill_board() 로 받는다(S.data.board). 함수가 아직 없으면(board == null) 현장 기록 기준 숫자만 보여 주고 안내를 띄운다.
//   · 대표(exec)의 「현장소장」 보기 모드에서는 전체 자료(S.data)에서 같은 모양을 만들어 보기 전용으로 보여 준다.
import { S } from '../state.js?v=20261230-8';
import { el, stat, td, dshort, today, won, num, fg, unc, moneyInput, flash, openModal, closeModal } from '../util.js?v=20261230-8';
import { isExec, siteName } from '../derive.js?v=20261230-8';
import { BUDGET_CATS, BUCKET } from '../config.js?v=20261230-8';
import { siteCost } from '../cost.js?v=20261230-8';
import { mgrClaimCreate, mgrClaimSubmit, mgrExtraCreate, uploadExtraFile, getSignedUrl } from '../data.js?v=20261230-8';
import { reloadNow } from '../shell.js?v=20261230-8';

const vatOf = n => Math.floor((Number(n) || 0) * 0.1);
const vat3 = s => { const x = Math.round(Number(s) || 0), v = vatOf(x); return { supply: x, vat: v, total: x + v }; };
const sum = (list, f) => list.reduce((t, x) => t + (Number(f(x)) || 0), 0);
const isMgrRole = () => !!(S.membership && S.membership.role === 'manager');

const CLAIM_ST = {
  '청구': ['or', '① 협력업체 청구 접수'],
  '상신': ['warn', '② 현장 검토 완료 · 본사 상신'],
  '확정': ['ok', '③ 승인 · 지급 확정'],
  '반려': ['bad', '반려'],
};
const claimChip = c => { const [k, t] = CLAIM_ST[c.status] || CLAIM_ST['청구']; return el('span', { class: 'chip ' + k }, t); };

/* ===================== 보드 만들기 (소장 RPC / 대표는 전체 자료) ===================== */

function boardOf(sid) {
  if (isMgrRole()) {
    const B = (S.data.board && typeof S.data.board === 'object') ? S.data.board : null;
    const base = B || { contracts: [], claims: [], pays: [], extras: [], budgets: [], finance: [], mat: {} };
    const contracts = (base.contracts || []).filter(c => c.site_id === sid);
    const claims = base.claims || [], pays = base.pays || [];
    const subs = contracts.map(c => Object.assign({}, c, {
      claims: claims.filter(x => x.contract_id === c.id).sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0)),
      pays: pays.filter(x => x.contract_id === c.id),
    }));
    const budgets = {}; for (const b of (base.budgets || [])) if (b.site_id === sid) budgets[b.cat] = Number(b.budget) || 0;
    const fin = (base.finance || []).find(f => f.site_id === sid);
    return { subs, extras: (base.extras || []).filter(x => x.site_id === sid), budgets,
      contract: fin ? Number(fin.amount) || 0 : 0, mat: Number((base.mat || {})[sid]) || 0, live: !!B };
  }
  // 대표(exec)의 「현장소장」 보기 모드 — 본사 자료에서 같은 모양으로 만든다
  const D = S.data, ven = new Map((D.vendors || []).map(v => [v.id, v]));
  const subs = (D.subs || []).filter(k => !k.deleted_at && k.site_id === sid).map(k => Object.assign({}, k, {
    vendor: (ven.get(k.vendor_id) || {}).name || '(업체)',
    claims: (D.subClaims || []).filter(c => !c.deleted_at && c.contract_id === k.id).sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0)),
    pays: (D.subPays || []).filter(p => !p.deleted_at && p.contract_id === k.id),
  }));
  const budgets = {}; for (const b of (D.budgets || [])) if (b.site_id === sid) budgets[b.cat] = Number(b.budget) || 0;
  const fin = (D.finance || []).find(f => f.site_id === sid);
  const mat = (D.materials || []).filter(x => !x.deleted_at && x.site_id === sid).reduce((t, x) => t + (Number(x.amount) || 0), 0);
  return { subs, extras: (D.extraWorks || []).filter(x => !x.deleted_at && x.site_id === sid), budgets,
    contract: fin ? Number(fin.amount) || 0 : (Number(S.data.sites.find(s => s.id === sid) && S.data.sites.find(s => s.id === sid).amount) || 0), mat, live: true };
}

const secHead = (n, title, sub, right) => el('div', { class: 'row between', style: 'gap:8px;align-items:flex-end' },
  el('div', { style: 'flex:1 1 260px;min-width:0' },
    el('div', { class: 'row', style: 'gap:6px;align-items:center' }, el('span', { class: 'chip or' }, String(n)), el('h2', { style: 'margin:0' }, title)),
    el('div', { class: 'sub', style: 'margin-top:2px' }, sub)),
  right ? el('div', { class: 'row', style: 'gap:6px;align-items:center' }, right) : null);

/* ===================== ① 실행예산 대비표 (현장 원가) — 조회 전용 ===================== */

function budgetSection(sid, site, B) {
  const c = siteCost(sid, '');
  const outConf = sum(B.subs.reduce((a, k) => a.concat(k.claims || []), []), x => x.status === '확정' ? x.conf_amount : 0);
  const act = { labor: c.lab, equip: c.eq, exp: c.ex, mat: B.mat, sub: outConf };
  const progress = Number(site.progress) || 0, prevP = Number(site.prev_progress) || 0;
  const pr = progress / 100, curRate = progress - prevP;
  const rows = BUDGET_CATS.map(([cat, name]) => {
    const budget = Number(B.budgets[cat]) || 0;
    const a = act[cat] || 0;
    const forecast = pr > 0 ? a / pr : a;
    const diff = forecast - budget;
    return { cat, name, budget, act: a, forecast, diff, ar: budget ? a / budget * 100 : 0, dr: budget ? diff / budget * 100 : 0 };
  });
  const T = rows.reduce((t, r) => ({ budget: t.budget + r.budget, act: t.act + r.act, forecast: t.forecast + r.forecast }), { budget: 0, act: 0, forecast: 0 });
  T.diff = T.forecast - T.budget; T.ar = T.budget ? T.act / T.budget * 100 : 0; T.dr = T.budget ? T.diff / T.budget * 100 : 0;
  const contract = B.contract || 0;
  const profit = contract ? contract - T.forecast : null;
  const margin = contract ? profit / contract * 100 : 0;
  const curAmt = contract ? contract * curRate / 100 : 0;
  const vat = vatOf(T.act), vatTotal = T.act + vat;

  const bRows = rows.map(r => {
    const cls = r.diff > 0 ? 'bad' : 'ok';
    const diffTxt = r.diff > 0 ? '▲ +' + won(r.diff) + ' (+' + fg(r.dr) + '%)' : (Math.abs(r.diff) < 1 ? '예산대로' : '▼ ' + won(r.diff) + ' (' + fg(r.dr) + '%)');
    return el('tr', { 'data-cat': r.cat },
      td(el('b', null, r.name)),
      td(r.budget ? won(r.budget) : '미입력', 'n'),
      td(el('div', { class: 'bar' }, el('i', { class: cls, style: 'width:' + Math.min(100, Math.max(0, r.ar)).toFixed(1) + '%' })), 'n'),
      td(won(r.act), 'n'), td(r.budget ? fg(r.ar) + '%' : '—', 'n'), td(r.act ? won(r.forecast) : '—', 'n'),
      td(el('span', { class: 'chip ' + (r.budget ? cls : '') }, r.budget ? diffTxt : '예산 미입력'), 'n'));
  });
  bRows.push(el('tr', { style: 'background:var(--tint);font-weight:800' },
    td('합계'), td(T.budget ? won(T.budget) : '미입력', 'n'), td(T.budget ? fg(T.ar) + '%' : '—', 'n'), td(won(T.act), 'n'), td('', 'n'),
    td(T.act ? won(T.forecast) : '—', 'n'),
    td(el('span', { class: 'chip ' + (T.budget ? (T.diff > 0 ? 'bad' : 'ok') : '') }, T.budget ? (T.diff > 0 ? '▲ +' + won(T.diff) : '▼ ' + won(T.diff)) : '예산 미입력'), 'n')));

  const vatRule = el('div', { class: 'vatrule', id: 'mgr-vat-rule' },
    el('div', { class: 'vr-row vr-head' }, el('span', null, '금액 표시 기준 (3열)'), el('span', { class: 'vr-num' }, '공급가액'), el('span', { class: 'vr-num' }, '부가세 (10%)'), el('span', { class: 'vr-num' }, '합계 (VAT 포함)')),
    el('div', { class: 'vr-row' }, el('span', null, '과세 항목 — 자재·장비·외주·경비'), el('span', { class: 'vr-num' }, '금액 그대로'), el('span', { class: 'vr-num' }, '공급가 × 10% (원 미만 절사)'), el('span', { class: 'vr-num' }, '공급가 + 부가세')),
    el('div', { class: 'vr-row' }, el('span', null, '비과세 — 노무비 · 직영 일당'), el('span', { class: 'vr-num' }, '금액 그대로'), el('span', { class: 'vr-num' }, '0원'), el('span', { class: 'vr-num' }, '금액 그대로')));

  return el('section', { class: 'card', id: 'sec-budget' },
    secHead(1, '실행예산 대비표 (현장 원가)', '집행 = 지금까지 쓴 돈 · 예상 최종 = 집행 누계 ÷ 공정률 · 조회 전용 (편성·수정은 본사)', el('span', { class: 'chip' }, '조회 전용')),
    !B.live ? el('div', { class: 'note warn', id: 'mgr-board-missing', style: 'margin-top:6px' }, '본사 편성 자료(실행예산·도급금액)는 아직 이 화면에 연결되지 않았습니다 — 지금은 현장 기록(노무·장비·경비·공정률) 기준 숫자만 보입니다. (필요한 DB 함수: work/gongmuon_transfer/sql/20261230-8_mgr_bill.sql)') : null,
    el('div', { class: 'note', id: 'mgr-prg-box', style: 'margin-top:6px' },
      el('div', { class: 'row between' }, el('b', null, '이번 달 누계 공정률'), el('span', { class: 'chip or' }, '전월 누계 ' + fg(prevP) + '%')),
      el('div', { style: 'font-size:22px;font-weight:800;margin:4px 0' }, fg(progress) + '%'),
      el('div', { class: 'sub', id: 'mgr-prg-note' }, '금회 기성률 ' + fg(curRate) + '%p = 이번 달 누계 ' + fg(progress) + '% − 전월 누계 ' + fg(prevP) + '%' + (contract ? ' · 도급금액 × ' + fg(curRate) + '% = ' + won(curAmt) + ' (공급가액)' : ''))),
    el('div', { class: 'stats k4', id: 'fin-kpis', style: 'margin-top:10px' },
      stat('공정률', fg(progress) + '%'),
      stat('집행 누계 (실행예산 대비)', won(T.act) + (T.budget ? ' · ' + fg(T.ar) + '%' : '')),
      stat('예상 최종원가', won(T.forecast) + (pr > 0 ? '' : ' (공정률 입력 전)')),
      stat('도급 대비 예상 이익', contract ? won(profit) + ' · ' + fg(margin) + '%' : '도급금액 미연결')),
    el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { id: 'mgr-budget-table' },
      el('thead', null, el('tr', null, ['구분', '실행예산 (원)', '집행률', '집행 누계', '집행률 %', '예상 최종원가', '예산 대비'].map((h, i) => el('th', { class: i >= 1 ? 'n' : null }, h)))),
      el('tbody', null, bRows))),
    T.budget > 0
      ? (T.diff > 0
        ? el('div', { class: 'note bad', id: 'mgr-over-note', style: 'margin-top:10px' }, '이 속도면 준공 때 실행예산을 ', el('b', null, won(T.diff)), ' 넘습니다 — 본사와 단가를 다시 확인하세요.')
        : el('div', { class: 'note ok', id: 'mgr-over-note', style: 'margin-top:10px' }, '예상 최종원가가 실행예산 이내입니다 (' + won(T.diff) + ' 여유).'))
      : el('div', { class: 'note', id: 'mgr-over-note', style: 'margin-top:10px' }, '실행예산은 아직 편성되지 않았습니다 — 편성·수정은 본사가 합니다.'),
    el('div', { class: 'vat3box', id: 'mgr-vat3' },
      el('div', null, el('span', null, '집행 누계 공급가액'), el('b', null, won(T.act))),
      el('div', null, el('span', null, '부가세 (과세분 10% · 원 미만 절사)'), el('b', null, won(vat))),
      el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, won(vatTotal)))),
    vatRule,
    el('div', { class: 'ksub', style: 'margin-top:6px' }, '집행 = 노무비(직영+인력사무소) · 자재비 · 장비비(일대+월대 일할) · 경비(현장 경비+안전관리비) · 외주비(확정 기성). 금액은 공급가액 기준이며 노무비는 부가세 비과세(0원)입니다.'));
}

/* ===================== ② 기성 청구 검토·상신 ===================== */

function flowCard(k, c, canAct) {
  const st = c.status || '청구';
  const review = c.review_amount != null ? Number(c.review_amount) : null;
  const s2 = st === '청구' ? 'on' : 'done', s3 = st === '확정' ? 'done' : (st === '상신' ? 'on' : '');
  const step2 = st === '청구' ? '현장 시공량·사진 확인 후 검토 금액을 적어 본사로 상신합니다'
    : (review != null ? '검토 금액 ' + won(review) + (c.review_name ? ' · ' + c.review_name : '') + (c.reviewed_on ? ' · ' + dshort(c.reviewed_on) : '') + (c.review_memo ? ' · ' + c.review_memo : '') : '검토 완료');
  const step3 = st === '상신' ? '요청 금액 확인 → 승인(지급 확정) 또는 조정·반려 (본사·대표)' : (st === '확정' ? won(c.conf_amount) + ' 지급 확정' : '상신 후 처리');
  const acts = [];
  if (canAct) {
    if (st === '청구') acts.push(el('button', { type: 'button', class: 'btn pri sm', id: 'claim-review-' + c.id, onclick: () => openClaimReviewModal(k, c) }, '현장 검토 완료 · 본사 상신'));
    else if (st === '상신') acts.push(el('span', { class: 'chip warn' }, '본사 승인 대기'));
  }
  return el('div', { class: 'flowcard', id: 'flow-' + c.id, 'data-flow': k.id + '-' + (c.no || '') },
    el('div', { class: 'row between', style: 'gap:6px' },
      el('b', null, (k.vendor || '(업체)') + ' · ' + (c.no || '?') + '회차'), claimChip(c),
      el('span', { class: 'ksub' }, c.claimed_on ? dshort(c.claimed_on) + ' 접수' : '')),
    el('ol', { class: 'flowsteps' },
      el('li', { class: 'done' }, el('b', null, '1 협력업체 청구 접수'), el('em', null, '업체 청구액 ' + won(c.req_amount)), el('span', null, (k.trade || '') + (c.claimed_on ? ' · ' + dshort(c.claimed_on) : ''))),
      el('li', { class: s2 }, el('b', null, '2 현장소장 검토 · 본사 상신'), el('em', null, review != null ? '검토 금액 ' + won(review) : '검토 전'), el('span', null, step2)),
      el('li', { class: s3 }, el('b', null, '3 본사·대표 승인 (지급 확정)'), el('em', null, st === '확정' ? won(c.conf_amount) + ' 확정' : (st === '상신' ? '승인 대기' : '상신 후 처리')), el('span', null, step3))),
    acts.length ? el('div', { class: 'row', style: 'margin-top:6px;gap:6px' }, acts) : null);
}

function flowSection(sid, B, ro) {
  const all = B.subs.reduce((a, k) => a.concat((k.claims || []).map(c => ({ k, c }))), []);
  const byDate = (a, b) => String(b.c.confirmed_on || b.c.reviewed_on || b.c.claimed_on || '').localeCompare(String(a.c.confirmed_on || a.c.reviewed_on || a.c.claimed_on || ''));
  const open = all.filter(x => x.c.status === '청구' || x.c.status === '상신').sort(byDate);
  // 처리 완료 내역 — 승인(확정)·반려 건
  const done = all.filter(x => x.c.status === '확정' || x.c.status === '반려').sort(byDate);
  const canAct = !ro;

  const flowBox = el('div', { id: 'claim-flow-box' }, open.length
    ? open.map(x => flowCard(x.k, x.c, canAct))
    : el('div', { class: 'empty', id: 'claim-flow-empty', style: 'margin-top:8px' }, '처리할 외주 기성 청구가 없습니다 — 협력업체 청구가 접수되면 여기에 3단계 카드로 쌓입니다.'));

  const histRows = done.map(x => {
    const c = x.c, st = c.status;
    const rev = c.review_amount != null ? Number(c.review_amount) : null;
    const v = st === '확정' ? vat3(c.conf_amount) : null;
    return el('tr', { 'data-claim-hist': x.k.id + '-' + (c.no || '') },
      td(c.confirmed_on ? dshort(c.confirmed_on) : (c.reviewed_on ? dshort(c.reviewed_on) : dshort(c.claimed_on || ''))),
      td(el('b', null, x.k.vendor || '(업체)'), ' · ' + (c.no || '?') + '회차'),
      td(won(c.req_amount), 'n'), td(rev != null ? won(rev) : '—', 'n'),
      td(v ? won(v.supply) : '—', 'n'), td(v ? won(v.vat) : '—', 'n'), td(v ? el('b', null, won(v.total)) : '—', 'n'),
      td(st === '확정' ? '승인 · ' + won(c.conf_amount) + ' 지급 확정' : ('반려' + (c.review_memo ? ' — ' + c.review_memo : '')), 'wrap'),
      td(claimChip(c)));
  });
  const tSupply = sum(done.filter(x => x.c.status === '확정'), x => x.c.conf_amount || 0), tv = vat3(tSupply);
  const hist = el('div', null,
    el('div', { class: 'row between', style: 'margin-top:12px' }, el('b', { id: 'claim-history-title' }, '처리 완료 내역 (' + done.length + '건)')),
      done.length ? el('span', { class: 'ksub' }, '반려 건은 승인 금액에서 제외합니다.') : null,
    done.length
      ? el('div', { class: 'scroll', style: 'margin-top:6px' }, el('table', { id: 'claim-history-table' },
        el('thead', null, el('tr', null, ['처리일', '업체 · 회차', '업체 청구액 (공급가)', '소장 검토액 (공급가)', '확정 공급가', '부가세 (10%)', '합계 (VAT 포함)', '처리 결과', '상태'].map((h, i) => el('th', { class: i >= 2 && i <= 6 ? 'n' : null }, h)))),
        el('tbody', null, histRows)))
      : el('div', { class: 'ksub', id: 'claim-history-empty', style: 'margin-top:4px' }, '아직 처리 완료된 기성 청구가 없습니다.'),
    el('div', { class: 'vat3box', id: 'claim-hist-vat3' },
      el('div', null, el('span', null, '확정 합계 — 공급가액'), el('b', null, won(tv.supply))),
      el('div', null, el('span', null, '부가세 (10% · 원 미만 절사)'), el('b', null, won(tv.vat))),
      el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, won(tv.total)))));

  return el('section', { class: 'card', id: 'sec-flow' },
    secHead(2, '기성 청구 검토·상신', '① 협력업체 청구 접수 → ② 현장소장 검토·본사 상신 → ③ 본사·대표 승인 (지급 확정)',
      [canAct ? el('button', { type: 'button', class: 'btn pri sm', id: 'btn-claim-create-so', onclick: () => openClaimCreateModal(sid, B) }, '+ 기성 청구 접수') : null,
        el('span', { class: 'chip ' + (open.length ? 'warn' : 'ok'), id: 'claim-open-chip' }, open.length ? '검토할 청구 ' + open.length + '건' : '검토할 청구 없음')]),
    el('div', { class: 'ksub', style: 'margin-top:6px' }, '협력업체 청구(구두·서류)는 [+ 기성 청구 접수]로 최초 등록(①)하고, 현장 시공량·사진을 확인해 검토 금액을 적어 [현장 검토 완료 · 본사 상신](②)으로 올립니다. 승인(지급 확정)은 본사·대표가 마칩니다.'),
    flowBox, hist);
}

function openClaimCreateModal(sid, B) {
  if (isExec()) return;
  if (!B.subs.length) { flash('이 현장에 등록된 외주 도급계약이 없습니다 — 계약 등록은 본사가 합니다.', 'warn'); return; }
  const sel = el('select', { id: 'mc-contract' }, B.subs.map(k => el('option', { value: k.id }, (k.vendor || '(업체)') + ' · ' + (k.trade || '') + ' · 계약 ' + won(k.amount))));
  const dateInp = el('input', { id: 'mc-date', type: 'date', value: today() });
  const reqInp = moneyInput({ id: 'mc-req', placeholder: '업체 청구액 (공급가액)' });
  const msg = el('div', { class: 'ksub', id: 'mc-msg' });
  const okBtn = el('button', { type: 'button', class: 'btn pri', id: 'mc-submit' }, '기성 청구 접수');
  okBtn.addEventListener('click', async () => {
    const req = unc(reqInp.value);
    if (!req) { flash('청구액을 적어 주세요.', 'warn'); reqInp.focus(); return; }
    okBtn.disabled = true; okBtn.textContent = '접수 중…';
    const r = await mgrClaimCreate({ contractId: sel.value, claimedOn: dateInp.value || today(), req });
    okBtn.disabled = false; okBtn.textContent = '기성 청구 접수';
    if (!r.ok) { msg.textContent = r.message; flash(r.message, 'bad'); return; }
    closeModal();
    flash('기성 청구를 접수했습니다 — ① 협력업체 청구 접수. 검토 후 [현장 검토 완료 · 본사 상신]으로 올려 주세요.');
    await reloadNow();
  });
  openModal('기성 청구 접수 — ① 협력업체 청구 접수', el('div', { class: 'col', style: 'gap:8px', id: 'mc-modal' },
    el('div', { class: 'sub' }, '협력업체가 구두·서류(카톡·PDF)로 청구한 기성을 최초로 등록합니다. 접수 상태에서는 승인(지급 확정)할 수 없고, 현장소장 검토·본사 상신(②)을 거쳐야 본사·대표 승인(③)으로 넘어갑니다.'),
    el('div', { class: 'ksub' }, siteName(sid) + ' · 접수 → 소장 검토·상신 → 본사·대표 승인'),
    el('label', { class: 'f' }, '외주 계약 (업체 · 공종)', sel),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '청구일', dateInp), el('label', { class: 'f' }, '업체 청구액 (공급가액, 원)', reqInp)),
    msg), [el('button', { type: 'button', class: 'btn', id: 'mc-cancel', onclick: closeModal }, '취소'), okBtn]);
  setTimeout(() => reqInp.focus(), 30);
}

function openClaimReviewModal(k, c) {
  if (isExec()) return;
  const rInp = moneyInput({ id: 'mr-review', value: num(c.req_amount) });
  const memoInp = el('input', { id: 'mr-memo', value: c.review_memo || '', placeholder: '검토 메모 (예: 시공량 확인, 중복분 조정)' });
  const diffBox = el('div', { class: 'ksub', id: 'mr-diff' });
  const upd = () => { const v = unc(rInp.value), d = v - (Number(c.req_amount) || 0); diffBox.textContent = '업체 청구액 ' + won(c.req_amount) + ' 대비 ' + (d === 0 ? '같음' : (d > 0 ? '+' : '−') + won(Math.abs(d))) + ' · 공급가액 기준'; };
  rInp.addEventListener('input', upd);
  const msg = el('div', { class: 'ksub', id: 'mr-msg' });
  const okBtn = el('button', { type: 'button', class: 'btn pri', id: 'mr-submit' }, '검토 완료 · 본사 상신');
  okBtn.addEventListener('click', async () => {
    const review = unc(rInp.value);
    if (!review) { flash('검토 금액을 적어 주세요.', 'warn'); rInp.focus(); return; }
    okBtn.disabled = true; okBtn.textContent = '상신 중…';
    const r = await mgrClaimSubmit({ claimId: c.id, review, memo: memoInp.value.trim() });
    okBtn.disabled = false; okBtn.textContent = '검토 완료 · 본사 상신';
    if (!r.ok) { msg.textContent = r.message; flash(r.message, 'bad'); return; }
    closeModal();
    flash((k.vendor || '업체') + ' ' + (c.no || '') + '회차 — 검토 금액 ' + won(review) + '으로 본사에 상신했습니다 (②). 승인·지급 확정은 본사·대표가 합니다.');
    await reloadNow();
  });
  openModal('현장 검토 완료 · 본사 상신 — ' + (k.vendor || '(업체)') + ' ' + (c.no || '') + '회차', el('div', { class: 'col', style: 'gap:8px', id: 'mr-modal' },
    el('div', { class: 'sub' }, '현장 시공량·사진을 확인한 뒤 이번 회차 검토 금액을 적어 본사로 상신합니다. 승인(지급 확정)은 본사·대표가 합니다.'),
    el('div', { class: 'ksub' }, (k.vendor || '') + ' · ' + (k.trade || '') + ' · 계약 ' + won(k.amount) + ' · 접수일 ' + dshort(c.claimed_on || '') + ' · 업체 청구액 ' + won(c.req_amount)),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '검토 금액 (공급가액, 원)', rInp), el('label', { class: 'f', style: 'flex:2 1 220px' }, '검토 메모 (선택)', memoInp)),
    diffBox, msg), [el('button', { type: 'button', class: 'btn', id: 'mr-cancel', onclick: closeModal }, '취소'), okBtn]);
  upd(); setTimeout(() => rInp.focus(), 30);
}

/* ===================== ③ 외주 계약 현황 — 현황 조회 ===================== */

function subStat(k) {
  const conf = sum(k.claims || [], c => c.status === '확정' ? c.conf_amount : 0);
  const paid = sum(k.pays || [], p => p.amount);
  return { conf, paid, unpaid: Math.max(0, conf - paid), bal: Math.max(0, (Number(k.amount) || 0) - paid) };
}

function tableSection(sid, B) {
  const list = B.subs, T = { amt: 0, conf: 0, paid: 0, unpaid: 0 };
  const rows = list.map(k => {
    const st = subStat(k), v = vat3(k.amount);
    T.amt += Number(k.amount) || 0; T.conf += st.conf; T.paid += st.paid; T.unpaid += st.unpaid;
    const sub = (k.claims || []).find(c => c.status === '상신'), req = (k.claims || []).find(c => c.status === '청구');
    const chip = sub ? el('span', { class: 'chip warn' }, '상신 ' + won(sub.review_amount != null ? sub.review_amount : sub.req_amount) + ' · 승인 대기')
      : req ? el('span', { class: 'chip or' }, '청구 접수 · 검토 대기')
        : st.conf > 0 ? el('span', { class: 'chip ok' }, '기성 확정 ' + won(st.conf)) : el('span', { class: 'chip' }, '기성 전');
    return el('tr', { 'data-subrow': k.id },
      td(el('b', null, k.vendor || '(업체)'), el('div', { class: 'ksub' }, k.trade || '')),
      td(won(v.supply), 'n'), td(won(v.vat), 'n'), td(el('b', null, won(v.total)), 'n'),
      td(won(st.conf), 'n'), td(won(st.paid), 'n'),
      td(st.unpaid > 0 ? el('b', { style: 'color:var(--bad)' }, won(st.unpaid)) : el('span', { class: 'ksub' }, '0'), 'n'),
      td(el('b', null, won(st.bal)), 'n'), td(chip));
  });
  const vAmt = vat3(T.amt), vConf = vat3(T.conf), vBal = vat3(Math.max(0, T.amt - T.paid));
  return el('section', { class: 'card', id: 'sec-subk-so' },
    secHead(3, '외주 계약 현황', '계약금액 · 기지급액 · 잔액 조회 (계약 등록·변경은 본사)', el('span', { class: 'chip' }, '현황 조회')),
    list.length
      ? el('div', null,
        el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { id: 'subk-table' },
          el('thead', null, el('tr', null, ['업체 · 공종', '계약 공급가액', '부가세 (10%)', '계약 합계 (VAT 포함)', '기성 확정', '기지급액', '미지급금', '잔액', '상태'].map((h, i) => el('th', { class: i >= 1 && i <= 7 ? 'n' : null }, h)))),
          el('tbody', null, rows),
          el('tfoot', null, el('tr', null, td(el('b', null, '합계 (' + list.length + '건)')), td(el('b', null, won(T.amt)), 'n'), td(el('b', null, won(vAmt.vat)), 'n'), td(el('b', null, won(vAmt.total)), 'n'),
            td(el('b', null, won(T.conf)), 'n'), td(el('b', null, won(T.paid)), 'n'), td(el('b', null, won(T.unpaid)), 'n'), td(el('b', null, won(T.amt - T.paid)), 'n'), td(''))))),
        el('div', { class: 'vat3box', id: 'subk-vat3-amt' },
          el('div', null, el('span', null, '계약 합계 — 공급가액'), el('b', null, won(vAmt.supply))),
          el('div', null, el('span', null, '부가세 (10% · 원미만 절사)'), el('b', null, won(vAmt.vat))),
          el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, won(vAmt.total)))),
        el('div', { class: 'vat3box', id: 'subk-vat3-conf' },
          el('div', null, el('span', null, '기성 확정 — 공급가액'), el('b', null, won(vConf.supply))),
          el('div', null, el('span', null, '부가세 (10% · 원미만 절사)'), el('b', null, won(vConf.vat))),
          el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, won(vConf.total)))),
        el('div', { class: 'row', style: 'gap:4px 18px;margin-top:8px;flex-wrap:wrap' },
          el('span', { class: 'ksub' }, '계약 합계(공급가) ' + won(T.amt)), el('span', { class: 'ksub' }, '기성 확정(공급가) ' + won(T.conf)),
          el('span', { class: 'ksub' }, '기지급 ' + won(T.paid)), el('span', { class: 'ksub' }, '잔액 ' + won(T.amt - T.paid)),
          el('span', { class: 'ksub' }, '잔액 합계(VAT 포함) ' + won(vBal.total)), el('span', { class: 'ksub' }, '미지급 ' + won(T.unpaid))),
        el('div', { class: 'ksub', style: 'margin-top:4px' }, '외주 도급·기성 금액은 공급가액 기준입니다. 부가세 = Math.floor(공급가 × 10%) (원 미만 절사) · 합계(VAT 포함) = 공급가 + 부가세.'))
      : el('div', { class: 'empty', id: 'subk-empty' }, '등록된 외주 도급계약이 없습니다.'));
}

/* ===================== ④ 추가공사 · 설계변경 ===================== */

function openExtraFile(path, title) {
  getSignedUrl(BUCKET.extra, path).then(u => { if (u) window.open(u, '_blank', 'noopener'); })
    .catch(() => flash('첨부 파일을 열지 못했습니다 — 잠시 뒤 다시 시도해 주세요.', 'warn'));
}

function chgSection(sid, B, ro) {
  const list = B.extras.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const canChg = !ro;
  const rows = list.map(c => el('div', { class: 'pend', id: 'chg-' + c.id, 'data-chg': c.id, style: 'margin-top:8px;padding:10px 12px;border:1px solid var(--line);border-radius:12px' },
    el('div', { class: 'row between', style: 'gap:6px' },
      el('b', null, c.title), el('span', { class: 'chip ' + (c.status === '합의' || c.status === '오프라인 정산완료' ? 'ok' : 'warn') }, c.status || '예상'),
      el('span', { class: 'chip or' }, c.reason || '사유 미입력'),
      el('span', { class: 'ksub', style: 'margin-left:auto' }, (c.created_at ? dshort(String(c.created_at).slice(0, 10)) : '') + (c.by_name ? ' · ' + c.by_name : ''))),
    el('div', { class: 'row', style: 'gap:4px 18px;margin-top:4px;flex-wrap:wrap' },
      el('span', null, '예상 ', el('b', null, won(c.est_amt))), el('span', null, '합의 ', el('b', null, won(c.agreed_amt)))),
    el('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
      c.photo_path ? el('button', { type: 'button', class: 'btn sm', id: 'chg-photo-view-' + c.id, onclick: () => openExtraFile(c.photo_path, c.title + ' 현장 사진') }, '현장 사진 ✓') : el('span', { class: 'chip' }, '사진 없음'),
      c.drawing_path ? el('button', { type: 'button', class: 'btn sm', id: 'chg-drawing-view-' + c.id, onclick: () => openExtraFile(c.drawing_path, c.title + ' 도면·지시서') }, '도면·지시서 ✓') : el('span', { class: 'chip' }, '도면 없음')),
    c.memo ? el('div', { class: 'ksub', style: 'margin-top:4px' }, c.memo) : null));

  return el('section', { class: 'card', id: 'sec-chg' },
    secHead(4, '추가공사 · 설계변경', '발주처 지시·현장여건 상이로 늘어난 공사는 근거(사유·금액)를 남겨야 정산에서 인정받습니다',
      canChg ? el('button', { type: 'button', class: 'btn sm', id: 'btn-open-chg', onclick: () => openChgModal(sid) }, '+ 추가공사 · 설계변경 등록') : el('span', { class: 'chip' }, '조회 전용')),
    list.length ? rows : el('div', { class: 'empty', id: 'chg-empty' }, '등록된 추가공사·설계변경이 없습니다.'));
}

function openChgModal(sid) {
  if (isExec()) return;
  const f = {
    title: el('input', { id: 'chg-title', placeholder: '예: 지하층 배수 보강' }),
    reason: el('select', { id: 'chg-reason' }, ['발주처 지시', '현장여건 상이', '설계누락', '기타'].map(v => el('option', { value: v }, v))),
    est: moneyInput({ id: 'chg-est', placeholder: '예상 금액 (원)' }),
    agr: moneyInput({ id: 'chg-agr', placeholder: '합의 금액 (원, 선택)' }),
    status: el('select', { id: 'chg-status' }, ['예상', '협의중', '합의', '오프라인 정산완료'].map(v => el('option', { value: v, selected: v === '예상' }, v))),
    memo: el('input', { id: 'chg-memo', placeholder: '비고 (선택)' }),
  };
  let photoFile = null, drawFile = null;
  const photoName = el('span', { class: 'ksub', id: 'chg-photo-name' }, '선택된 파일 없음');
  const drawName = el('span', { class: 'ksub', id: 'chg-drawing-name' }, '선택된 파일 없음');
  const photoInp = el('input', { id: 'chg-photo', type: 'file', accept: 'image/*', onchange: e => { photoFile = (e.target.files && e.target.files[0]) || null; photoName.textContent = photoFile ? photoFile.name : '선택된 파일 없음'; } });
  const drawInp = el('input', { id: 'chg-drawing', type: 'file', accept: '.pdf,.hwp,.hwpx,.doc,.docx,image/*', onchange: e => { drawFile = (e.target.files && e.target.files[0]) || null; drawName.textContent = drawFile ? drawFile.name : '선택된 파일 없음'; } });
  const msg = el('div', { class: 'ksub', id: 'chg-modal-msg' });
  const okBtn = el('button', { type: 'button', class: 'btn pri', id: 'chg-submit' }, '추가공사 · 설계변경 등록');
  okBtn.addEventListener('click', async () => {
    const title = f.title.value.trim();
    if (!title) { flash('항목명을 적어 주세요.', 'warn'); f.title.focus(); return; }
    const est = unc(f.est.value), agr = unc(f.agr.value), stt = f.status.value;
    if ((stt === '합의' || stt === '오프라인 정산완료') && !agr) { flash('합의 상태면 합의 금액을 적어 주세요.', 'warn'); f.agr.focus(); return; }
    okBtn.disabled = true; okBtn.textContent = '등록 중…';
    let photo_path = null, drawing_path = null;
    if (photoFile) { const up = await uploadExtraFile({ companyId: S.company.id, siteId: sid, kind: 'photo', file: photoFile }); if (!up.ok) { okBtn.disabled = false; okBtn.textContent = '추가공사 · 설계변경 등록'; msg.textContent = up.message; flash(up.message, 'bad'); return; } photo_path = up.path; }
    if (drawFile) { const up = await uploadExtraFile({ companyId: S.company.id, siteId: sid, kind: 'drawing', file: drawFile }); if (!up.ok) { okBtn.disabled = false; okBtn.textContent = '추가공사 · 설계변경 등록'; msg.textContent = up.message; flash(up.message, 'bad'); return; } drawing_path = up.path; }
    const r = await mgrExtraCreate({ site_id: sid, title, reason: f.reason.value, est_amt: est, agreed_amt: agr, status: stt, memo: f.memo.value.trim(), photo_path, drawing_path, by_name: (S.membership && S.membership.name) || '현장소장' });
    okBtn.disabled = false; okBtn.textContent = '추가공사 · 설계변경 등록';
    if (!r.ok) { msg.textContent = r.message; flash(r.message, 'bad'); return; }
    closeModal();
    flash('추가공사·설계변경을 등록했습니다' + (photo_path || drawing_path ? ' — 첨부 사진·도면은 목록 배지에서 확인하세요.' : '.'));
    await reloadNow();
  });
  openModal('+ 추가공사 · 설계변경 등록 — ' + siteName(sid), el('div', { class: 'col', style: 'gap:8px', id: 'chg-modal' },
    el('div', { class: 'sub' }, '발주처 지시·현장여건 상이로 늘어난 공사를 근거와 함께 등록합니다. 현장 사진·도면(변경 지시서)을 붙여 올리면 목록에서 배지로 확인할 수 있고, 합의 금액은 정산·도급에 반영됩니다.'),
    el('div', { class: 'row' },
      el('label', { class: 'f', style: 'flex:2 1 240px' }, '항목명 *', f.title), el('label', { class: 'f' }, '사유', f.reason), el('label', { class: 'f' }, '진행 상태', f.status)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '예상 금액 (원)', f.est), el('label', { class: 'f' }, '합의 금액 (원)', f.agr), el('label', { class: 'f', style: 'flex:2 1 220px' }, '비고', f.memo)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '현장 사진 첨부 (선택)', photoInp, photoName),
      el('label', { class: 'f' }, '도면 · 지시서 첨부 (선택)', drawInp, drawName)),
    msg), [el('button', { type: 'button', class: 'btn', id: 'chg-cancel', onclick: closeModal }, '취소'), okBtn]);
  setTimeout(() => f.title.focus(), 30);
}

/* ===================== 화면 ===================== */

export function viewBillMgr(sid, site) {
  const ro = isExec();   // 대표(현장소장 보기 모드): 열람만 — + 접수·등록·상신 버튼 숨김
  const B = boardOf(sid);
  return [
    budgetSection(sid, site, B),
    flowSection(sid, B, ro),
    tableSection(sid, B),
    chgSection(sid, B, ro),
  ];
}
