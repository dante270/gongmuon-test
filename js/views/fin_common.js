// 현장 원가 · 기성 · 외주 · 추가공사 공통 컴포넌트 (시제품 app.html v4.18 이식, v=20261231-4)
//   · 대표 「원가·기성」(js/views/money.js — 조회 전용) 과 본사 「기성·외주·추가공사」(js/views/bill.js — 편성·승인·지급·등록) 가 같은 골격을 쓴다.
//   · finKpis / vatRule / finRows / subkFlow / subkTable / chgSection / openBudgetModal / openChgModal
import { S } from '../state.js?v=20261231-8';
import { el, dlabel, dshort, num, today, vatOf, fg, unc, moneyInput, flash, openModal, closeModal } from '../util.js?v=20261231-8';
import { updateRow, insertRow, getSignedUrl, uploadExtraFile, saveSiteBudgets, insertBudgetItem, deleteBudgetItem } from '../data.js?v=20261231-8';
import { BUCKET } from '../config.js?v=20261231-8';
import { extraOf } from '../cost.js?v=20261231-8';
import { siteName } from '../derive.js?v=20261231-8';
import { secHead } from './exec_common.js?v=20261231-8';
import { render, reloadNow } from '../shell.js?v=20261231-8';

const N = v => Number(v) || 0;
export const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);
const vat3 = s => { const v = N(s); return { supply: v, vat: vatOf(v), total: v + vatOf(v) }; };

/* ===================== KPI 4칸 (시제품 finKpisHTML) ===================== */

export function finKpis(f) {
  return [
    el('div', { class: 'stat' }, el('span', null, '도급금액 (공급가액 기준)'), el('b', null, num(f.contract), el('small', null, '원')),
      el('em', null, '부가세 별도 ' + num(vatOf(f.contract)) + '원 · 합계(VAT 포함) ' + num(f.contract + vatOf(f.contract)) + '원')),
    el('div', { class: 'stat' }, el('span', null, '실행예산'), el('b', null, num(f.sum.budget), el('small', null, '원')),
      el('em', null, '도급의 ' + (f.contract ? f1(f.sum.budget / f.contract * 100) : '0.0') + '%')),
    el('div', { class: 'stat' }, el('span', null, '집행 누계 (현장 원가)'), el('b', null, num(f.sum.act), el('small', null, '원')),
      el('em', null, '집행률 ' + f1(f.sum.ar) + '%')),
    el('div', { class: 'stat' + (f.sum.diff > 0 ? ' hi' : '') }, el('span', null, '예상 이익'), el('b', null, num(f.profit), el('small', null, '원')),
      el('em', null, '이익률 ' + f1(f.margin) + '% · 예상 원가 ' + num(f.sum.forecast))),
  ];
}

/* ===================== VAT 3열 규칙 (시제품 vatRuleHTML) ===================== */

export function vatRule(f, id) {
  const v = f.vat3sum || { supply: f.sum.act, vat: 0, total: f.sum.act };
  const row = (a, b, c, d2) => el('div', { class: 'vr-row' }, el('span', null, a), el('span', { class: 'vr-num' }, b), el('span', { class: 'vr-num' }, c), el('span', { class: 'vr-num' }, d2));
  return el('div', { class: 'vatrule', id: id || 'vat-rule' },
    row('금액 표시 기준 (3열)', '공급가액', '부가세 (10%)', '합계 (VAT 포함)'),
    row('과세 항목 — 자재·장비·외주·경비', '금액 그대로', '공급가 × 10% (원 미만 절사)', '공급가 + 부가세'),
    row('비과세 — 노무비 · 직영 일당', '금액 그대로', '0원', '금액 그대로'),
    el('div', { class: 'vat3box', id: 'vat3-sum' },
      el('div', null, el('span', null, '집행 누계 공급가액'), el('b', null, num(v.supply) + '원')),
      el('div', null, el('span', null, '부가세 (과세분 10%·절사)'), el('b', null, num(v.vat) + '원')),
      el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, num(v.total) + '원'))),
    el('div', { class: 'ksub' }, '실행예산 대비표의 실행예산·집행·예상 최종원가는 모두 ', el('b', null, '공급가액 기준'), '이며, 부가세 = Math.floor(공급가 × 10%) · 합계 = 공급가 + 부가세로 표시합니다. 직영 일당·노무비는 부가세 비과세(0원)입니다.'));
}

/* ===================== 실행예산 대비표 (시제품 finRowsHTML) ===================== */

export function finRows(f) {
  const rows = f.rows.map(r => {
    const cls = r.diff > 0 ? 'bad' : 'ok';
    const diffTxt = r.diff > 0 ? '▲ +' + num(r.diff) + ' (+' + f1(r.dr) + '%)' : (Math.abs(r.diff) < 1 ? '예산대로' : '▼ ' + num(r.diff) + ' (' + f1(r.dr) + '%)');
    return el('div', { class: 'brow' },
      el('div', { class: 'brow-l' }, el('b', null, r.name), el('span', null, '실행예산 ' + num(r.budget)), r.add ? el('em', null, '확정·반영분 +' + num(r.add)) : null),
      el('div', { class: 'brow-m' }, el('div', { class: 'bar' }, el('i', { class: cls, style: 'width:' + Math.min(100, Math.max(0, r.ar)).toFixed(1) + '%' })),
        el('div', { class: 'brow-meta' }, '집행 ', el('b', null, num(r.act)), ' · ' + f1(r.ar) + '%  |  예상 최종 ', el('b', null, num(r.forecast)))),
      el('div', { class: 'brow-r' }, el('span', { class: 'chip ' + cls }, diffTxt)));
  });
  const s = f.sum, totCls = s.diff > 0 ? 'bad' : 'ok';
  rows.push(el('div', { class: 'brow total' },
    el('div', { class: 'brow-l' }, el('b', null, '합계'), el('span', null, '실행예산 ' + num(s.budget))),
    el('div', { class: 'brow-m' }, el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.min(100, Math.max(0, s.ar)).toFixed(1) + '%' })),
      el('div', { class: 'brow-meta' }, '집행 ', el('b', null, num(s.act)), ' · ' + f1(s.ar) + '%  |  예상 최종 ', el('b', null, num(s.forecast)))),
    el('div', { class: 'brow-r' }, el('span', { class: 'chip ' + totCls }, (s.diff > 0 ? '▲ +' : '▼ ') + num(s.diff) + ' (' + f1(s.dr) + '%)'))));
  rows.push(s.diff > 0
    ? el('div', { class: 'note bad', style: 'margin-top:10px' }, '이 속도면 준공 때 실행예산을 ', el('b', null, num(s.diff) + '원'), ' 넘습니다 — 단가를 다시 확인하세요.')
    : el('div', { class: 'note ok', style: 'margin-top:10px' }, '예상 최종원가가 실행예산 이내입니다 (' + num(s.diff) + '원).'));
  rows.push(vatRule(f));
  return rows;
}

/* ===================== 외주 기성 3단계 (청구 → 상신 → 승인) ===================== */

export function claimStageChip(st) {
  if (st === '확정') return el('span', { class: 'chip ok' }, '③ 승인 · 지급 확정');
  if (st === '반려') return el('span', { class: 'chip bad' }, '반려');
  if (st === '상신') return el('span', { class: 'chip warn' }, '② 현장 검토 완료 · 본사 상신');
  return el('span', { class: 'chip or' }, '① 협력업체 청구 접수');
}

async function approveClaim(btn, c, x) {
  const amt = x.review_amount != null && x.review_amount !== '' ? N(x.review_amount) : N(x.req_amount);
  if (!window.confirm(x.no + '회 기성 청구(검토 ' + num(amt) + '원)를 승인해 지급 확정할까요?')) return;
  btn.disabled = true;
  const r = await updateRow('sub_claims', x.id, { status: '확정', conf_amount: amt, confirmed_on: today() });
  if (!r.ok) { btn.disabled = false; flash(r.message, 'bad'); return; }
  flash(c.v.name + ' ' + x.no + '회 기성 ' + num(amt) + '원을 승인(지급 확정)했습니다.');
  await reloadNow();
}

function openClaimDecision(c, x) {
  const def = x.review_amount != null && x.review_amount !== '' ? N(x.review_amount) : N(x.req_amount);
  const amtInp = moneyInput({ id: 'cd-amount', value: num(def), 'aria-label': '확정 금액 (공급가액)' });
  const memoInp = el('input', { id: 'cd-memo', placeholder: '예: 물량 조정 / 중복 청구', 'aria-label': '조정·반려 사유' });
  const msg = el('div', { class: 'ksub', id: 'cd-msg' }, '업체 청구액 ' + num(x.req_amount) + '원 · 소장 검토액 ' + num(def) + '원 (공급가액 기준)');
  const rejectBtn = el('button', { type: 'button', class: 'btn', id: 'cd-reject', onclick: async ev => {
    const why = memoInp.value.trim();
    if (!why) { flash('반려 사유를 적어 주세요.', 'warn'); memoInp.focus(); return; }
    if (!window.confirm(x.no + '회 청구를 반려할까요? 현장소장이 다시 검토·상신할 수 있습니다.')) return;
    ev.target.disabled = true;
    const r = await updateRow('sub_claims', x.id, { status: '반려', conf_amount: 0, confirmed_on: null, review_memo: why });
    if (!r.ok) { ev.target.disabled = false; flash(r.message, 'bad'); return; }
    closeModal(); flash(x.no + '회 청구를 반려했습니다.'); await reloadNow();
  } }, '반려');
  const okBtn = el('button', { type: 'button', class: 'btn pri', id: 'cd-approve', onclick: async ev => {
    const amt = Math.round(unc(amtInp.value));
    if (!(amt > 0)) { flash('확정 금액을 적어 주세요.', 'warn'); amtInp.focus(); return; }
    ev.target.disabled = true;
    const patch = { status: '확정', conf_amount: amt, confirmed_on: today() };
    const why = memoInp.value.trim(); if (why) patch.review_memo = why;
    const r = await updateRow('sub_claims', x.id, patch);
    if (!r.ok) { ev.target.disabled = false; flash(r.message, 'bad'); return; }
    closeModal(); flash(x.no + '회 기성 ' + num(amt) + '원을 조정 승인(지급 확정)했습니다.'); await reloadNow();
  } }, '조정 승인 (지급 확정)');
  openModal('기성 조정 · 반려 — ' + c.v.name + ' ' + x.no + '회차', el('div', { class: 'col', style: 'gap:8px', id: 'cd-modal' },
    el('div', { class: 'sub' }, '요청 금액을 확인해 그대로 승인하거나, 금액을 조정해 승인하거나, 사유를 적어 반려합니다. 승인하면 지급 확정(확정 기성)으로 잡힙니다.'),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '확정 금액 (공급가액, 원)', amtInp), el('label', { class: 'f', style: 'flex:2 1 220px' }, '조정 · 반려 사유', memoInp)), msg),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), rejectBtn, okBtn]);
}

export function subkFlow(cs, opts = {}) {
  const hq = opts.mode === 'hq';
  const open = [];
  for (const c of cs) for (const x of c.claims) if (x.status === '청구' || x.status === '상신') open.push({ c, x });
  open.sort((a, b) => (String(a.x.claimed_on || '') < String(b.x.claimed_on || '') ? 1 : -1));
  const cards = open.length ? open.map(({ c, x }) => {
    const rev = x.review_amount != null && x.review_amount !== '' ? N(x.review_amount) : null;
    const thisAmt = x.status === '확정' ? N(x.conf_amount) : (rev != null ? rev : N(x.req_amount));
    const acts = hq
      ? (x.status === '상신'
        ? el('div', { class: 'pend-actions', style: 'margin-left:auto' },
          el('button', { type: 'button', class: 'btn sm', id: 'claim-decide-' + c.id + '-' + x.no, onclick: () => openClaimDecision(c, x) }, '조정 / 반려'),
          el('button', { type: 'button', class: 'btn pri sm', id: 'claim-approve-' + c.id + '-' + x.no, onclick: ev => approveClaim(ev.target, c, x) }, '승인 (지급 확정)'))
        : el('div', { class: 'pend-actions', style: 'margin-left:auto' }, el('span', { class: 'chip or' }, '현장소장 검토 대기')))
      : null;
    return el('section', { class: 'pend', style: 'margin-top:8px', 'data-claim': c.id + '-' + x.no },
      el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, x.no + '회차 · ' + c.v.name), claimStageChip(x.status),
        el('span', { class: 'ksub' }, dlabel(x.claimed_on || '') + (x.reviewed_on ? ' · 검토 ' + dlabel(x.reviewed_on) : '')),
        el('span', { class: 'ksub', style: 'margin-left:auto' }, (c.k.trade || ''))),
      el('div', { class: 'pend-nums' }, el('span', null, '계약금액 ', el('b', null, num(c.amt) + '원')), el('span', null, '기지급 ', el('b', null, num(c.paid) + '원')),
        el('span', null, '업체 청구 ', el('b', null, num(x.req_amount) + '원')), el('span', null, '이번 반영 ', el('b', null, num(thisAmt) + '원')),
        el('span', null, '반영 후 잔액 ', el('b', { class: c.amt - c.paid - thisAmt < 0 ? 'bad' : null }, num(c.amt - c.paid - thisAmt) + '원'))),
      (x.review_memo || x.review_name) ? el('div', { class: 'ksub' }, '검토 메모: ' + (x.review_memo || '') + (x.review_name ? ' · ' + x.review_name : '')) : null,
      hq ? acts : el('div', { class: 'ksub' }, '대표 · 보기 전용 — 승인·반려·지급 처리는 본사 [기성·외주·추가공사]에서 합니다.'));
  }) : [el('div', { class: 'empty', style: 'margin-top:8px' }, '처리할 외주 기성 청구가 없습니다 — 협력업체 청구가 접수되면 여기에 3단계 카드로 쌓입니다.')];

  const done = [];
  for (const c of cs) for (const x of c.claims) if (x.status === '확정' || x.status === '반려') done.push({ c, x });
  done.sort((a, b) => (String(a.x.confirmed_on || a.x.claimed_on || '') < String(b.x.confirmed_on || b.x.claimed_on || '') ? 1 : -1));
  const hist = el('div', { class: 'claim-hist', id: 'claim-history' },
    el('div', { class: 'claim-hist-hd' }, el('b', { class: 'mlbl' }, '처리 완료 내역 (승인 · 반려 이력)'), el('span', { class: 'ksub' }, '최근 처리 순 · ' + done.length + '건')),
    done.length ? el('div', { class: 'scroll', style: 'margin-top:6px' },
      el('table', { class: 'tbl claim-hist-tbl', id: 'claim-history-table' },
        el('thead', null, el('tr', null, ['처리일', '업체 · 회차', '업체 청구액 (공급가)', '소장 검토액 (공급가)', '확정 공급가', '부가세 (10%)', '합계 (VAT 포함)', '최종 확정액 / 반려 사유'].map((h, i) => el('th', { class: i >= 2 && i <= 6 ? 'n' : null }, h)))),
        el('tbody', null, done.map(({ c, x }) => {
          const ok = x.status === '확정', v = ok ? vat3(x.conf_amount) : null;
          return el('tr', { 'data-claim-hist': c.id + '-' + x.no },
            el('td', null, dlabel(x.confirmed_on || x.reviewed_on || x.claimed_on || '')),
            el('td', null, el('b', null, c.v.name), ' · ' + x.no + '회차'),
            el('td', { class: 'n' }, num(x.req_amount)), el('td', { class: 'n' }, x.review_amount != null ? num(x.review_amount) : '—'),
            el('td', { class: 'n' }, v ? num(v.supply) : '—'), el('td', { class: 'n' }, v ? num(v.vat) : '—'), el('td', { class: 'n' }, el('b', null, v ? num(v.total) + '원' : '—')),
            el('td', { class: 'n wrap' }, ok ? el('b', null, num(x.conf_amount) + '원') : el('b', { style: 'color:var(--bad)' }, '반려'), x.review_memo ? el('div', { class: 'ksub' }, '사유: ' + x.review_memo) : null));
        })))) : el('div', { class: 'empty', style: 'margin-top:6px' }, '아직 처리 완료된 기성 청구가 없습니다 — 승인(지급 확정) 또는 반려하면 여기에 처리 결과가 남습니다.'));
  return [...cards, hist];
}

/* ===================== 협력업체별 계약·기성·지급 현황 표 ===================== */

export function subkTable(cs, opts = {}) {
  const hq = opts.mode === 'hq' && typeof opts.onPay === 'function';
  if (!cs.length) return [el('div', { class: 'empty' }, '등록된 외주 도급계약이 없습니다.')];
  const tot = { amt: 0, conf: 0, paid: 0, unpaid: 0 };
  const rows = cs.map(c => {
    tot.amt += c.amt; tot.conf += c.conf; tot.paid += c.paid; tot.unpaid += c.unpaid;
    const v = vat3(c.amt), lastPay = c.pays[c.pays.length - 1];
    const sub = c.claims.filter(x => x.status === '상신'), wait = c.claims.filter(x => x.status === '청구' || x.status === '상신');
    const chip = sub.length ? el('span', { class: 'chip warn' }, '상신 ' + num(sub[0].review_amount != null ? sub[0].review_amount : sub[0].req_amount) + '원 · 승인 대기')
      : wait.length ? el('span', { class: 'chip or' }, '청구 접수 · 검토 대기')
        : c.conf > 0 ? el('span', { class: 'chip ok' }, '기성 확정 ' + num(c.conf) + '원') : el('span', { class: 'chip' }, '기성 전');
    return el('tr', { 'data-subrow': c.id },
      el('td', null, el('b', null, c.v.name), el('br'), el('span', { class: 'ksub' }, c.k.trade || '')),
      el('td', { class: 'n' }, num(v.supply)), el('td', { class: 'n' }, num(v.vat)), el('td', { class: 'n' }, el('b', null, num(v.total))),
      el('td', { class: 'n' }, num(c.conf)),
      el('td', { class: 'n' }, num(c.paid), lastPay ? el('br') : null, lastPay ? el('span', { class: 'ksub' }, '최근 ' + lastPay.paid_on + ' ' + num(lastPay.amount)) : null),
      el('td', { class: 'n' }, c.unpaid > 0 ? el('b', { class: 'bad' }, num(c.unpaid)) : el('span', { class: 'ksub' }, '0')),
      el('td', { class: 'n' }, el('b', null, num(c.amt - c.paid))),
      el('td', { class: 'wrap' }, chip, c.unpaid > 0 ? el('br') : null, c.unpaid > 0 ? el('span', { class: 'chip warn' }, '미지급 · 본사 송금 대기') : null),
      hq ? el('td', null, el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
        c.unpaid > 0 ? el('button', { type: 'button', class: 'btn pri sm', id: 'btn-pay-' + c.id, onclick: () => opts.onPay(c) }, '지급 처리') : null,
        el('button', { type: 'button', class: 'btn sm', id: 'btn-chg-' + c.id, onclick: () => opts.onChange && opts.onChange(c) }, '변경계약'))) : null);
  });
  const vAmt = vat3(tot.amt), vConf = vat3(tot.conf), vBal = vat3(Math.max(0, tot.amt - tot.paid));
  const box = (id, label, v) => el('div', { class: 'vat3box', id, style: 'margin-top:8px' },
    el('div', null, el('span', null, label + ' — 공급가액'), el('b', null, num(v.supply) + '원')),
    el('div', null, el('span', null, '부가세 (10% · 원미만 절사)'), el('b', null, num(v.vat) + '원')),
    el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, num(v.total) + '원')));
  const heads = ['업체 · 공종', '계약 공급가액', '부가세 (10%)', '계약 합계 (VAT 포함)', '기성 확정', '기지급액', '미지급금', '잔액', '상태'];
  if (hq) heads.push('');
  return [
    el('div', { class: 'scroll' }, el('table', { class: 'tbl', id: 'subk-table' },
      el('thead', null, el('tr', null, heads.map((h, i) => el('th', { class: i >= 1 && i <= 7 ? 'n' : null }, h)))),
      el('tbody', null, rows))),
    box('subk-vat3-amt', '계약 합계', vAmt), box('subk-vat3-conf', '기성 확정', vConf),
    el('div', { class: 'flow-nums', style: 'margin-top:8px' },
      el('span', null, '계약 합계(공급가) ', el('b', null, num(tot.amt) + '원')), el('span', null, '기성 확정(공급가) ', el('b', null, num(tot.conf) + '원')),
      el('span', null, '기지급 ', el('b', null, num(tot.paid) + '원')), el('span', null, '잔액 ', el('b', null, num(tot.amt - tot.paid) + '원')),
      el('span', null, '잔액 합계(VAT 포함) ', el('b', null, num(vBal.total) + '원')),
      el('span', null, '미지급(확정−지급) ', el('b', { class: tot.unpaid > 0 ? 'warn' : null, id: 'subk-unpaid-total' }, num(tot.unpaid) + '원'))),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '외주 도급·기성 금액은 공급가액 기준입니다. 부가세 = Math.floor(공급가 × 10%) (원 미만 절사) · 합계(VAT 포함) = 공급가 + 부가세.'),
  ];
}

/* ===================== 추가공사 · 설계변경 (시제품 chgSectionHTML) ===================== */

function openExtraFile(path) {
  getSignedUrl(BUCKET.extra, path).then(u => { if (u) window.open(u, '_blank', 'noopener'); })
    .catch(() => flash('첨부 파일을 열지 못했습니다 — 잠시 뒤 다시 시도해 주세요.', 'warn'));
}

export function chgSection(sid, opts = {}) {
  const hq = opts.mode === 'hq';
  const list = extraOf(sid).slice().sort((a, b) => (String(a.created_at || '') < String(b.created_at || '') ? 1 : -1));
  const head = secHead(opts.num || 3, '추가공사 · 설계변경', '발주처 지시·현장여건 상이로 늘어난 공사는 근거(사유·금액)를 남겨야 정산에서 인정받습니다',
    hq ? el('button', { type: 'button', class: 'btn sm', id: 'btn-open-chg', onclick: () => openChgModal(sid) }, '+ 추가공사 · 설계변경 등록') : el('span', { class: 'chip' }, '조회 전용'));
  if (!list.length) return el('section', { class: 'card', id: 'sec-chg' }, head, el('div', { class: 'empty' }, '등록된 추가공사·설계변경이 없습니다.'));
  const rows = list.map(c => el('div', { class: 'pend', style: 'margin-top:8px' },
    el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, c.title || '추가공사'),
      (c.status === '합의' || c.status === '오프라인 정산완료') ? el('span', { class: 'chip ok' }, c.status) : el('span', { class: 'chip warn' }, c.status || '협의중'),
      c.reason ? el('span', { class: 'chip or' }, c.reason) : null,
      el('span', { class: 'ksub', style: 'margin-left:auto' }, dlabel(String(c.created_at || '').slice(0, 10)) + (c.by_name ? ' · ' + c.by_name : ''))),
    el('div', { class: 'pend-nums' }, el('span', null, '예상 ', el('b', null, num(c.est_amt) + '원')), el('span', null, '합의 ', el('b', null, num(c.agreed_amt) + '원'))),
    el('div', { class: 'row', style: 'gap:6px;margin-top:6px' },
      c.photo_path ? (hq ? el('button', { type: 'button', class: 'btn sm', id: 'chg-photo-view-' + c.id, onclick: () => openExtraFile(c.photo_path) }, '현장 사진 ✓') : el('span', { class: 'chip ok' }, '현장 사진 ✓')) : el('span', { class: 'chip' }, '사진 없음'), ' ',
      c.drawing_path ? (hq ? el('button', { type: 'button', class: 'btn sm', id: 'chg-drawing-view-' + c.id, onclick: () => openExtraFile(c.drawing_path) }, '도면·지시서 ✓') : el('span', { class: 'chip ok' }, '도면·지시서 ✓')) : el('span', { class: 'chip' }, '도면 없음')),
    c.memo ? el('div', { class: 'ksub' }, c.memo) : null));
  return el('section', { class: 'card', id: 'sec-chg' }, head, ...rows);
}

export function openChgModal(sid) {
  const f = {
    title: el('input', { id: 'chg-title', placeholder: '예: 지하층 배수 보강' }),
    reason: el('select', { id: 'chg-reason' }, ['발주처 지시', '현장여건 상이', '설계누락', '기타'].map(v => el('option', { value: v }, v))),
    est: moneyInput({ id: 'chg-est', placeholder: '예상 금액 (원)' }),
    agr: moneyInput({ id: 'chg-agr', placeholder: '합의 금액 (원, 선택)' }),
    status: el('select', { id: 'chg-status' }, ['예상', '협의중', '합의', '오프라인 정산완료'].map(v => el('option', { value: v, selected: v === '예상' }, v))),
    memo: el('input', { id: 'chg-memo', placeholder: '비고 (선택)' }),
  };
  let photoFile = null, drawFile = null;
  const photoName = el('span', { class: 'ksub' }, '선택된 파일 없음');
  const drawName = el('span', { class: 'ksub' }, '선택된 파일 없음');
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
    const r = await insertRow('extra_works', { company_id: S.company.id, site_id: sid, title, reason: f.reason.value, est_amt: est, agreed_amt: agr, status: stt, memo: f.memo.value.trim() || null, photo_path, drawing_path, by_name: (S.membership && S.membership.name) || '본사' });
    okBtn.disabled = false; okBtn.textContent = '추가공사 · 설계변경 등록';
    if (!r.ok) { msg.textContent = r.message; flash(r.message, 'bad'); return; }
    closeModal();
    flash('추가공사·설계변경을 등록했습니다.' + (photo_path || drawing_path ? ' — 첨부 사진·도면은 목록 배지에서 확인하세요.' : ''));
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

/* ===================== 실행예산 편성·수정 모달 (시제품 budgetEdit + 테스트본 단가표) ===================== */

const BUD_ITEMS = [['labor', '노무비'], ['mat', '자재비'], ['equip', '장비비'], ['exp', '경비'], ['sub', '외주비']];

export function openBudgetModal(sid, site, opts = {}) {
  const contract = N(site.amount);
  const D = S.data.budgets.filter(b => b.site_id === sid);
  const m = {};
  for (const [k] of BUD_ITEMS) { const b = D.find(x => x.cat === k); m[k] = b ? N(b.budget) : 0; }
  const sumOf = () => BUD_ITEMS.reduce((t, [k]) => t + N(m[k]), 0);
  const amtInputs = {}, pctInputs = {};
  const sumBox = el('div', { class: 'budsum', id: 'budSum' });
  const paintSum = () => {
    const s = sumOf(), rate = contract ? s / contract * 100 : 0, profit = contract - s, margin = contract ? profit / contract * 100 : 0;
    sumBox.replaceChildren(
      el('div', null, el('span', null, '합계 실행예산'), el('b', { id: 'budTotalAmt' }, num(s) + '원')),
      el('div', { class: 'hi' }, el('span', null, '도급 대비 실행률'), el('b', { id: 'budTotalRate' }, f1(rate) + '%')),
      el('div', { class: profit < 0 ? 'neg' : null }, el('span', null, '예상 이익 (도급 − 실행예산)'), el('b', { id: 'budProfit' }, num(profit) + '원')),
      el('div', { class: margin < 0 ? 'neg' : null }, el('span', null, '이익률'), el('b', { id: 'budMargin' }, f1(margin) + '%')));
    for (const [k] of BUD_ITEMS) if (pctInputs[k]) pctInputs[k].value = contract ? String(Math.round(N(m[k]) / contract * 1000) / 10) : '0';
  };
  BUD_ITEMS.forEach(([k, name]) => {
    pctInputs[k] = el('input', { type: 'text', inputmode: 'decimal', id: 'budPct_' + k, 'aria-label': name + ' 도급 대비 %', value: contract ? String(Math.round(N(m[k]) / contract * 1000) / 10) : '0',
      oninput: e => { const pct = Number(String(e.target.value).replace(/[^\d.]/g, '')) || 0; m[k] = Math.round(contract * pct / 100); if (amtInputs[k]) amtInputs[k].value = m[k] ? num(m[k]) : ''; paintSum(); } });
    amtInputs[k] = el('input', { type: 'text', inputmode: 'numeric', id: 'bud_' + k, 'aria-label': name + ' 금액 원', value: m[k] ? num(m[k]) : '',
      oninput: e => { const amt = Math.round(Number(String(e.target.value).replace(/[^\d]/g, '')) || 0); m[k] = amt; const fmt = amt ? num(amt) : ''; if (e.target.value !== fmt) e.target.value = fmt; paintSum(); } });
  });
  paintSum();
  const budgetSampleCsv = () => '구분,항목,금액,단위\n' +
    '예산,노무비,' + Math.round(contract * 0.22) + ',\n예산,자재비,' + Math.round(contract * 0.31) + ',\n예산,장비비,' + Math.round(contract * 0.06) + ',\n예산,경비,' + Math.round(contract * 0.03) + ',\n예산,외주비,' + Math.round(contract * 0.31) + ',\n';
  const csvArea = el('textarea', { class: 'budcsv', id: 'budCsv', 'aria-label': '내역서 CSV', rows: '4' });
  const modalBody = el('div', { class: 'col', style: 'gap:8px', id: 'bud-modal' },
    el('div', { class: 'mlbl' }, '① 실행예산 편성 — 도급 대비 % · 금액'),
    el('div', { class: 'budtop' },
      el('div', { class: 'budcontract' }, el('span', null, '도급금액'), el('b', null, num(contract) + '원')),
      el('label', { class: 'budtarget' }, el('span', null, '목표 실행률 (%)'), el('input', { type: 'text', inputmode: 'decimal', id: 'budRate', 'aria-label': '목표 실행률 %', value: contract ? String(Math.round(sumOf() / contract * 1000) / 10) : '0',
        oninput: e => {
          const rate = Math.max(0, Math.min(100, Number(String(e.target.value).replace(/[^\d.]/g, '')) || 0));
          const w = BUD_ITEMS.map(([k]) => N(m[k])); let ws = w.reduce((a, b) => a + b, 0);
          if (!(ws > 0)) { ws = 93; w.splice(0, w.length, 22, 31, 6, 3, 31); }
          const total = Math.round(contract * rate / 100); const step = total >= 5000000 ? 10000 : (total >= 500000 ? 1000 : 1); let acc = 0;
          BUD_ITEMS.forEach(([k], i) => { let amt; if (i === BUD_ITEMS.length - 1) amt = Math.max(0, total - acc); else { amt = Math.round(total * w[i] / ws / step) * step; acc += amt; } m[k] = amt; amtInputs[k].value = amt ? num(amt) : ''; });
          paintSum();
        } })),
      el('div', { class: 'budpresets' }, [80, 85, 90, 93].map(pr => el('button', { type: 'button', class: 'btn sm', onclick: () => { const rEl = document.getElementById('budRate'); if (rEl) { rEl.value = String(pr); rEl.dispatchEvent(new Event('input')); } } }, pr + '%')))),
    el('div', { class: 'ksub', style: 'margin-top:-4px' }, '목표 실행률을 바꾸면 ', el('b', null, '현재 비중대로'), ' 5개 항목에 자동 배분됩니다 · 항목의 ', el('b', null, '%'), '와 ', el('b', null, '금액(원)'), '은 서로 자동으로 계산됩니다.'),
    el('div', { class: 'budmain' }, el('div', { class: 'budhead' }, el('span', null, '항목'), el('span', null, '도급 대비 %'), el('span', null, '금액 (원)')),
      el('div', { class: 'budrows' }, BUD_ITEMS.map(([k, name]) => el('div', { class: 'budrow' }, el('label', { for: 'budPct_' + k }, name), pctInputs[k], amtInputs[k]))),
      sumBox),
    el('div', { class: 'mlbl' }, '② 샘플 내역서(CSV) 불러오기'),
    csvArea,
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn sm', id: 'btn-bud-sample', onclick: () => { csvArea.value = budgetSampleCsv(); flash('샘플 내역서(CSV)를 채웠습니다 — [내역서 반영]을 누르면 항목별 금액에 반영됩니다.'); } }, '샘플 내역서(CSV) 채우기'), el('button', { type: 'button', class: 'btn sm', id: 'btn-bud-apply', onclick: () => {
      const keys = { '노무비': 'labor', '자재비': 'mat', '장비비': 'equip', '경비': 'exp', '외주비': 'sub' }; let n = 0;
      String(csvArea.value || '').split(/\r?\n/).forEach(ln => { const c = ln.split(',').map(x => x.trim()); if (c.length < 3 || c[0] !== '예산' || !keys[c[1]]) return; const v = Math.round(Number(String(c[2]).replace(/[^\d]/g, '')) || 0); if (v > 0) { m[keys[c[1]]] = v; amtInputs[keys[c[1]]].value = num(v); n++; } });
      paintSum(); flash(n ? '내역서의 예산 행 ' + n + '개를 ① 항목별 금액에 반영했습니다.' : '반영할 예산 행이 없습니다 — 샘플 내역서(CSV)를 먼저 채워 보세요.', n ? 'ok' : 'warn');
    } }, '내역서 반영'), el('span', { class: 'ksub' }, '내역서의 예산 행이 ① 항목별 금액에 반영됩니다')),
    el('div', { class: 'note or' }, '저장하면 ', el('b', null, '실행예산 대비표'), '와 ', el('b', null, '예상 이익·이익률'), '이 즉시 바뀝니다.'));

  // ② 실행예산 단가표 (영수증 단가 초과 경고 기준) — 테스트본 기능 유지
  const items = S.data.budgetItems.filter(b => b.site_id === sid);
  const itName = el('input', { id: 'bi-name', placeholder: '예: 철근 D13' });
  const itSpec = el('input', { id: 'bi-spec', placeholder: 'SD400' });
  const itUnit = el('input', { id: 'bi-unit', placeholder: '톤' });
  const itPrice = moneyInput({ id: 'bi-price', placeholder: '920,000' });
  const itemTable = el('div', { style: 'margin-top:6px' },
    items.length
      ? el('div', { class: 'scroll' },
        el('table', { class: 'tbl', id: 'bi-table' },
          el('thead', null, el('tr', null, el('th', null, '품목'), el('th', null, '규격'), el('th', null, '단위'), el('th', { class: 'n' }, '실행예산 단가 (원)'), el('th', null, ''))),
          el('tbody', null, items.map(b => el('tr', null,
            el('td', null, b.name), el('td', null, b.spec || '—'), el('td', null, b.unit || '—'), el('td', { class: 'n' }, num(b.unit_price)),
            el('td', null, el('button', { type: 'button', class: 'btn sm bad', onclick: async ev => { ev.target.disabled = true; const r = await deleteBudgetItem(b); if (!r.ok) flash(r.message, 'bad'); await reloadNow(); } }, '삭제')))))))
      : el('div', { class: 'ksub' }, '등록된 단가표 품목이 없습니다.'));
  const addItem = el('button', { type: 'button', class: 'btn dark sm', id: 'bi-add', onclick: async ev => {
    if (!itName.value.trim()) { flash('품목명을 적어 주세요.', 'warn'); return; }
    ev.target.disabled = true;
    const res = await insertBudgetItem({ company_id: S.company.id, site_id: sid, cat: 'mat', name: itName.value.trim(), spec: itSpec.value.trim() || null, unit: itUnit.value.trim() || null, unit_price: Math.max(0, unc(itPrice.value)) });
    ev.target.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    flash('실행예산 단가표에 넣었습니다 — 영수증 단가가 이보다 비싸면 경고합니다.'); await reloadNow();
  } }, '단가표에 추가');
  modalBody.append(
    el('div', { class: 'mlbl', style: 'margin-top:6px' }, '② 실행예산 단가표 — 영수증·거래명세서 단가 대조 (영수증 탭)'),
    itemTable,
    el('div', { class: 'row', style: 'align-items:end' }, el('label', { class: 'f' }, '품목', itName), el('label', { class: 'f' }, '규격', itSpec), el('label', { class: 'f' }, '단위', itUnit), el('label', { class: 'f' }, '단가 (원)', itPrice), addItem));

  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'btn-save-budget', onclick: async () => {
    saveBtn.disabled = true; saveBtn.textContent = '저장 중…';
    const rows = BUD_ITEMS.map(([cat, name]) => ({ cat, name, budget: Math.max(0, Math.round(N(m[cat]))) }));
    const res = await saveSiteBudgets(sid, S.company.id, rows);
    saveBtn.disabled = false; saveBtn.textContent = '실행예산 저장';
    if (!res.ok) { flash(res.message, 'bad'); return; }
    closeModal();
    flash('실행예산을 저장했습니다 — 합계 ' + num(rows.reduce((s, x) => s + x.budget, 0)) + '원.');
    await reloadNow();
  } }, '실행예산 저장');
  openModal('실행예산 편성·수정', modalBody, [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), saveBtn]);
}
