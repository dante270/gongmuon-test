// 경비·영수증 탭 (v=20261231-3)
//   · 현장소장: 시제품 v4.18 「① 경비 등록 → ② 내가 올린 경비(공무 5분류 소계)」 (v=20261231-3 이식 유지)
//   · 본사(hq)·대표(보기 전용): 시제품 viewReceiptHq 구조 그대로 —
//       sitebar + 「경비·영수증」 + jumpchips 3 +
//       ① 소장 경비 확인 · 정산 (expense_receipts 확인 대기 카드: [정산 승인] / [금액 조정 · 사유 메모] / [수정 요청] / 영수증 보기)
//       ② 영수증·거래명세서 자동입력 (receipt_docs: 사진 → 품목·단가 확인 → [문서 저장] → [실행예산에 반영] → 본사 승인)
//       ③ 최근 경비·영수증 (기간·공무 분류·결제수단·검색 필터 · 공무 5분류 소계 · 세무 제출용 CSV · 증빙 철 인쇄)
import { S } from '../state.js?v=20261231-3';
import { uploadDocPhoto, insertReceiptDoc, deleteReceiptDoc, reflectReceiptDoc, uploadReceiptAndInsert, getSignedUrl, setReceiptStatus, setReceiptDocStatus } from '../data.js?v=20261231-3';
import { el, col, stat, table, td, dlabel, dshort, today, won, num, vatOf, unc, moneyInput, flash, downloadCsv, openModal, closeModal } from '../util.js?v=20261231-3';
import { isHQ, isExec, mySites, siteById, siteName } from '../derive.js?v=20261231-3';
import { RECEIPT_DOC_TYPES, RECEIPT_TARGETS, RECEIPT_STATUS } from '../config.js?v=20261231-3';
import { render, reloadNow } from '../shell.js?v=20261231-3';
import { secHead, jumpChips, siteBarHTML } from './exec_common.js?v=20261231-3';

const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
const fg1 = n => (Math.round(n * 10) / 10).toFixed(1);

export function viewReceipt() {
  // 시제품 v4.18: 현장소장은 「경비 등록 → 내가 올린 경비(공무 5분류 소계)」 화면, 본사·대표는 확인·정산 3단계 화면
  if (!isHQ() && !isExec()) return viewReceiptSojang();
  return viewReceiptHq();
}

/* ===================== 공통: 공무 5분류 · VAT 3열 ===================== */

const P_CATS = ['노무', '자재', '장비', '외주', '현장경비'];
const P_PAYS = [
  ['법인카드', '회사 법인카드로 결제'],
  ['개인카드 선결제', '소장 개인카드로 먼저 결제 → 본사 정산'],
  ['현금·전도금', '현금·전도금에서 지출'],
];
const P_TAXFREE = { '노무': 1 };
const pVat = (amount, cat) => {
  const t = Math.round(Number(amount) || 0);
  if (P_TAXFREE[cat]) return { supply: t, vat: 0, total: t };
  let sup = Math.round(t / 1.1), v = Math.floor(sup * 0.1);
  if (sup + v < t) { sup += 1; v = Math.floor(sup * 0.1); } else if (sup + v > t) { sup -= 1; v = Math.floor(sup * 0.1); }
  if (sup + v !== t) v = Math.max(0, t - sup);
  return { supply: sup, vat: v, total: sup + v };
};
const catOf = x => (P_CATS.includes(x && x.cat) ? x.cat : '현장경비');
const mdShort = s => { const v = String(s || '').slice(5); if (!v) return '—'; const [m, d] = v.split('-').map(Number); return m + '/' + d; };

/* ===================== 본사(hq) · 대표 보기 전용 — 시제품 viewReceiptHq ===================== */

function viewReceiptHq() {
  const ro = isExec();   // 대표 · 보기 전용 — 승인·반려·조정·문서 저장·반영·삭제 버튼을 숨긴다
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, '등록된 현장이 없습니다. [계약 관리 → 원도급 계약]에서 현장을 먼저 등록해 주세요.');
  if (!S.receipt.site || !sites.some(s => s.id === S.receipt.site)) S.receipt.site = sites[0].id;
  const sid = S.receipt.site;
  const site = siteById(sid) || {};
  if (!S.receipt.form) S.receipt.form = blankForm();
  if (!S.receipt.filter) S.receipt.filter = { month: 'all', acct: '', pay: '', q: '' };
  const f = S.receipt.form;
  const wrap = col();

  const head = el('div', null,
    el('h1', null, '경비·영수증'),
    el('div', { class: 'sub' }, '소장이 올린 경비와 거래명세서·영수증 자동추출 건을 확인해 ', el('b', null, '[정산 승인]'), ', ', el('b', null, '[금액 조정 · 사유 메모]'), ', ', el('b', null, '[수정 요청]'), '으로 처리합니다. 경비는 ', el('b', null, '공무 5분류(노무·자재·장비·외주·현장경비)'), '로 기록하고 실행예산에 그대로 귀속합니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || '')));
  const bar = siteBarHTML(sites, sid, id => { S.receipt.site = id; S.receipt.form = blankForm(); S.receipt.filter = { month: 'all', acct: '', pay: '', q: '' }; render(); });
  const chips = jumpChips([['sec-exp-pend', '소장 경비 확인 · 정산', 1], ['sec-ocr', '영수증·거래명세서 자동입력', 2], ['sec-exp-recent', '최근 경비·영수증', 3]]);

  const receipts = S.data.receipts.filter(r => r.site_id === sid);
  const docs = S.data.receiptDocs.filter(d => d.site_id === sid);
  const pendExp = receipts.filter(r => r.status !== 'ok' && r.status !== 'rej');
  const pendDocs = docs.filter(d => d.status === 'reflected');

  /* ---------- ① 소장 경비 확인 · 정산 ---------- */
  const pendCards = [];
  for (const x of pendExp) pendCards.push(expenseCard(x, ro));
  for (const d of pendDocs) pendCards.push(receiptDocCard(d, ro));
  const pendSec = el('div', { class: 'secheadbar', id: 'sec-exp-pend' },
    secHead(1, '소장 경비 확인 · 정산', '[정산 승인] · [금액 조정 · 사유 메모] 승인 · [수정 요청]', el('span', { class: 'ksub', id: 'exp-pend-count' }, (pendExp.length + pendDocs.length) + '건 대기')),
    el('div', { class: 'pendlist', id: 'exp-pend-list', style: 'margin-top:10px' },
      pendCards.length ? pendCards : el('div', { class: 'empty', id: 'exp-pend-empty' }, '확인을 기다리는 경비·거래명세서가 없습니다 — 소장이 경비를 올리거나 아래에서 거래명세서를 자동입력하면 여기에 쌓입니다.')));

  /* ---------- ② 영수증 · 거래명세서 자동입력 ---------- */
  const ocrSec = el('section', { class: 'card', id: 'sec-ocr' },
    secHead(2, '영수증·거래명세서 자동입력', '사진 한 장 → 품목·금액 추출 → 실행예산에 반영 요청 → 본사 확인·정산 승인',
      ro ? el('span', { class: 'chip' }, '조회 전용')
        : el('label', { class: 'btn sm filebtn' }, '내 사진 올리기', el('input', { type: 'file', accept: 'image/*', id: 'rc-photo', 'aria-label': '영수증·거래명세서 사진 올리기',
          onchange: ev => { const x = ev.target.files && ev.target.files[0]; if (!x) return; f.photoFile = x; f.photoPreview = URL.createObjectURL(x); render(); } }))),
    ro ? null : el('div', { class: 'ksub', style: 'margin-top:2px' }, '자동 추출(OCR)은 준비 중입니다 — 사진을 보며 품목·수량·단가를 직접 확인·입력하고, 확인한 값만 저장됩니다.'),
    ro ? null : buildOcrForm(sid, site, f, ro),
    buildDocsList(sid, docs, ro));

  /* ---------- ③ 최근 경비·영수증 (기간·공무 분류·결제수단·검색) ---------- */
  const fl = S.receipt.filter;
  const expFiltered = () => {
    const list = receipts.filter(x => {
      if (fl.month && fl.month !== 'all' && String(x.spent_date || '').slice(0, 7) !== fl.month) return false;
      if (fl.pay && (x.pay || '') !== fl.pay) return false;
      if (fl.acct && catOf(x) !== fl.acct) return false;
      const q = String(fl.q || '').trim().toLowerCase();
      if (q) { const hay = [x.memo || '', catOf(x), x.cat || '', x.pay || '', String(x.amount || ''), num(x.amount)].join(' ').toLowerCase(); if (!hay.includes(q)) return false; }
      return true;
    });
    return list.slice().sort((a, b) => String(b.spent_date || '').localeCompare(String(a.spent_date || '')));
  };
  const flist = expFiltered();
  const sumTot = flist.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const months = {};
  receipts.forEach(x => { const m = String(x.spent_date || '').slice(0, 7); if (m) months[m] = (months[m] || 0) + 1; });
  const mOpts = [['all', '전체 기간'], ...Object.keys(months).sort().reverse().map(m => [m, m.slice(0, 4) + '년 ' + Number(m.slice(5, 7)) + '월 (' + months[m] + '건)'])];
  const filterBar = el('div', { class: 'expfbar', id: 'exp-filter-bar' },
    el('label', null, '기간', el('select', { id: 'expfMonth', onchange: e => { fl.month = e.target.value; render(); } }, mOpts.map(([v, l]) => el('option', { value: v, selected: (fl.month || 'all') === v }, l)))),
    el('label', null, '공무 분류', el('select', { id: 'expfAcct', onchange: e => { fl.acct = e.target.value; render(); } }, el('option', { value: '' }, '전체 (5분류)'), P_CATS.map(a => el('option', { value: a, selected: fl.acct === a }, a)))),
    el('label', null, '결제수단', el('select', { id: 'expfPay', onchange: e => { fl.pay = e.target.value; render(); } }, el('option', { value: '' }, '전체'), P_PAYS.map(([p]) => el('option', { value: p, selected: fl.pay === p }, p)))),
    el('label', { class: 'exfq' }, '검색어 (사용처·공무 분류·금액)', el('input', { id: 'expfQ', type: 'text', value: fl.q || '', placeholder: '예: 중식, 현장경비, 84000', onchange: e => { fl.q = e.target.value; render(); } })),
    el('button', { type: 'button', class: 'btn sm', id: 'btn-expf-reset', onclick: () => { S.receipt.filter = { month: 'all', acct: '', pay: '', q: '' }; render(); } }, '필터 초기화'));

  const recentSec = el('section', { class: 'card', id: 'sec-exp-recent' },
    secHead(3, '최근 경비·영수증 (기간·공무 분류·결제수단·검색)', '과거 영수증을 공무 5분류로 필터·소계하고 세무 제출용 CSV · 증빙 일괄 인쇄까지',
      el('span', { class: 'ksub', id: 'exp-filter-count' }, flist.length + '건 · ' + won(sumTot))),
    filterBar,
    el('div', { id: 'exp-filter-list' }, expFilterTable(flist)),
    el('div', { class: 'row', style: 'margin-top:10px;align-items:center' },
      el('button', { type: 'button', class: 'btn pri sm', id: 'btn-exp-csv', disabled: flist.length ? null : true, onclick: () => {
        const h = ['일자', '결제수단', '공무분류', '사용처', '공급가액', '부가세', '합계 (VAT 포함)', '승인상태', '영수증'];
        const rows = flist.map(x => { const c = catOf(x), v = pVat(x.amount, c); return [x.spent_date || '', x.pay || '', c, x.memo || '', v.supply, v.vat, v.total, statusText(x.status), x.receipt_path ? '첨부' : '없음']; });
        downloadCsv('공무온_경비영수증_' + siteName(sid).replace(/\s+/g, '') + '_' + today() + '.csv', [h, ...rows]);
      } }, '세무 제출용 CSV 내보내기'),
      el('button', { type: 'button', class: 'btn sm', id: 'btn-exp-print', onclick: () => window.print() }, '영수증 증빙 일괄 인쇄 / PDF'),
      el('span', { class: 'ksub' }, '위 필터에 맞는 내역만 CSV·인쇄에 반영됩니다. 거래명세서 자동입력 건은 위 「영수증·거래명세서 자동입력」에서 확인합니다.')),
    el('div', { class: 'note or', style: 'margin-top:8px', id: 'exp-keep-note' }, '보관 안내 — 정식 서비스에서는 법정 보관기한(5년) 동안 영수증 원본 이미지와 내역이 클라우드 스토리지에 암호화 보관되어 세무·감사 시 언제든 내려받을 수 있습니다. 지금은 아래 CSV·PDF 일괄 출력으로 내려받습니다.'),
    el('div', { class: 'mlbl', style: 'margin:14px 0 4px' }, '세무 제출용 증빙 철 미리보기 (위 필터 적용)'),
    el('div', { id: 'exp-tax-doc-wrap', class: 'scroll' }, expDocHTML(flist, site)));

  wrap.append(head, bar, chips, pendSec, ocrSec, recentSec);
  return wrap;
}

const statusText = st => (st === 'ok' ? '정산 승인' : st === 'rej' ? '수정 요청' : '본사 확인 대기');
function expStatusChip(st) {
  return st === 'ok' ? el('span', { class: 'chip ok' }, '정산 승인') : st === 'rej' ? el('span', { class: 'chip bad' }, '수정 요청') : el('span', { class: 'chip warn' }, '본사 확인 대기');
}

/* ---------- ① 확인 대기 카드 — 경비 (expense_receipts) ---------- */
function expenseCard(x, ro) {
  const cat = catOf(x), v = pVat(x.amount, cat);
  const img = el('img', { alt: '영수증 사진', style: 'max-width:100%;max-height:200px;border-radius:10px' });
  let loaded = false;
  const det = el('details', null, el('summary', null, el('span', { class: 'more' }, '영수증 보기')));
  det.addEventListener('toggle', () => {
    if (det.open && !loaded) { loaded = true; if (x.receipt_path) getSignedUrl('receipts', x.receipt_path).then(u => { if (u) img.src = u; }).catch(() => {}); }
  });
  det.append(el('div', { class: 'detailbox' }, x.receipt_path ? img : el('span', { class: 'ksub' }, '영수증 사진 없음'), el('div', { class: 'ksub' }, x.receipt_name || '')));
  const acts = ro ? null : el('div', { class: 'pend-actions' },
    el('button', { type: 'button', class: 'btn sm', id: 'exp-rej-' + x.id, onclick: () => openRejectExpModal(x) }, '수정 요청'),
    el('button', { type: 'button', class: 'btn sm', id: 'exp-adj-' + x.id, onclick: () => openAdjustExpModal(x) }, '금액 조정 · 사유 메모'),
    el('button', { type: 'button', class: 'btn pri sm', id: 'exp-ok-' + x.id, onclick: async ev => {
      ev.target.disabled = true;
      const res = await setReceiptStatus(x, 'ok', '');
      if (!res.ok) { ev.target.disabled = false; flash(res.message, 'bad'); return; }
      flash(cat + ' ' + won(x.amount) + ' 경비를 정산 승인했습니다.'); await reloadNow();
    } }, '정산 승인'));
  return el('section', { class: 'pend hot', 'data-pend': 'exp:' + x.id },
    el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, '경비 · ' + cat + ' · ' + (x.memo || '')),
      el('span', { class: 'chip warn' }, '확인 대기'),
      el('span', { class: 'chip ' + (x.pay === '법인카드' ? 'or' : (x.pay === '개인카드 선결제' ? 'warn' : '')) }, x.pay || '결제수단 없음'),
      el('span', { class: 'ksub' }, siteName(x.site_id).replace(' (예시)', '') + ' · ' + dlabel(x.spent_date || '') + (x.daily_log_id ? '' : ' · 경비 등록'))),
    el('div', { class: 'pend-nums' }, el('span', null, '금액 ', el('b', null, won(x.amount) + '원')), el('span', null, '구분 ' + cat),
      el('span', { class: 'ksub' }, '공급가 ' + num(v.supply) + ' · VAT ' + num(v.vat) + ' · 금액이 상황과 다르면 정산 인정 금액 조정·사유 메모 후 승인')),
    det, acts);
}

function openRejectExpModal(x) {
  const memoInp = el('textarea', { id: 'rej-memo', rows: '3', placeholder: '예: 영수증 금액이 사용처와 다릅니다 — 다시 확인해 주세요.', style: 'width:100%' });
  const ok = el('button', { type: 'button', class: 'btn bad', id: 'rej-submit', onclick: async () => {
    const m = memoInp.value.trim();
    if (!m) { flash('수정 요청 사유를 적어 주세요.', 'warn'); memoInp.focus(); return; }
    ok.disabled = true;
    const res = await setReceiptStatus(x, 'rej', m);
    ok.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    closeModal(); flash('수정 요청을 보냈습니다 — 소장이 사유를 보고 고칩니다.', 'warn'); await reloadNow();
  } }, '수정 요청 보내기');
  openModal('수정 요청 — 경비 · ' + catOf(x) + ' · ' + won(x.amount), el('div', { class: 'col', style: 'gap:8px', id: 'rej-modal' },
    el('div', { class: 'sub' }, '소장이 이 경비를 다시 확인해 고칠 수 있도록 사유를 적어 주세요. 반려된 경비는 정산 승인 집계에서 빠집니다.'),
    el('div', { class: 'ksub' }, siteName(x.site_id).replace(' (예시)', '') + ' · ' + dlabel(x.spent_date || '') + ' · ' + (x.memo || '')), memoInp),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), ok]);
  setTimeout(() => memoInp.focus(), 30);
}

function openAdjustExpModal(x) {
  const amtInp = el('input', { id: 'adj-amt', type: 'number', inputmode: 'numeric', min: '0', step: '1000', value: String(Math.round(Number(x.amount) || 0)), 'aria-label': '정산 인정 금액 (원)' });
  const memoInp = el('input', { id: 'adj-memo', placeholder: '예: 2인분으로 확인 — 40,000원 인정', 'aria-label': '조정 사유 메모' });
  const ok = el('button', { type: 'button', class: 'btn pri', id: 'adj-submit', onclick: async () => {
    const amt = Math.round(Number(String(amtInp.value).replace(/[^\d]/g, '')) || 0);
    const m = memoInp.value.trim();
    if (!(amt > 0)) { flash('정산 인정 금액을 적어 주세요.', 'warn'); amtInp.focus(); return; }
    if (amt !== Math.round(Number(x.amount) || 0) && !m) { flash('금액을 조정하면 사유 메모를 적어 주세요.', 'warn'); memoInp.focus(); return; }
    ok.disabled = true;
    const text = (amt !== Math.round(Number(x.amount) || 0) ? '조정 ' + num(amt) + '원' : '정산 승인') + (m ? ' · ' + m : '');
    const res = await setReceiptStatus(x, 'ok', text);
    ok.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    closeModal(); flash('경비를 조정 승인했습니다 — ' + text); await reloadNow();
  } }, '조정 승인');
  openModal('금액 조정 · 사유 메모 — 경비 · ' + catOf(x) + ' · ' + won(x.amount), el('div', { class: 'col', style: 'gap:8px', id: 'adj-modal' },
    el('div', { class: 'sub' }, '지출 금액은 그대로 두고, 정산에서 인정할 금액과 사유를 적어 승인합니다. 사유는 경비 기록에 남습니다.'),
    el('div', { class: 'ksub' }, siteName(x.site_id).replace(' (예시)', '') + ' · ' + dlabel(x.spent_date || '') + ' · ' + (x.memo || '') + ' · 지출 ' + won(x.amount)),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '정산 인정 금액 (원)', amtInp), el('label', { class: 'f', style: 'flex:2 1 220px' }, '사유 메모', memoInp))),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), ok]);
  setTimeout(() => amtInp.focus(), 30);
}

/* ---------- ① 확인 대기 카드 — 자동입력 문서 (receipt_docs · reflected) ---------- */
const docTypeLabel = d => ((RECEIPT_DOC_TYPES.find(x => x[0] === d.doc_type) || [])[1] || d.doc_type || '거래명세서');
function receiptDocCard(d, ro) {
  const items = Array.isArray(d.items) ? d.items : [];
  const refLbl = d.target_cat === 'sub' ? '외주비' : '자재비';
  const itemRows = items.map(it => el('tr', null, td(it.name), td(it.spec || '—'), td(num(it.qty) + (it.unit || ''), 'n'), td(num(it.price), 'n'), td(el('b', null, num(it.amount)), 'n')));
  return el('section', { class: 'pend hot', 'data-pend': 'receipt:' + d.id },
    el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, (d.doc_type === 'contract' ? '외주계약서' : docTypeLabel(d)) + ' 자동추출 · ' + (d.supplier || d.title || '공급처 없음')),
      el('span', { class: 'chip warn' }, '확인 대기'), el('span', { class: 'chip or' }, refLbl + ' 반영'),
      el('span', { class: 'ksub' }, siteName(d.site_id).replace(' (예시)', '') + ' · ' + dlabel(d.doc_date || ''))),
    el('div', { class: 'pend-nums' }, el('span', null, '합계 ', el('b', null, num(Number(d.total_amount) + Number(d.vat || 0)) + '원')), el('span', null, '공급가액 ' + num(d.total_amount) + '원'),
      el('span', null, '반영 ' + refLbl),
      d.over_count ? el('span', null, el('span', { class: 'chip bad' }, '실행예산 단가 초과 ' + d.over_count + '건 · +' + won(d.over_amount))) : null,
      el('span', { class: 'ksub' }, '금액이 다르면 조정·사유 메모 후 승인하거나 수정 요청하세요')),
    items.length ? el('details', null, el('summary', null, el('span', { class: 'more' }, '품목 내역 보기')),
      el('div', { class: 'detailbox' }, el('div', { class: 'scroll' }, el('table', { class: 'tbl ctable' },
        el('thead', null, el('tr', null, el('th', null, '품목'), el('th', null, '규격'), el('th', { class: 'n' }, '수량'), el('th', { class: 'n' }, '단가'), el('th', { class: 'n' }, '금액'))),
        el('tbody', null, itemRows))))) : null,
    ro ? null : el('div', { class: 'pend-actions' },
      el('button', { type: 'button', class: 'btn sm', id: 'doc-ok-rej-' + d.id, onclick: () => openRejectDocModal(d) }, '수정 요청'),
      el('button', { type: 'button', class: 'btn pri sm', id: 'doc-ok-' + d.id, onclick: async ev => {
        ev.target.disabled = true;
        const res = await setReceiptDocStatus(d, 'approved', '');
        if (!res.ok) { ev.target.disabled = false; flash(res.message, 'bad'); return; }
        flash(docTypeLabel(d) + ' ' + won(d.total_amount) + '을 정산 승인했습니다.'); await reloadNow();
      } }, '정산 승인(' + refLbl + ' 반영)')));
}

function openRejectDocModal(d) {
  const memoInp = el('textarea', { id: 'rd-rej-memo', rows: '3', placeholder: '예: 품목 단가를 다시 확인해 주세요.', style: 'width:100%' });
  const ok = el('button', { type: 'button', class: 'btn bad', id: 'rd-rej-submit', onclick: async () => {
    const m = memoInp.value.trim();
    if (!m) { flash('수정 요청 사유를 적어 주세요.', 'warn'); memoInp.focus(); return; }
    ok.disabled = true;
    const res = await setReceiptDocStatus(d, 'rejected', m);
    ok.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    closeModal(); flash('문서를 반려했습니다 — 소장이 영수증 탭에서 고칩니다.', 'warn'); await reloadNow();
  } }, '수정 요청 보내기');
  openModal('수정 요청 — ' + docTypeLabel(d) + ' · ' + (d.supplier || ''), el('div', { class: 'col', style: 'gap:8px', id: 'rd-rej-modal' },
    el('div', { class: 'sub' }, '소장이 이 문서를 다시 확인해 고칠 수 있도록 사유를 적어 주세요.'),
    el('div', { class: 'ksub' }, siteName(d.site_id).replace(' (예시)', '') + ' · ' + dlabel(d.doc_date || '') + ' · 공급가액 ' + won(d.total_amount)), memoInp),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'), ok]);
  setTimeout(() => memoInp.focus(), 30);
}

/* ---------- ② 자동입력 — 사진 → 품목·단가 확인 → 문서 저장 (receipt_docs) ---------- */
function buildOcrForm(sid, site, f, ro) {
  const budgetItems = S.data.budgetItems.filter(b => b.site_id === sid);
  const findBudget = (name, spec) => {
    const n = norm(name), sp = norm(spec);
    return budgetItems.find(b => norm(b.name) === n && (sp ? norm(b.spec) === sp : true)) || budgetItems.find(b => norm(b.name) === n) || null;
  };
  const rowOf = it => {
    const b = findBudget(it.name, it.spec);
    const qty = Number(it.qty) || 0, price = Number(it.price) || 0, amount = Math.round(qty * price);
    const budget = b ? Number(b.unit_price) || 0 : null;
    const over = budget != null && budget > 0 && price > budget;
    return { ...it, qty, price, amount, budget, over, overAmt: over ? Math.round((price - budget) * qty) : 0 };
  };

  const box = el('div', { id: 'rc-new', style: 'margin-top:10px' });
  const photoBox = el('div', { style: 'margin:6px 0 10px', id: 'rc-photo-box' });
  if (f.photoPreview) {
    photoBox.append(el('div', { class: 'split' },
      el('div', { class: 'shot', id: 'rc-shot' }, el('img', { src: f.photoPreview, alt: '올린 문서 사진', style: 'max-width:100%;max-height:260px;border-radius:10px' }), el('span', { class: 'cam' }, f.photoFile ? f.photoFile.name : '')),
      el('div', null, el('div', { class: 'row', style: 'align-items:center;gap:6px' }, el('span', { class: 'chip ok' }, '✓ 사진 첨부됨'), el('span', { class: 'ksub' }, f.photoFile ? f.photoFile.name : '')),
        el('div', { class: 'ksub', style: 'margin-top:6px' }, '사진을 보며 아래 품목·수량·단가를 확인해 입력하세요. 확인한 값만 저장됩니다.'),
        el('label', { class: 'btn sm filebtn', style: 'margin-top:8px' }, '다른 사진', el('input', { type: 'file', accept: 'image/*', id: 'rc-photo-2', 'aria-label': '다른 사진 올리기',
          onchange: ev => { const x = ev.target.files && ev.target.files[0]; if (!x) return; f.photoFile = x; f.photoPreview = URL.createObjectURL(x); render(); } })))));
  } else {
    photoBox.append(el('div', { class: 'shot', id: 'rc-shot', style: 'min-height:64px;display:flex;align-items:center;justify-content:center' },
      el('span', { class: 'ksub' }, '오른쪽 위 [내 사진 올리기]로 거래명세서·영수증·계약서 사진을 올리면 여기에 표시됩니다.')));
  }
  box.append(photoBox);

  const typeSel = el('select', { id: 'rc-type', 'aria-label': '문서 종류', onchange: e => { f.doc_type = e.target.value; f.target_cat = f.doc_type === 'contract' ? 'sub' : f.target_cat; render(); } },
    RECEIPT_DOC_TYPES.map(([v, l]) => el('option', { value: v, selected: f.doc_type === v }, l)));
  const targetSel = el('select', { id: 'rc-target', 'aria-label': '반영 구분', onchange: e => { f.target_cat = e.target.value; render(); } },
    RECEIPT_TARGETS.map(([v, l]) => el('option', { value: v, selected: f.target_cat === v }, l)));
  const titleInp = el('input', { id: 'rc-title', placeholder: '예: 철근 거래명세서 / 전기 외주계약서', value: f.title || '', oninput: e => { f.title = e.target.value; } });
  const supInp = el('input', { id: 'rc-supplier', placeholder: '예: 대성철강(주)', value: f.supplier || '', oninput: e => { f.supplier = e.target.value; } });
  const noInp = el('input', { id: 'rc-docno', placeholder: '문서번호', value: f.doc_no || '', oninput: e => { f.doc_no = e.target.value; } });
  const dateInp = el('input', { id: 'rc-date', type: 'date', value: f.doc_date || today(), onchange: e => { f.doc_date = e.target.value; } });
  box.append(el('div', { class: 'row' },
    el('label', { class: 'f' }, '문서 종류', typeSel), el('label', { class: 'f' }, '반영 구분', targetSel),
    el('label', { class: 'f', style: 'flex:2 1 240px' }, '제목', titleInp),
    el('label', { class: 'f' }, '공급처 (수급인)', supInp), el('label', { class: 'f' }, '문서번호', noInp), el('label', { class: 'f' }, '작성일', dateInp)));

  const isContract = f.doc_type === 'contract';
  if (isContract) {
    const amt = moneyInput({ id: 'rc-amount', value: f.amount ? num(f.amount) : '', placeholder: '계약금액 (원, 부가세 별도)', 'aria-label': '계약금액', onchange: e => { f.amount = unc(e.target.value); render(); } });
    const period = el('input', { id: 'rc-period', placeholder: '예: 2027-01-05 ~ 2027-03-20', value: (f.fields && f.fields.period) || '', oninput: e => { f.fields = { ...(f.fields || {}), period: e.target.value }; } });
    const terms = el('input', { id: 'rc-terms', placeholder: '예: 착공 30% · 중도금 40% · 준공 30%', value: (f.fields && f.fields.terms) || '', oninput: e => { f.fields = { ...(f.fields || {}), terms: e.target.value }; } });
    box.append(el('div', { class: 'row', style: 'margin-top:8px' },
      el('label', { class: 'f' }, '계약금액 (원)', amt), el('label', { class: 'f', style: 'flex:2 1 220px' }, '공사기간', period), el('label', { class: 'f', style: 'flex:2 1 220px' }, '지급조건', terms)));
    const subB = S.data.budgets.find(b => b.site_id === sid && b.cat === 'sub');
    if (subB) {
      const over = Number(f.amount) > Number(subB.budget);
      box.append(el('div', { class: 'note ' + (over ? 'bad' : 'ok'), id: 'rc-contract-check', style: 'margin-top:8px' },
        '외주비 실행예산 ' + won(subB.budget) + ' · 계약금액 ' + won(f.amount || 0) + (over ? ' → 실행예산 초과 +' + won(Number(f.amount) - Number(subB.budget)) + ' — 승인·확인 후 반영하세요.' : ' → 실행예산 이내')));
    } else box.append(el('div', { class: 'ksub', style: 'margin-top:8px' }, '이 현장에 외주비 실행예산이 없어 단가 대조는 건너뜁니다 — 기성 탭에서 실행예산을 먼저 넣으면 초과 경고가 보입니다.'));
  } else {
    const items = f.items || [];
    const rows = items.map((it, i) => {
      const r = rowOf(it);
      const cell = (key, props) => el('input', Object.assign({ 'aria-label': (it.name || ('품목 ' + (i + 1))) + ' ' + key, value: it[key] != null ? String(it[key]) : '', style: 'min-width:70px',
        oninput: e => { it[key] = key === 'qty' || key === 'price' ? Number(String(e.target.value).replace(/[^\d.]/g, '')) || 0 : e.target.value; const tr = e.target.closest('tr'); if (tr) { const rr = rowOf(it); const am = tr.querySelector('.it-amt'); if (am) am.textContent = num(rr.amount); const bd = tr.querySelector('.it-bd'); if (bd) { bd.textContent = rr.budget == null ? '예산 단가 없음' : (rr.over ? '실행예산 초과 +' + fg1((rr.price - rr.budget) / rr.budget * 100) + '%' : '예산 이내'); bd.className = 'chip it-bd ' + (rr.budget == null ? '' : rr.over ? 'bad' : 'ok'); } const t = document.getElementById('rc-total'); if (t) { const tt = (f.items || []).reduce((s, x) => s + rowOf(x).amount, 0); t.textContent = '공급가 ' + num(tt) + ' · VAT ' + num(vatOf(tt)) + ' · 합계 ' + num(tt + vatOf(tt)); } } } }, props));
      return el('tr', { 'data-item': i },
        td(cell('name', { placeholder: '품목명', style: 'min-width:120px' })),
        td(cell('spec', { placeholder: '규격', style: 'min-width:70px' })),
        td(cell('qty', { type: 'number', min: '0', step: 'any', style: 'min-width:64px;text-align:right' }), 'n'),
        td(cell('unit', { placeholder: '단위', style: 'min-width:52px' }), 'n'),
        td(cell('price', { type: 'number', min: '0', step: '1000', style: 'min-width:96px;text-align:right' }), 'n'),
        td(el('b', { class: 'it-amt' }, num(r.amount)), 'n'),
        td(el('span', { class: 'chip it-bd ' + (r.budget == null ? '' : r.over ? 'bad' : 'ok') }, r.budget == null ? '예산 단가 없음' : (r.over ? '실행예산 초과 +' + fg1((r.price - r.budget) / r.budget * 100) + '%' : '예산 이내') + ' · 예산 ' + num(r.budget))),
        td(el('button', { type: 'button', class: 'btn sm bad', 'aria-label': '품목 빼기', onclick: () => { f.items.splice(i, 1); render(); } }, '빼기')));
    });
    const tot = items.reduce((s, it) => s + rowOf(it).amount, 0);
    box.append(el('div', { style: 'margin-top:10px' },
      el('div', { class: 'row between' }, el('b', null, '품목·수량·단가 확인 (사진을 보며 직접 확인·입력)'), el('span', { class: 'ksub' }, '자동 추출(OCR)은 준비 중 — 확인한 값만 저장됩니다')),
      table(['품목', '규격', '수량', '단위', '단가 (원)', '금액', '실행예산 단가 대조', ''], rows, null, [2, 4, 5]),
      el('div', { class: 'row', style: 'margin-top:8px;align-items:center' },
        el('button', { type: 'button', class: 'btn sm', id: 'rc-add-item', onclick: () => { f.items.push({ name: '', spec: '', qty: 1, unit: '개', price: 0 }); render(); } }, '+ 품목 추가'),
        el('b', { id: 'rc-total' }, '공급가 ' + num(tot) + ' · VAT ' + num(vatOf(tot)) + ' · 합계 ' + num(tot + vatOf(tot))),
        el('span', { class: 'ksub' }, '실행예산 단가표 ' + (budgetItems.length ? budgetItems.length + '품목' : '없음 — 기성 탭 [실행예산 편성·수정]에서 등록')))));
  }

  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'rc-save', onclick: onSave }, '② 문서 저장 (확인 중)');
  async function onSave() {
    if (!f.supplier.trim() && !f.title.trim()) { flash('공급처나 제목을 적어 주세요.', 'warn'); return; }
    let items = [], total = 0, vat = 0, over_count = 0, over_amount = 0;
    if (!isContract) {
      items = (f.items || []).filter(it => String(it.name || '').trim() && Number(it.qty) > 0 && Number(it.price) >= 0).map(rowOf);
      if (!items.length) { flash('품목을 한 줄 이상 적어 주세요 (품목·수량·단가).', 'warn'); return; }
      total = items.reduce((s, x) => s + x.amount, 0); vat = vatOf(total);
      over_count = items.filter(x => x.over).length; over_amount = items.reduce((s, x) => s + (x.overAmt || 0), 0);
      if (!total) { flash('금액이 0입니다 — 수량·단가를 확인해 주세요.', 'warn'); return; }
    } else {
      total = Number(f.amount) || 0;
      if (!total) { flash('계약금액을 적어 주세요.', 'warn'); return; }
      vat = vatOf(total);
      const subB = S.data.budgets.find(b => b.site_id === sid && b.cat === 'sub');
      if (subB && total > Number(subB.budget)) { over_count = 1; over_amount = total - Number(subB.budget); }
    }
    saveBtn.disabled = true; saveBtn.textContent = '저장 중…';
    let photo_path = null, photo_name = null;
    if (f.photoFile) {
      const up = await uploadDocPhoto({ companyId: S.company.id, siteId: sid, file: f.photoFile });
      if (!up.ok) { flash(up.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '② 문서 저장 (확인 중)'; return; }
      photo_path = up.path; photo_name = f.photoFile.name;
    }
    const res = await insertReceiptDoc({
      company_id: S.company.id, site_id: sid, doc_type: f.doc_type, title: f.title.trim() || null, supplier: f.supplier.trim() || null,
      doc_no: f.doc_no.trim() || null, doc_date: f.doc_date || today(), target_cat: f.target_cat, total_amount: Math.round(total), vat,
      items, fields: isContract ? { ...(f.fields || {}) } : {}, photo_path, photo_name, over_count, over_amount,
    });
    if (!res.ok) { flash(res.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '② 문서 저장 (확인 중)'; return; }
    flash('문서를 저장했습니다 — 아래 최근 문서에서 내용을 확인한 뒤 [실행예산에 반영]을 누르세요. ' + (over_count ? '실행예산 단가 초과 ' + over_count + '건 (+' + won(over_amount) + ').' : ''));
    S.receipt.form = blankForm();
    await reloadNow();
  }
  box.append(el('div', { class: 'row', style: 'margin-top:10px;align-items:center' }, saveBtn,
    el('span', { class: 'ksub', style: 'flex:1 1 240px' }, '저장만으로는 집행에 들어가지 않습니다. 아래 최근 문서에서 내용을 다시 보고 [실행예산에 반영]을 눌러야 반영됩니다 — 반영하면 본사 확인 대기로 올라갑니다.')));
  return box;
}

/* ---------- ② 최근 문서 (확인 → [실행예산에 반영]) ---------- */
function buildDocsList(sid, docs, ro) {
  const list = el('div', { id: 'rc-docs', style: 'margin-top:12px' });
  const sorted = docs.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  list.append(el('div', { class: 'mlbl' }, '최근 문서 (' + sorted.length + '건)'),
    el('div', { class: 'ksub' }, '확인 중(review) 문서는 내용을 눈으로 본 뒤 [실행예산에 반영] — 반영하면 자재비는 materials, 외주비는 외주 계약·확정 기성으로 만들어집니다. 반영 후 본사 승인은 위 ① 확인 대기 카드 또는 [확인·마감] 탭.'));
  if (!sorted.length) list.append(el('div', { class: 'empty' }, '아직 올린 영수증·계약서가 없습니다.'));
  for (const d of sorted) {
    const items = Array.isArray(d.items) ? d.items : [];
    const box = el('div', { style: 'padding:12px 2px;border-bottom:1px solid var(--line)', 'data-doc-id': d.id });
    box.append(el('div', { class: 'row between' },
      el('div', null, el('b', null, (d.title || docTypeLabel(d)) + ' · ' + (d.supplier || '공급처 없음')), ' ',
        el('span', { class: 'pill ' + (d.status === 'approved' ? 'confirmed' : d.status === 'rejected' ? 'returned' : d.status === 'reflected' ? 'entered' : 'none'), id: 'doc-status-' + d.id }, RECEIPT_STATUS[d.status] || d.status), ' ',
        el('span', { class: 'chip' }, d.target_cat === 'sub' ? '외주비' : '자재비'),
        d.over_count ? el('span', { class: 'chip bad' }, '실행예산 단가 초과 ' + d.over_count + '건 · +' + won(d.over_amount)) : null,
        d.status === 'rejected' && d.reject_memo ? el('span', { class: 'chip bad' }, '반려: ' + d.reject_memo) : null),
      el('b', null, won(d.total_amount) + (d.vat ? ' (+VAT ' + num(d.vat) + ')' : ''))));
    box.append(el('div', { class: 'ksub', style: 'margin-top:3px' }, [d.doc_date ? dlabel(d.doc_date) : '', d.doc_no, '저장 ' + String(d.created_at || '').slice(0, 10)].filter(Boolean).join(' · ')));
    if (items.length) {
      const itRows = items.map(it => {
        let bud;
        if (it.budget == null) bud = '—';
        else if (it.over) bud = el('span', { class: 'chip bad' }, '+' + fg1((it.price - it.budget) / it.budget * 100) + '% · 예산 ' + num(it.budget));
        else bud = el('span', { class: 'chip ok' }, '예산 ' + num(it.budget));
        return el('tr', null, td(it.name), td(it.spec || '—'), td(num(it.qty) + ' × ' + num(it.price), 'n'), td(num(it.amount), 'n'), td(bud, 'n'));
      });
      box.append(el('div', { style: 'margin-top:6px' }, el('div', { class: 'scroll' }, el('table', null,
        el('thead', null, el('tr', null, ['품목', '규격', '수량 × 단가', '금액', '실행예산 단가'].map((h, i) => el('th', { class: i >= 2 ? 'n' : null }, h)))), el('tbody', null, itRows)))));
    }
    if (d.photo_path) {
      const th = el('img', { alt: '문서 사진', style: 'width:72px;height:72px;object-fit:cover;border-radius:8px;border:1px solid var(--line2);cursor:zoom-in;margin-top:6px' });
      getSignedUrl('receipts', d.photo_path).then(u => { th.src = u; }).catch(() => {});
      th.addEventListener('click', () => { if (th.src) window.open(th.src, '_blank', 'noopener'); });
      box.append(th);
    }
    const act = el('div', { class: 'row', style: 'margin-top:8px;gap:8px;align-items:center' });
    if (ro && (d.status === 'review' || d.status === 'rejected')) {
      act.append(el('span', { class: 'chip' }, d.status === 'review' ? '확인 중 (반영 전)' : '반려됨 (수정 대기)'));
    } else if (!ro && (d.status === 'review' || d.status === 'rejected')) {
      act.append(el('button', { type: 'button', class: 'btn pri sm', id: 'doc-reflect-' + d.id, 'data-act': 'reflect', onclick: async ev => {
        ev.target.disabled = true; ev.target.textContent = '반영 중…';
        const res = await reflectReceiptDoc(d);
        if (!res.ok) { flash(res.message, 'bad'); ev.target.disabled = false; ev.target.textContent = '실행예산에 반영'; return; }
        flash(d.target_cat === 'sub' ? '외주비 실행예산에 반영했습니다 — 외주 계약·확정 기성 1건이 만들어졌습니다.' : '자재비 실행예산에 반영했습니다 — ' + (res.result && res.result.count ? res.result.count + '품목 · ' + won(res.result.total) : '반영 완료') + ' · 위 ① 확인 대기에서 [정산 승인]을 눌러 주세요.');
        await reloadNow();
      } }, '실행예산에 반영'),
        el('span', { class: 'ksub' }, '눈으로 확인하셨나요? 이 버튼을 눌러야 집행에 반영됩니다.'),
        el('button', { type: 'button', class: 'btn sm bad', onclick: async ev => {
          if (!window.confirm('이 문서 기록(사진 포함)을 지울까요?')) return;
          ev.target.disabled = true;
          const r = await deleteReceiptDoc(d);
          if (!r.ok) flash(r.message, 'bad'); else flash('문서를 지웠습니다.');
          await reloadNow();
        } }, '삭제'));
    } else if (d.status === 'reflected') {
      act.append(el('span', { class: 'chip warn' }, '반영 완료 · 본사 확인 대기'), el('span', { class: 'ksub' }, '반영 ' + String(d.reflected_at || '').slice(0, 16).replace('T', ' ')));
    } else if (d.status === 'approved') {
      act.append(el('span', { class: 'chip ok' }, '본사 승인 ✓'));
    }
    box.append(act);
    list.append(box);
  }
  return list;
}

/* ---------- ③ 최근 경비 표 · 공무 5분류 소계 · 증빙 철 ---------- */
function acctSumHTML(list, id) {
  const map = {};
  P_CATS.forEach(c => { map[c] = { n: 0, supply: 0, vat: 0, total: 0 }; });
  list.forEach(x => { const c = catOf(x), v = pVat(x.amount, c); map[c].n++; map[c].supply += v.supply; map[c].vat += v.vat; map[c].total += v.total; });
  const tot = { n: 0, supply: 0, vat: 0, total: 0 };
  const body = P_CATS.map(c => { const r = map[c]; tot.n += r.n; tot.supply += r.supply; tot.vat += r.vat; tot.total += r.total;
    return el('tr', { 'data-cat': c }, el('td', null, el('b', null, c), P_TAXFREE[c] ? el('span', { class: 'chip ok' }, '비과세') : null), el('td', { class: 'n' }, r.n + '건'), el('td', { class: 'n' }, num(r.supply)), el('td', { class: 'n' }, num(r.vat)), el('td', { class: 'n' }, el('b', null, num(r.total)))); });
  return el('div', { class: 'acctsum', id }, el('div', { class: 'mlbl' }, '공무 5분류 소계 (노무 · 자재 · 장비 · 외주 · 현장경비 · ' + tot.n + '건)'),
    el('div', { class: 'scroll' }, el('table', { class: 'tbl exp-acct-sum-tbl' },
      el('thead', null, el('tr', null, el('th', null, '공무분류'), el('th', { class: 'n' }, '건수'), el('th', { class: 'n' }, '공급가'), el('th', { class: 'n' }, 'VAT'), el('th', { class: 'n' }, '합계 (VAT 포함)'))),
      el('tbody', null, body.concat([el('tr', { class: 'accttot' }, el('td', null, el('b', null, '합계')), el('td', { class: 'n' }, tot.n + '건'), el('td', { class: 'n' }, el('b', null, num(tot.supply))), el('td', { class: 'n' }, el('b', null, num(tot.vat))), el('td', { class: 'n' }, el('b', null, num(tot.total))))])))));
}
function openExpPhoto(x) {
  if (!x.receipt_path) { flash('영수증 사진이 없습니다.', 'warn'); return; }
  getSignedUrl('receipts', x.receipt_path).then(u => { if (u) window.open(u, '_blank', 'noopener'); }).catch(() => flash('영수증을 열지 못했습니다.', 'warn'));
}
function expFilterTable(list) {
  if (!list.length) return el('div', { class: 'empty', style: 'margin-top:8px' }, '조건에 맞는 경비 내역이 없습니다 — 필터를 바꾸거나 초기화해 보세요.');
  const rows = list.map(x => {
    const c = catOf(x), v = pVat(x.amount, c), free = !!P_TAXFREE[c];
    return el('tr', { 'data-exp': x.id }, el('td', null, mdShort(x.spent_date)),
      el('td', null, el('span', { class: 'chip ' + (x.pay === '법인카드' ? 'or' : (x.pay === '개인카드 선결제' ? 'warn' : '')) }, x.pay || '—')),
      el('td', null, el('b', null, c)), el('td', { class: 'wrap' }, x.memo || ''),
      el('td', { class: 'n' }, num(v.supply)), el('td', { class: 'n' }, free ? el('span', { class: 'chip ok' }, '비과세 0') : num(v.vat)),
      el('td', { class: 'n' }, el('b', null, num(v.total))), el('td', null, expStatusChip(x.status)),
      el('td', null, x.receipt_path ? [el('span', { class: 'chip ok' }, '첨부 ✓'), ' ', el('button', { type: 'button', class: 'btn sm', id: 'exp-photo-view-' + x.id, onclick: () => openExpPhoto(x) }, '보기')] : el('span', { class: 'chip bad' }, '없음')));
  });
  return el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { class: 'tbl exp-tax-tbl', id: 'exp-tax-table' },
    el('thead', null, el('tr', null, ['일자', '결제수단', '공무분류', '사용처', '공급가액', '부가세 (10%)', '합계 (VAT 포함)', '승인상태', '영수증'].map((h, i) => el('th', { class: i >= 4 && i <= 6 ? 'n' : null }, h)))),
    el('tbody', null, rows)), acctSumHTML(list, 'exp-acct-sum'));
}
function expDocHTML(list, site) {
  const sums = list.reduce((a, x) => { const c = catOf(x), v = pVat(x.amount, c); return { supply: a.supply + v.supply, vat: a.vat + v.vat, total: a.total + v.total }; }, { supply: 0, vat: 0, total: 0 });
  const rows = list.map(x => {
    const c = catOf(x), v = pVat(x.amount, c), free = !!P_TAXFREE[c];
    return el('tr', null, el('td', null, mdShort(x.spent_date)), el('td', null, x.pay || '—'), el('td', null, c), el('td', { class: 'wrap' }, x.memo || ''),
      el('td', { class: 'n' }, num(v.supply)), el('td', { class: 'n' }, free ? '0 (비과세)' : num(v.vat)), el('td', { class: 'n' }, num(v.total)), el('td', null, x.receipt_path ? '첨부' : '없음'));
  });
  const withRec = list.filter(x => !!x.receipt_path);
  const tiles = withRec.map(x => {
    const img = el('img', { alt: '영수증 사진' });
    getSignedUrl('receipts', x.receipt_path).then(u => { if (u) img.src = u; }).catch(() => {});
    return el('div', { class: 'ptile' }, el('div', { class: 'pthumb' }, img), el('b', null, x.memo || catOf(x)), el('span', null, mdShort(x.spent_date) + ' · ' + won(x.amount) + ' · ' + (x.pay || '') + ' · ' + catOf(x)));
  });
  const subMap = {};
  list.forEach(x => { const c = catOf(x), v = pVat(x.amount, c); if (!subMap[c]) subMap[c] = { n: 0, supply: 0, vat: 0, total: 0 }; subMap[c].n++; subMap[c].supply += v.supply; subMap[c].vat += v.vat; subMap[c].total += v.total; });
  const subRows = P_CATS.map(c => { const r = subMap[c] || { n: 0, supply: 0, vat: 0, total: 0 };
    return el('tr', { 'data-cat': c }, el('td', null, el('b', null, c), P_TAXFREE[c] ? el('span', { class: 'chip ok' }, '비과세') : null), el('td', { class: 'n' }, r.n + '건'), el('td', { class: 'n' }, num(r.supply)), el('td', { class: 'n' }, num(r.vat)), el('td', { class: 'n' }, num(r.total))); });
  return el('div', { class: 'doc exp-tax-doc', id: 'exp-tax-doc' }, el('h3', null, '경비 · 영수증 지출 증빙 철'),
    el('div', { class: 'dsub' }, (site.name || '') + ' · 작성일 ' + today() + ' · ' + list.length + '건 / 합계(VAT 포함) ' + won(sums.total) + ' · 영수증 첨부 ' + withRec.length + '건'),
    el('table', null, el('thead', null, el('tr', null, ['일자', '결제수단', '공무분류', '사용처', '공급가액', '부가세 (10%)', '합계 (VAT 포함)', '영수증'].map((h, i) => el('th', { class: i >= 4 && i <= 6 ? 'n' : null }, h)))),
      el('tbody', null, rows.concat([el('tr', { class: 'tot' }, el('td', { colspan: '4' }, '합계 (' + list.length + '건)'), el('td', { class: 'n' }, num(sums.supply)), el('td', { class: 'n' }, num(sums.vat)), el('td', { class: 'n' }, num(sums.total)), el('td', null, '첨부 ' + withRec.length + '건'))]))),
    el('h4', { class: 'sd-h4' }, '공무 5분류 소계 (노무 · 자재 · 장비 · 외주 · 현장경비)'),
    el('table', { id: 'exp-doc-acct-sum' }, el('thead', null, el('tr', null, el('th', null, '공무분류'), el('th', { class: 'n' }, '건수'), el('th', { class: 'n' }, '공급가액'), el('th', { class: 'n' }, '부가세'), el('th', { class: 'n' }, '합계 (VAT 포함)'))), el('tbody', null, subRows)),
    el('p', null, '부가세 = 공급가액 × 10% (원 미만 절사) · 합계 = 공급가 + 부가세. 노무(직영·일용 일당)는 비과세 0원입니다.'),
    withRec.length ? el('h4', { class: 'sd-h4' }, '영수증 사진 첨부 (' + withRec.length + '건)') : null,
    withRec.length ? el('div', { class: 'psheet' }, tiles) : el('p', null, '첨부된 영수증 사진이 없습니다.'),
    el('p', null, '위 경비 지출 내역과 영수증 사진을 확인합니다. ' + today() + ' · ' + (S.company ? S.company.name : '')));
}

/* ===================== 공통 폼 ===================== */

function blankForm() {
  return { doc_type: 'statement', target_cat: 'mat', title: '', supplier: '', doc_no: '', doc_date: today(), amount: 0, fields: {}, items: [{ name: '', spec: '', qty: 1, unit: '개', price: 0 }], photoFile: null, photoPreview: null };
}

/* ===================== v=20261231-3 — 시제품 v4.18 「경비·영수증」(현장소장) 이식 =====================
   · ① 경비 등록 — 결제수단 → 공무 5분류(노무·자재·장비·외주·현장경비)·사용처·금액 → 영수증 사진(필수)
   · ② 내가 올린 경비 — 본사 확인 상태 · 공급가/VAT/합계 3열 · 공무 5분류 소계
   · 저장은 기존 Supabase 경로 그대로(expense_receipts · Storage receipts) — uploadReceiptAndInsert() */
const E_FORM = { pay: '', cat: '현장경비', amt: '', memo: '', file: null, preview: null };

function viewReceiptSojang() {
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, '권한이 부여된 현장이 없습니다. 본사가 [계약 → 현장]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.receipt.site || !sites.some(s => s.id === S.receipt.site)) S.receipt.site = sites[0].id;
  const sid = S.receipt.site;
  const site = siteById(sid) || {};
  const f = E_FORM;
  const wrap = el('div', { class: 'col', id: 'rc-sojang' });

  wrap.append(el('div', null,
    el('h1', null, '경비·영수증'),
    el('div', { class: 'sub' }, '현장에서 쓴 돈은 ', el('b', null, '결제수단'), '만 고르고 공무 분류·사용처·금액·영수증 사진을 붙이면 끝. 실행예산 대조와 승인은 본사가 합니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || ''))));
  wrap.append(jumpChips([['sec-exp-add', '경비 등록', 1], ['sec-exp-my', '내가 올린 경비', 2]]));

  /* ---------- ① 경비 등록 ---------- */
  const proofBox = el('div', { class: 'proofbox' + (f.file ? ' has' : ''), id: 'expProof' });
  const drawProof = () => {
    proofBox.replaceChildren();
    proofBox.className = 'proofbox' + (f.file ? ' has' : '');
    if (f.file) {
      proofBox.append(el('img', { src: f.preview, alt: '영수증 사진' }),
        el('div', { class: 'pm' }, el('b', null, '영수증 사진 첨부됨'), el('span', null, f.file.name)),
        el('label', { class: 'btn sm filebtn' }, '다른 사진', el('input', { type: 'file', accept: 'image/*', id: 'exp-photo', 'aria-label': '영수증 사진 다시 선택', onchange: ev => onPick(ev) })),
        el('button', { type: 'button', class: 'btn sm', id: 'btn-exp-clear', onclick: () => { f.file = null; f.preview = null; render(); } }, '빼기'));
    } else {
      proofBox.append(el('div', { class: 'pm' }, el('b', null, '영수증 사진 첨부 *'), el('span', null, '사진 찍기 / 파일 선택')),
        el('label', { class: 'btn sm filebtn' }, '사진 선택', el('input', { type: 'file', accept: 'image/*', id: 'exp-photo', 'aria-label': '영수증 사진 선택', onchange: ev => onPick(ev) })));
    }
  };
  const onPick = ev => { const file = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!file) return; f.file = file; f.preview = URL.createObjectURL(file); render(); };

  const payBtns = P_PAYS.map(([v, sub], i) => el('button', { type: 'button', class: 'payseg-b', id: 'payopt-' + i, 'aria-pressed': String(f.pay === v), onclick: () => { f.pay = v; render(); } },
    el('b', null, v), el('span', null, sub)));
  const amtInp = el('input', { id: 'exAmt', type: 'number', inputmode: 'numeric', min: '0', step: '1000', value: f.amt, placeholder: '예: 38000', 'aria-label': '금액 (원 · VAT 포함)', oninput: e => { f.amt = e.target.value; } });
  const memoInp = el('input', { id: 'exMemo', type: 'text', value: f.memo, placeholder: '예: 철근공 5명 중식 (김밥·음료)', 'aria-label': '사용처 (내용)', oninput: e => { f.memo = e.target.value; } });
  const catSel = el('select', { id: 'exCat', 'aria-label': '공무 분류', onchange: e => { f.cat = e.target.value; } },
    P_CATS.map(c => el('option', { value: c, selected: f.cat === c }, c)));
  const addBtn = el('button', { type: 'button', class: 'btn pri big', id: 'btn-add-exp', style: 'width:100%', onclick: async () => {
    if (!f.pay) { flash('결제수단을 먼저 고르세요.', 'warn'); return; }
    const amt = Math.round(Number(f.amt) || 0);
    if (!(amt > 0)) { flash('금액을 입력해 주세요.', 'warn'); amtInp.focus(); return; }
    if (!String(f.memo || '').trim()) { flash('사용처(내용)를 입력해 주세요.', 'warn'); memoInp.focus(); return; }
    if (!f.file) { flash('영수증 사진을 첨부해 주세요.', 'warn'); return; }
    addBtn.disabled = true; addBtn.textContent = '등록 중…';
    const res = await uploadReceiptAndInsert({ companyId: S.company.id, siteId: sid, logId: null, date: today(), cat: f.cat, amount: amt, pay: f.pay, memo: String(f.memo).trim(), file: f.file });
    addBtn.disabled = false; addBtn.textContent = '경비 등록';
    if (!res.ok) { flash(res.message, 'bad'); return; }
    flash(f.cat + ' ' + won(amt) + ' 경비를 등록했습니다 — 본사 확인 대기로 올라갔습니다.');
    f.pay = ''; f.amt = ''; f.memo = ''; f.file = null; f.preview = null; f.cat = '현장경비';
    await reloadNow();
  } }, '경비 등록');
  drawProof();
  wrap.append(el('section', { class: 'card', id: 'sec-exp-add' },
    secHead(1, '경비 등록', '① 결제수단 → ② 공무 분류(노무·자재·장비·외주·현장경비)·사용처·금액 → ③ 영수증 사진', el('span', { class: 'chip or' }, '1분 컷')),
    el('div', { class: 'mlbl', style: 'margin-bottom:6px' }, '결제수단 *'),
    el('div', { class: 'payseg', role: 'group', 'aria-label': '결제수단' }, payBtns),
    el('div', { class: 'expform2' },
      el('label', null, '공무 분류', catSel),
      el('label', null, el('span', null, '금액 (원 · VAT 포함) *'), amtInp),
      el('label', { class: 'ex-memo' }, el('span', null, '사용처 (내용) *'), memoInp)),
    proofBox,
    el('div', { class: 'row', style: 'margin-top:12px' }, addBtn),
    el('div', { class: 'ksub', style: 'margin-top:6px' }, '공무 5분류(노무·자재·장비·외주·현장경비)만 고르면 실행예산 5분류에 그대로 귀속됩니다 — 노무는 비과세(VAT 0원), 나머지는 과세(VAT 10% 원미만 절사)입니다. 등록하면 본사 「확인·마감」으로 올라갑니다.')));

  /* ---------- ② 내가 올린 경비 ---------- */
  const list = S.data.receipts.filter(r => r.site_id === sid).slice().sort((a, b) => String(b.spent_date || '').localeCompare(String(a.spent_date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const stChip = st => st === 'ok' ? el('span', { class: 'chip ok' }, '정산 승인') : st === 'rej' ? el('span', { class: 'chip bad' }, '수정 요청') : el('span', { class: 'chip warn' }, '본사 확인 대기');
  const rows = list.map(x => {
    const cat = catOf(x), v = pVat(x.amount, cat), free = !!P_TAXFREE[cat];
    return el('tr', { 'data-exp': x.id },
      el('td', null, mdShort(x.spent_date)),
      el('td', null, el('span', { class: 'chip ' + (x.pay === '법인카드' ? 'or' : (x.pay === '개인카드 선결제' ? 'warn' : '')) }, x.pay || '—')),
      el('td', null, el('b', null, cat)),
      el('td', { class: 'wrap' }, (x.memo || '') + (x.status === 'rej' && x.hq_memo ? ' · 반려 사유: ' + x.hq_memo : (x.status === 'ok' && x.hq_memo ? ' · ' + x.hq_memo : ''))),
      el('td', { class: 'n' }, num(v.supply)),
      el('td', { class: 'n' }, free ? el('span', { class: 'chip ok' }, '비과세 0') : num(v.vat)),
      el('td', { class: 'n' }, el('b', null, num(v.total) + '원')),
      el('td', null, stChip(x.status)),
      el('td', null, x.receipt_path ? el('button', { type: 'button', class: 'btn sm', id: 'exp-photo-view-' + x.id, onclick: () => openExpPhoto(x) }, '영수증') : el('span', { class: 'ksub' }, '—')));
  });
  wrap.append(el('section', { class: 'card', id: 'sec-exp-my' },
    secHead(2, '내가 올린 경비', '본사 확인 상태 · 공무 5분류(노무·자재·장비·외주·현장경비) · 공급가/VAT/합계 3열', el('span', { class: 'ksub' }, list.length + '건')),
    (() => {
      if (!list.length) return el('div', { class: 'empty' }, '아직 올린 경비가 없습니다 — 위에서 첫 경비를 등록하세요.');
      const tbl = el('div', { class: 'scroll' }, el('table', { class: 'tbl', id: 'exp-my-table' },
        el('thead', null, el('tr', null, el('th', null, '일자'), el('th', null, '결제수단'), el('th', null, '공무분류'), el('th', null, '사용처'), el('th', { class: 'n' }, '공급가액'), el('th', { class: 'n' }, '부가세 (10%)'), el('th', { class: 'n' }, '합계 (VAT 포함)'), el('th', null, '상태'), el('th', null, ''))),
        el('tbody', null, rows)));
      return [tbl, acctSumHTML(list, 'exp-my-acctsum')];
    })()));
  return wrap;
}
