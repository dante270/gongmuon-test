// 안전관리비 탭 — 시제품(app.html v4.18) 4섹션 구조 이식 (v=20261231-3)
//   1) 구매목록 및 영수증  2) 지급 및 사용현황  3) 누락보완  4) 정산마감 · 제출서류 인쇄
//   · 민간·미적용 현장이면 시제품과 같은 미적용 안내(#sec-safety-off) + [정산 관리 켜기]
import { S } from '../state.js?v=20261231-3';
import { sb, errorText } from '../client.js?v=20261231-3';
import { insertSafetyItem, setSafetyStatus, deleteSafetyItem, updateRow, addSafetyDocs } from '../data.js?v=20261231-3';
import { el, col, stat, dlabel, today, won, num, vatOf, unc, moneyInput, flash, openModal, closeModal } from '../util.js?v=20261231-3';
import { isHQ, isExec, mySites, siteById, siteName, safetyItemsOf, safeMissing, safeUsedAmount, safetyManaged } from '../derive.js?v=20261231-3';
import { SAFE_CATS, safeDocsFor } from '../config.js?v=20261231-3';
import { signedFile } from './media.js?v=20261231-3';
import { venIn } from './subcon.js?v=20261231-3';
import { render, reloadNow } from '../shell.js?v=20261231-3';
import { secHead, jumpChips } from './exec_common.js?v=20261231-3';

const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);
const N = v => Number(v) || 0;

export function viewGongmu() {
  const wrap = col();
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, (isHQ() || isExec()) ? '등록된 현장이 없습니다. [계약 → 현장 · 원도급 등록]에서 현장을 먼저 등록해 주세요.' : '권한이 부여된 현장이 없습니다. 본사가 [계약 → 현장 · 원도급 등록]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.gongmu.site || !sites.some(s => s.id === S.gongmu.site)) S.gongmu.site = sites[0].id;
  const sid = S.gongmu.site;
  const site = siteById(sid) || {};
  const managed = safetyManaged(site);
  const items = safetyItemsOf(sid).slice().sort((a, b) => (String(a.spent_date) < String(b.spent_date) ? 1 : -1));
  const ro = isExec();
  const canHq = isHQ() && !ro;

  const filt = el('div', { class: 'expfbar', id: 'sf-site-bar' },
    el('label', null, '현장 ', el('select', { id: 'sf-site', onchange: e => { S.gongmu.site = e.target.value; render(); } },
      sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name + (safetyManaged(s) ? '' : ' (미적용)'))))));

  /* ---------- 미적용 현장: 시제품 #sec-safety-off 안내 + [정산 관리 켜기] ---------- */
  if (!managed) {
    const keepN = items.length;
    const onBtn = canHq
      ? el('button', { type: 'button', class: 'btn pri', id: 'btn-safety-on', onclick: async ev => {
          ev.target.disabled = true;
          const r = await updateRow('sites', sid, { safety_manage: true });
          ev.target.disabled = false;
          if (!r.ok) { flash(r.message, 'bad'); return; }
          flash(siteName(sid) + ' 안전관리비 정산 관리를 켰습니다.');
          await reloadNow();
        } }, '정산 관리 켜기')
      : el('span', { class: 'ksub' }, '본사·현장소장이 [정산 관리 켜기]로 켤 수 있습니다.');
    wrap.append(
      el('div', null,
        el('h1', null, '안전관리비'),
        el('div', { class: 'sub' }, '이 현장은 ', el('b', null, '민간 현장 · 안전관리비 정산 관리 미적용(선택)'), ' 상태입니다.'),
        el('div', { class: 'ksub', style: 'margin-top:2px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || ''), ' · 발주 구분 ' + (site.order_kind || '민간'))),
      filt,
      el('section', { class: 'card', id: 'sec-safety-off' },
        secHead(1, '안전관리비 정산 관리 — 미적용', '민간 현장 기본값 · 필요하면 수동으로 켤 수 있습니다', el('span', { class: 'chip', id: 'safety-off-chip' }, '미적용')),
        el('div', { class: 'safetyoff' },
          el('span', { class: 'chip' }, (site.order_kind || '민간') + ' 현장'),
          el('b', { class: 'so-ttl', id: 'safety-off-title' }, (site.order_kind || '민간') + ' 현장 · 안전관리비 정산 관리 미적용(선택)'),
          el('p', { class: 'sub' }, '안전관리비 정산 관리를 쓰지 않도록 설정된 현장입니다. 상단 경보와 확인·마감의 안전관리비 누락 경고는 띄우지 않습니다.'),
          el('p', { class: 'ksub' }, '기존에 등록한 안전관리비 자료(계상액·구매 내역 ', el('b', null, keepN + '건'), ')는 그대로 보존됩니다. 산업안전보건법 제72조 — 총공사금액 2,000만 원 이상인 공사는 안전관리비를 계상·사용해야 하므로 필요하면 언제든 다시 켤 수 있습니다.'),
          onBtn)));
    if (keepN) {
      wrap.append(el('section', { class: 'card', id: 'sec-safety-preserved' },
        secHead(2, '보존된 기존 안전관리비 기록', '미적용 전환 전에 등록한 기록 — 지우지 않고 그대로 보존합니다', el('span', { class: 'chip' }, keepN + '건 · ' + num(safeUsedAmount(sid)) + '원')),
        items.map(it => el('div', { class: 'srec', style: 'opacity:.85' }, el('div', { class: 'srec-l' }, el('b', null, (it.spent_date ? dlabel(it.spent_date) : '') + ' · ' + (it.cat || '')), el('span', null, (it.name || '') + (it.vendor ? ' · ' + it.vendor : ''))), el('b', null, won(it.amount))))));
    }
    return wrap;
  }

  /* ---------- 적용 현장 — 시제품 4섹션 ---------- */
  const budgetAmt = N(site.safety_budget);
  const used = safeUsedAmount(sid);
  const missItems = items.filter(x => safeMissing(x).length > 0);
  const rate = budgetAmt ? used / budgetAmt * 100 : 0;

  const head = el('div', null,
    el('h1', null, '안전관리비'),
    el('div', { class: 'sub' }, '실제 현장처럼 ', el('b', null, '구매 1건(공통 구매 증빙 1세트)'), ' ↔ ', el('b', null, '지급·설치 여러 건(날짜·대상·장소별 분할 누적)'), '으로 관리합니다. 구매 등록 → 지급·설치 기록 → 누락 사진·증빙 보완 → ', el('b', null, '정산 마감'), ' → ', el('b', null, '제출서류 인쇄'), '까지 이 화면에서 끝냅니다. 공통 구매 증빙은 세금신고서·거래명세서·구매사진(영수증) 3종입니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || ''), ro ? ' · 대표 조회 전용' : ''));

  const stats = el('div', { class: 'stats k4', id: 'sf-kpis' },
    el('div', { class: 'stat' }, el('span', null, '안전관리비 계상액'), el('b', null, num(budgetAmt), el('small', null, '원')), el('em', null, '도급 대비 ' + f1(budgetAmt / (N(site.amount) || 1) * 100) + '%'),
      canHq ? el('button', { type: 'button', class: 'btn sm', id: 'btn-safety-budget', style: 'margin-top:6px', onclick: openBudgetModal }, '계상액 · 사용계획서 등록') : null),
    el('div', { class: 'stat' }, el('span', null, '집행액 · 집행률'), el('b', null, f1(rate), el('small', null, '%')), el('em', null, num(used) + '원 사용')),
    el('div', { class: 'stat' }, el('span', null, '증빙 완비'), el('b', null, (items.length - missItems.length), el('small', null, '건'))),
    el('div', { class: 'stat' + (missItems.length ? ' hi' : '') }, el('span', null, '증빙 누락'), el('b', null, missItems.length, el('small', null, '건'))));
  const chips = jumpChips([['sec-safety-table', '구매목록 및 영수증', 1], ['sec-safety-rec', '지급 및 사용현황', 2], ['sec-safety-fix', '누락보완', 3], ['sec-safety-print', '정산마감 · 제출서류 인쇄', 4]]);

  /* 1 구매목록 및 영수증 */
  const tableRows = items.map(x => {
    const miss = safeMissing(x), req = safeDocsFor(x.cat);
    const badges = req.map(([k, label]) => { const d = (x.docs || {})[k]; return el('span', { class: 'chip ' + (d && d.path ? 'ok' : 'bad'), style: 'margin:0 4px 4px 0' }, (d && d.path ? '✓ ' : '✕ ') + label); });
    const acts = el('div', { class: 'row', style: 'gap:6px;align-items:center' },
      el('span', { class: 'chip ' + (miss.length ? 'bad' : 'ok') }, miss.length ? '누락 ' + miss.length + '건' : '증빙 완비 ✓'),
      ro ? null : el('button', { type: 'button', class: 'btn pri sm', 'data-safety-act': 'docs', onclick: () => openDocsModal(x) }, miss.length ? '증빙·사진 올리기 / 보완' : '증빙 보기'),
      canHq ? (x.status !== 'ok' ? el('button', { type: 'button', class: 'btn sm', onclick: async () => { const r = await setSafetyStatus(x, 'ok'); if (!r.ok) flash(r.message, 'bad'); else flash('안전관리비 증빙을 확인 처리했습니다.'); await reloadNow(); } }, '증빙 확인') : null) : null,
      canHq ? (x.status !== 'rej' ? el('button', { type: 'button', class: 'btn sm', onclick: async () => { const r = await setSafetyStatus(x, 'rej'); if (!r.ok) flash(r.message, 'bad'); else flash('안전관리비 항목을 반려했습니다.', 'warn'); await reloadNow(); } }, '반려') : null) : null,
      (!ro && (isHQ() || x.status !== 'ok')) ? el('button', { type: 'button', class: 'btn sm bad', onclick: async () => { if (!window.confirm('이 안전관리비 사용 내역과 첨부 증빙 파일을 지울까요?')) return; const r = await deleteSafetyItem(x); if (!r.ok) flash(r.message, 'bad'); else flash('사용 내역과 증빙 파일을 지웠습니다.'); await reloadNow(); } }, '삭제') : null);
    return el('tr', { 'data-safety': x.id },
      el('td', null, dlabel(x.spent_date || '')),
      el('td', null, el('span', { class: 'chip or' }, x.cat || '')),
      el('td', { class: 'wrap' }, el('b', null, x.name || ''), el('br'), el('span', { class: 'ksub' }, [x.vendor, x.memo].filter(Boolean).join(' · '))),
      el('td', { class: 'n' }, el('b', null, num(x.amount) + '원'), el('div', { class: 'ksub' }, 'VAT ' + num(vatOf(x.amount)) + ' · 합계 ' + num(N(x.amount) + vatOf(x.amount)))),
      el('td', { class: 'wrap', style: 'min-width:220px' }, ...badges),
      el('td', null, acts));
  });
  const addBtn = ro ? el('span', { class: 'ksub' }, '대표 조회 전용') : el('button', { type: 'button', class: 'btn pri sm', id: 'btn-safety-add', onclick: openAddModal }, '+ 안전관리비 구매·영수증 등록');
  const tableSec = el('section', { class: 'card', id: 'sec-safety-table' },
    secHead(1, '구매목록 및 영수증', '구매 건별 공통 구매 증빙(세금계산서·거래명세서·구매사진·영수증) 현황 — 구매 1건 = 증빙 1세트', addBtn),
    items.length ? el('div', { class: 'scroll' }, el('table', { class: 'tbl', id: 'safety-table' },
      el('thead', null, el('tr', null, ['구매일', '구분', '구매 내역', '금액', '공통 구매 증빙', '상태 · 보기'].map((h, i) => el('th', { class: i === 3 ? 'n' : null }, h)))),
      el('tbody', null, tableRows))) : el('div', { class: 'empty' }, '등록된 안전관리비 구매 내역이 없습니다 — ' + (ro ? '' : '[+ 안전관리비 구매·영수증 등록]으로 ') + '첫 구매 건을 등록하세요.'),
    el('div', { class: 'ksub', style: 'margin-top:6px' }, '구매 건을 등록하면 ', el('b', null, '2) 지급 및 사용현황'), '에서 날짜·대상·장소별 분할 누적합니다. 공통 구매 증빙은 세금계산서·거래명세서·구매사진(영수증) 3종입니다.'));

  /* 2 지급 및 사용현황 */
  let recTotal = 0;
  const recBlocks = items.map(x => {
    const rs = Array.isArray(x.records) ? x.records : [{ date: x.spent_date, who: x.vendor || '', place: siteName(sid), item: x.name, memo: x.memo || '', photo: null }];
    recTotal += rs.length;
    return el('div', { class: 'srecgrp', 'data-safety-rec-group': x.id },
      el('div', { class: 'row between', style: 'gap:6px;flex-wrap:wrap' },
        el('span', null, el('span', { class: 'chip or' }, x.cat || ''), ' ', el('b', null, x.name || ''), ' ', el('span', { class: 'ksub' }, dlabel(x.spent_date || '') + ' · ' + (x.vendor || '') + ' · ' + won(x.amount) + ' · ' + (x.cat === '안전시설비' ? '설치' : '지급') + ' 기록 ' + rs.length + '건'))),
      el('div', { class: 'sreclist', style: 'margin-top:6px' }, ...rs.map(r => {
        const docPath = Object.values(x.docs || {}).map(d => d && d.path).filter(Boolean)[0];
        return el('div', { class: 'srec' },
          el('div', { class: 'srec-l' }, el('b', null, dlabel(r.date || x.spent_date || '')), el('span', null, [r.who || x.vendor, r.place || siteName(sid), r.item || x.name, r.memo || x.memo].filter(Boolean).join(' · '))),
          r.photo && r.photo.url ? el('img', { class: 'srec-th', src: r.photo.url, alt: '지급·설치 사진' }) : (docPath ? signedFile('safety-docs', docPath, '증빙', 48) : el('span', { class: 'chip bad' }, '사진 없음')));
      })));
  });
  const recSec = el('section', { class: 'card', id: 'sec-safety-rec' },
    secHead(2, '지급 및 사용현황', '구매 건에 연결된 분할 지급·설치 기록 — 날짜·대상·장소·품목·사진', el('span', { class: 'chip' }, '기록 ' + recTotal + '건')),
    ...(recBlocks.length ? recBlocks : [el('div', { class: 'empty' }, '등록된 안전관리비 구매 건이 없습니다 — 1) 구매목록 및 영수증에서 먼저 구매를 등록하세요.')]));

  /* 3 누락보완 */
  const fixRows = missItems.map(x => {
    const miss = safeMissing(x);
    return el('div', { class: 'pend', style: 'margin-top:8px;border-color:#FECDCA' },
      el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, x.name || ''), el('span', { class: 'chip bad' }, '누락 ' + miss.length + '건 · ' + miss.map(m => m[1]).join(' · ')),
        el('span', { class: 'ksub', style: 'margin-left:auto' }, dlabel(x.spent_date || '') + ' · ' + (x.vendor || '') + ' · ' + won(x.amount) + '원')),
      el('div', { class: 'cmp over' }, el('b', null, miss.map(m => m[1]).join(' · ') + ' 증빙 누락'), el('span', null, '그대로 제출하면 준공 정산에서 컷트될 수 있습니다 (' + won(x.amount) + '원)')),
      ro ? null : el('div', { class: 'pend-actions' }, el('button', { type: 'button', class: 'btn pri sm', onclick: () => openDocsModal(x) }, '누락 증빙 보완 바로가기')));
  });
  const fixSec = el('section', { class: 'card', id: 'sec-safety-fix' },
    secHead(3, '누락보완', '증빙·사진이 빠진 건만 추려서 바로 업로드·보완합니다', el('span', { class: 'chip ' + (missItems.length ? 'bad' : 'ok') }, missItems.length ? '누락 ' + missItems.length + '건' : '누락 없음')),
    ...(missItems.length ? fixRows : [el('div', { class: 'note ok' }, '증빙이 모두 완비되었습니다 — 제출할 수 있습니다.')]));

  /* 4 정산마감 · 제출서류 인쇄 */
  const docTable = items.length ? el('table', { class: 'tbl' },
    el('thead', null, el('tr', null, ['구매일', '구분', '구매 내역', '거래처', '금액', 'VAT', '합계'].map((h, i) => el('th', { class: i >= 4 ? 'n' : null }, h)))),
    el('tbody', null, items.map(x => el('tr', null, el('td', null, String(x.spent_date || '').slice(0, 10)), el('td', null, x.cat || ''), el('td', null, x.name || ''), el('td', null, x.vendor || '—'),
      el('td', { class: 'n' }, num(x.amount)), el('td', { class: 'n' }, num(vatOf(x.amount))), el('td', { class: 'n' }, num(N(x.amount) + vatOf(x.amount))))))) : null;
  const printDoc = el('div', { class: 'doc', id: 'safety-print-doc' },
    el('h3', null, '안전관리비 사용내역서'),
    el('div', { class: 'dsub' }, (site.name || '') + ' · ' + today() + ' 기준'),
    el('table', null, el('tbody', null,
      el('tr', null, el('th', null, '현장명'), el('td', null, site.name || ''), el('th', null, '발주 구분'), el('td', null, site.order_kind || '민간')),
      el('tr', null, el('th', null, '안전관리비 계상액'), el('td', null, won(budgetAmt)), el('th', null, '집행액 · 집행률'), el('td', null, won(used) + ' · ' + f1(rate) + '%')),
      el('tr', null, el('th', null, '증빙 완비 / 누락'), el('td', null, (items.length - missItems.length) + '건 / ' + missItems.length + '건'), el('th', null, '작성일'), el('td', null, today())))),
    docTable,
    el('p', null, '위 금액은 안전관리비 사용내역(공급가 기준 · 부가세 별도)이며, 증빙(세금계산서·거래명세서·구매사진·영수증)은 별첨합니다. 산업안전보건법 제72조에 따라 계상·사용 내역을 정산합니다.'),
    el('p', null, '사업주 ' + (S.company && S.company.name || '') + ' 대표 ' + (S.company && S.company.ceo_name || '') + ' (서명 또는 인)'));
  const printSec = el('section', { class: 'card', id: 'sec-safety-print' },
    secHead(4, '정산마감 · 제출서류 인쇄', '정산 마감 + 사용내역서(구매 품목) · 구매 공통 증빙 현황 · 분할 지급·설치 내역 · 지급·설치 사진대지 + 안전관리비 사용계획서를 인쇄합니다', el('span', { class: 'chip warn', id: 'safety-close-chip' }, '정산 마감 전')),
    items.length ? el('div', { class: 'safety-preview' }, printDoc) : el('div', { class: 'empty', style: 'margin-top:8px' }, '등록된 안전관리비 사용 내역이 없습니다 — 사용 건을 등록하면 제출서류 미리보기가 만들어집니다.'),
    el('div', { class: 'row noprint', style: 'margin-top:12px' },
      el('button', { type: 'button', class: 'btn pri sm', id: 'btn-safety-print', onclick: () => { const old = document.title; document.title = '안전관리비_사용내역서_' + (site.name || ''); try { window.print(); } catch (e) { flash('이 화면에서는 인쇄가 막혀 있습니다.', 'warn'); } setTimeout(() => { document.title = old; }, 800); } }, '제출서류 인쇄 / PDF'),
      el('span', { class: 'ksub' }, ro ? '대표 조회 전용 — 자료 등록·보완은 본사·현장소장이 합니다. 인쇄는 가능합니다.' : '증빙 보완·정산 마감은 SQL 적용 후 저장됩니다 — 지금은 증빙 등록·보완과 인쇄를 사용할 수 있습니다.')));

  wrap.append(head, filt, stats, chips, tableSec, recSec, fixSec, printSec);
  return wrap;
}

/* ===================== [+ 안전관리비 구매·영수증 등록] 모달 ===================== */
function openAddModal() {
  if (isExec()) return;
  const sid = S.gongmu.site;
  const dateInp = el('input', { id: 'sf-date', type: 'date', value: today() });
  const catSel = el('select', { id: 'sf-cat' }, SAFE_CATS.map(c => el('option', { value: c }, c)));
  const nameInp = el('input', { id: 'sf-name', placeholder: '예: 3층 안전난간·작업발판 40m' });
  const vendorInp = venIn({ id: 'sf-vendor', placeholder: '거래처' }, '안전관리비');
  const amtInp = moneyInput({ id: 'sf-amount', placeholder: '1,860,000' });
  const memoInp = el('input', { id: 'sf-memo', placeholder: '예: 설치 전·후 사진 첨부' });
  const docBox = el('div', { class: 'col', style: 'gap:0' });
  const fileInputs = {};
  const drawDocs = () => {
    const req = safeDocsFor(catSel.value), isPpe = catSel.value === '개인보호구';
    docBox.replaceChildren(
      el('div', { class: 'sub', style: 'margin:6px 0 2px;font-weight:800' }, isPpe ? '개인보호구(ppe) · 필수 증빙 5종' : '시설·기타(facility) · 필수 증빙 4종'),
      ...req.map(([k, label]) => { const inp = el('input', { type: 'file', accept: 'image/*,application/pdf', 'data-doc': k, 'aria-label': label + ' 파일' }); fileInputs[k] = inp; return el('div', { class: 'upload-row' }, el('span', { class: 'lbl' }, label), inp); }));
  };
  catSel.addEventListener('change', drawDocs); drawDocs();
  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'sf-save', onclick: async () => {
    const name = nameInp.value.trim();
    if (!name) { flash('품명·사용 내역을 적어 주세요.', 'warn'); nameInp.focus(); return; }
    const amount = unc(amtInp.value);
    if (!amount) { flash('금액을 적어 주세요.', 'warn'); amtInp.focus(); return; }
    const reqKeys = safeDocsFor(catSel.value).map(([k]) => k), files = {};
    for (const k of reqKeys) { const inp = fileInputs[k]; if (inp && inp.files && inp.files[0]) files[k] = inp.files[0]; }
    saveBtn.disabled = true; saveBtn.textContent = '업로드·저장 중…';
    const res = await insertSafetyItem({ companyId: S.company.id, siteId: sid, spentDate: dateInp.value || today(), cat: catSel.value, name, vendor: vendorInp.value, amount, memo: memoInp.value, files, requiredKeys: reqKeys });
    saveBtn.disabled = false; saveBtn.textContent = '사용 내역 저장';
    if (!res.ok) { flash(res.message, 'bad'); return; }
    if (res.missing && res.missing.length) flash('저장했습니다. 필수 증빙 ' + res.missing.length + '종이 비어 있어 [서류 누락]으로 표시됩니다.', 'warn');
    else flash('저장했습니다. 필수 증빙 ' + reqKeys.length + '종이 모두 첨부되어 [증빙 완비]입니다.');
    closeModal(); await reloadNow();
  } }, '사용 내역 저장');
  openModal('+ 안전관리비 구매·영수증 등록 — ' + siteName(sid), el('div', { class: 'col', id: 'sf-add-modal', style: 'gap:8px' },
    el('div', { class: 'sub' }, '품목 분류를 바꾸면 필수 증빙이 개인보호구 5종 / 그 외 4종으로 자동으로 바뀝니다. 첨부 파일은 비공개 Storage(safety-docs 버킷)에 업로드됩니다. 금액은 공급가 기준입니다.'),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '사용일자', dateInp), el('label', { class: 'f' }, '법정 사용항목', catSel), el('label', { class: 'f', style: 'flex:2 1 240px' }, '품명', nameInp), el('label', { class: 'f' }, '금액 (원, 공급가)', amtInp)),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '거래처', vendorInp), el('label', { class: 'f', style: 'flex:3 1 260px' }, '메모', memoInp)),
    docBox),
    [el('button', { type: 'button', class: 'btn', id: 'sf-add-cancel', onclick: closeModal }, '취소'), saveBtn]);
}

/* ===================== 증빙 보기 · 누락 보완 모달 ===================== */
function openDocsModal(item) {
  const ro = isExec();
  const req = safeDocsFor(item.cat);
  const missing = safeMissing(item);
  const fileInputs = {};
  const list = el('div', { class: 'col', style: 'gap:6px' }, ...req.map(([k, label]) => {
    const d = (item.docs || {})[k];
    const row = el('div', { class: 'upload-row', style: 'align-items:center' },
      el('span', { class: 'chip ' + (d && d.path ? 'ok' : 'bad') }, (d && d.path ? '✓ ' : '✕ ') + label),
      d && d.path ? signedFile('safety-docs', d.path, d.file || label, 44) : el('span', { class: 'ksub' }, '미첨부'));
    if (!ro && missing.some(m => m[0] === k)) {
      const inp = el('input', { type: 'file', accept: 'image/*,application/pdf', 'data-doc': k, 'aria-label': label + ' 보완 파일' });
      fileInputs[k] = inp; row.append(inp);
    }
    return row;
  }));
  const body = el('div', { class: 'col', id: 'sf-docs-modal', style: 'gap:8px' },
    el('div', { class: 'sub' }, (item.cat || '') + ' · ' + (item.name || '') + ' · ' + won(item.amount) + (item.vendor ? ' · ' + item.vendor : '')),
    missing.length ? el('div', { class: 'note warn' }, '누락 증빙 ' + missing.length + '종: ' + missing.map(m => m[1]).join(' · ')) : el('div', { class: 'note ok' }, '필수 증빙이 모두 첨부되었습니다.'),
    list);
  const actions = [el('button', { type: 'button', class: 'btn', id: 'sf-docs-close', onclick: closeModal }, '닫기')];
  if (!ro && missing.length) actions.push(el('button', { type: 'button', class: 'btn pri', id: 'sf-docs-save', onclick: async ev => {
    const files = {};
    for (const [k, inp] of Object.entries(fileInputs)) if (inp.files && inp.files[0]) files[k] = inp.files[0];
    if (!Object.keys(files).length) { flash('보완할 증빙 파일을 골라 주세요.', 'warn'); return; }
    ev.target.disabled = true;
    const res = await addSafetyDocs(item, files);
    ev.target.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    flash('증빙 ' + Object.keys(files).length + '종을 보완했습니다.');
    closeModal(); await reloadNow();
  } }, '증빙 보완 저장'));
  openModal('증빙 · ' + (item.name || '안전관리비'), body, actions);
}

/* ===================== 계상액 · 사용계획서 등록 모달 ===================== */
function openBudgetModal() {
  if (!isHQ() || isExec()) return;
  const sid = S.gongmu.site, site = siteById(sid) || {};
  const inp = moneyInput({ id: 'sf-budget', value: num(site.safety_budget || 0), placeholder: '예: 42,000,000' });
  openModal('안전관리비 계상액 · 사용계획서 등록 — ' + (site.name || ''), el('div', { class: 'col', id: 'sf-budget-modal', style: 'gap:8px' },
    el('div', { class: 'sub' }, '도급금액의 약 1.48%(시연 예시 요율)를 참고 계상액으로 제안합니다. 저장하면 상단 KPI·도급 대비 비율이 바로 바뀝니다.'),
    el('label', { class: 'f' }, '계상액 (예산, 원)', inp)),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'),
      el('button', { type: 'button', class: 'btn pri', id: 'sf-budget-save', onclick: async ev => {
        const v = Math.max(0, Math.round(unc(inp.value)));
        ev.target.disabled = true;
        const r = await updateRow('sites', sid, { safety_budget: v });
        ev.target.disabled = false;
        if (!r.ok) { flash(r.message, 'bad'); return; }
        flash(siteName(sid) + ' 안전관리비 계상액을 ' + won(v) + '으로 저장했습니다.');
        closeModal(); await reloadNow();
      } }, '계상액 저장')]);
}
