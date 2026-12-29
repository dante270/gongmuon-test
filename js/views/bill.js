// 기성 탭 (v2.1) — 실행예산 대비표 + 이번 달 기성청구서·세금계산서 초안 (도급금액·실행예산은 본사·대표만)
import { S } from '../state.js';
import { saveSiteBudgets, saveSiteProgress, insertBudgetItem, deleteBudgetItem } from '../data.js';
import { el, col, stat, table, td, dlabel, dshort, today, won, num, fg, unc, moneyInput, flash, openModal, closeModal } from '../util.js';
import { isHQ, mySites, siteById, siteName } from '../derive.js';
import { BUDGET_CATS } from '../config.js';
import { siteCost } from '../cost.js';
import { render, reloadNow, setTab } from '../shell.js';

export function viewBill() {
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, '권한이 부여된 현장이 없습니다.');
  if (!S.bill.site || !sites.some(s => s.id === S.bill.site)) S.bill.site = sites[0].id;
  const sid = S.bill.site;
  const site = siteById(sid) || {};
  const wrap = col();

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 300px' }, el('h1', { text: '기성' }),
      el('div', { class: 'sub' }, '도급금액·실행예산·공정률만 확인하면 집행률과 예상원가가 자동으로 나오고, 이번 달 발주처에 낼 기성청구서·세금계산서 초안이 바로 만들어집니다.')),
    el('label', { class: 'f', style: 'flex:0 1 320px' }, '현장',
      el('select', { id: 'bl-site', onchange: e => { S.bill.site = e.target.value; S.bill.draft = false; S.bill.bud = {}; S.bill.prg = null; S.bill.prev = null; render(); } },
        sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name))))));

  if (!isHQ()) {
    wrap.append(el('section', { class: 'card', id: 'bl-hq-only' },
      el('h2', null, '실행예산 · 기성청구는 본사 화면입니다'),
      el('div', { class: 'sub' }, '도급금액·실행예산·기성청구 금액은 본사와 대표(보기 전용)만 볼 수 있습니다. 현장소장은 [일보] 탭에서 출역·사진을 올리고, [서류] 탭에서 출역·노무비·근로계약·사진대지를 확인합니다.')));
    return wrap;
  }

  const contract = Number(site.amount) || 0;
  const c = siteCost(sid, '');
  const actualBy = { labor: c.lab, mat: c.mat, equip: c.eq, exp: c.ex, sub: c.out + c.venLab };
  const budgets = new Map(S.data.budgets.filter(b => b.site_id === sid).map(b => [b.cat, b]));
  const progress = S.bill.prg != null ? Number(S.bill.prg) : (site.progress != null && site.progress !== '' ? Number(site.progress) : 0);
  const prevP = S.bill.prev != null ? Number(S.bill.prev) : (site.prev_progress != null && site.prev_progress !== '' ? Number(site.prev_progress) : 0);
  S.bill.bud = S.bill.bud || {};   // 입력 중 값을 상태에 둔다 (Realtime 새로고침으로 다시 그려도 안 날아가게)
  const pr = progress / 100;
  const rows = BUDGET_CATS.map(([cat, name]) => {
    const budget = S.bill.bud[cat] != null ? Number(S.bill.bud[cat]) : (budgets.has(cat) ? Number(budgets.get(cat).budget) || 0 : 0);
    const act = actualBy[cat] || 0;
    const forecast = pr > 0 ? act / pr : act;
    const diff = forecast - budget;
    return { cat, name, budget, act, forecast, diff, ar: budget > 0 ? act / budget * 100 : 0, dr: budget > 0 ? diff / budget * 100 : 0 };
  });
  const sum = rows.reduce((a, r) => ({ budget: a.budget + r.budget, act: a.act + r.act, forecast: a.forecast + r.forecast }), { budget: 0, act: 0, forecast: 0 });
  sum.diff = sum.forecast - sum.budget; sum.ar = sum.budget ? sum.act / sum.budget * 100 : 0; sum.dr = sum.budget ? sum.diff / sum.budget * 100 : 0;
  const profit = contract - sum.forecast, margin = contract ? profit / contract * 100 : 0;
  const prevAmt = contract * prevP / 100, curRate = progress - prevP, curAmt = contract * curRate / 100, vat = Math.round(curAmt * 0.1), claim = curAmt + vat, cum = contract * progress / 100;

  wrap.append(el('div', { class: 'sitebar' },
    el('span', { class: 'chip or' }, site.name), el('span', { class: 'chip' }, '도급 ' + (contract ? num(Math.round(contract / 1e4)) + '만 원' : '미입력')),
    site.start_date ? el('span', { class: 'chip' }, dshort(site.start_date) + ' ~ ' + dshort(site.end_date)) : null,
    el('span', { class: 'chip' }, '공정률 ' + fg(progress) + '%')));

  wrap.append(el('div', { class: 'stats k4', id: 'fin-kpis' },
    stat('도급금액 (부가세 별도)', won(contract)),
    stat('실행예산', won(sum.budget)),
    stat('집행 누계 (실행예산 대비)', won(sum.act) + ' · ' + fg(sum.ar) + '%'),
    stat('예상 이익', won(profit) + ' · ' + fg(margin) + '%')));

  /* ---------- 이번 달 누계 공정률 ---------- */
  const prgInp = el('input', { id: 'prgNum', type: 'number', min: '0', max: '100', step: '0.1', value: String(progress), 'aria-label': '이번 달 누계 공정률', style: 'max-width:120px', oninput: e => { S.bill.prg = e.target.value; } });
  const prevInp = el('input', { id: 'prgPrev', type: 'number', min: '0', max: '100', step: '0.1', value: String(prevP), 'aria-label': '전월 누계 공정률', style: 'max-width:120px', oninput: e => { S.bill.prev = e.target.value; } });
  const prgSave = el('button', { type: 'button', class: 'btn pri', id: 'btn-save-progress', onclick: async ev => {
    const p = Math.max(0, Math.min(100, Number(prgInp.value) || 0)), pv = Math.max(0, Math.min(100, Number(prevInp.value) || 0));
    if (pv > p) { flash('전월 누계 공정률이 이번 달 누계보다 클 수 없습니다.', 'warn'); return; }
    ev.target.disabled = true;
    const res = await saveSiteProgress(sid, p, pv);
    ev.target.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    S.bill.prg = null; S.bill.prev = null;
    flash('공정률을 저장했습니다 — 이번 달 누계 ' + fg(p) + '% (전월 ' + fg(pv) + '%).');
    await reloadNow();
  } }, '공정률 저장');
  wrap.append(el('section', { class: 'card', id: 'bl-progress' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '이번 달 누계 공정률'), el('span', { class: 'chip or' }, '전월 누계 ' + fg(prevP) + '%')),
    el('div', { class: 'row', style: 'align-items:end;margin-top:6px' },
      el('label', { class: 'f', style: 'flex:0 1 180px' }, '이번 달 누계 (%)', prgInp),
      el('label', { class: 'f', style: 'flex:0 1 180px' }, '전월 누계 (%)', prevInp), prgSave),
    el('div', { class: 'sub', id: 'prg-note', style: 'margin-top:8px' }, '금회 기성률 ' + fg(curRate) + '%p = 이번 달 누계 ' + fg(progress) + '% − 전월 누계 ' + fg(prevP) + '% · 도급금액 × ' + fg(curRate) + '% = ' + won(curAmt))));

  /* ---------- 실행예산 대비표 ---------- */
  const budInputs = {};
  const bRows = rows.map(r => {
    const inp = moneyInput({ value: num(r.budget), 'data-input': 'budget', 'data-cat': r.cat, 'aria-label': r.name + ' 실행예산', style: 'max-width:130px;text-align:right', id: 'bud-' + r.cat, oninput: e => { S.bill.bud[r.cat] = unc(e.target.value); } });
    budInputs[r.cat] = inp;
    const cls = r.diff > 0 ? 'bad' : 'ok';
    const diffTxt = r.diff > 0 ? '▲ +' + won(r.diff) + ' (+' + fg(r.dr) + '%)' : (Math.abs(r.diff) < 1 ? '예산대로' : '▼ ' + won(r.diff) + ' (' + fg(r.dr) + '%)');
    return el('tr', { 'data-cat': r.cat },
      td(el('b', null, r.name)), td(inp, 'n'),
      td(el('div', { class: 'bar' }, el('i', { class: cls, style: 'width:' + Math.min(100, Math.max(0, r.ar)).toFixed(1) + '%' })), 'n'),
      td(won(r.act), 'n'), td(fg(r.ar) + '%', 'n'), td(r.act ? won(r.forecast) : '—', 'n'), td(el('span', { class: 'chip ' + cls }, r.budget ? diffTxt : '예산 미입력'), 'n'));
  });
  bRows.push(el('tr', { style: 'background:var(--tint);font-weight:800' },
    td('합계'), td(won(sum.budget), 'n'), td(fg(sum.ar) + '%', 'n'), td(won(sum.act), 'n'), td('', 'n'), td(won(sum.forecast), 'n'),
    td(el('span', { class: 'chip ' + (sum.diff > 0 ? 'bad' : 'ok') }, sum.diff > 0 ? '▲ +' + won(sum.diff) : '▼ ' + won(sum.diff)), 'n')));
  const budSave = el('button', { type: 'button', class: 'btn pri sm', id: 'btn-save-budget', onclick: async ev => {
    ev.target.disabled = true;
    const payload = BUDGET_CATS.map(([cat, name]) => ({ cat, name, budget: Math.max(0, S.bill.bud[cat] != null ? Number(S.bill.bud[cat]) : unc(budInputs[cat].value)) }));
    const res = await saveSiteBudgets(sid, S.company.id, payload);
    ev.target.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    S.bill.bud = {};
    flash('실행예산을 저장했습니다 — 합계 ' + won(payload.reduce((s, x) => s + x.budget, 0)) + '.');
    await reloadNow();
  } }, '실행예산 저장');
  wrap.append(el('section', { class: 'card', id: 'bl-budget' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '실행예산 대비표'), el('span', { class: 'ksub' }, '집행 = 지금까지 쓴 돈 · 예상 최종 = 집행 누계 ÷ 공정률')),
    el('div', { class: 'scroll', style: 'margin-top:6px' }, el('table', null,
      el('thead', null, el('tr', null, ['구분', '실행예산 (원)', '집행률', '집행 누계', '집행률 %', '예상 최종원가', '예산 대비'].map((h, i) => el('th', { class: i >= 1 ? 'n' : null }, h)))),
      el('tbody', null, bRows))),
    el('div', { class: 'row', style: 'margin-top:10px;align-items:center' }, budSave,
      el('span', { class: 'ksub', style: 'flex:1 1 260px' }, '집행 = 노무비(직영+사무소) · 자재비(영수증 반영 포함) · 장비비 · 경비(현장 경비+안전관리비) · 외주비(확정 기성 + 업체 출역). 부가세 별도.')),
    sum.diff > 0
      ? el('div', { class: 'note bad', id: 'bl-over-note', style: 'margin-top:10px' }, '이 속도면 준공 때 실행예산을 ', el('b', null, won(sum.diff) + '원'), ' 넘습니다 — 단가를 다시 보세요.')
      : el('div', { class: 'note ok', id: 'bl-over-note', style: 'margin-top:10px' }, '예상 최종원가가 실행예산 이내입니다 (' + won(sum.diff) + '원).')));
  wrap.append(el('div', { class: 'row', style: 'gap:8px' },
    el('button', { type: 'button', class: 'btn sm', onclick: () => { S.gongmu.tab = 'out'; setTab('gongmu'); } }, '협력업체(외주) 계약·기성 관리'),
    el('button', { type: 'button', class: 'btn sm', onclick: () => { S.gongmu.tab = 'cost'; setTab('gongmu'); } }, '현장 원가 상세'),
    el('span', { class: 'ksub' }, '하위 화면으로 이동합니다.')));

  /* ---------- 이번 달 기성청구 ---------- */
  const draftBtn = el('button', { type: 'button', class: 'btn pri', id: 'btn-draft', onclick: () => openDraftModal() }, '기성청구서 · 세금계산서 초안 생성');
  wrap.append(el('section', { class: 'card', id: 'bl-claim' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '이번 달 기성청구 (돈 받는 일)'), el('span', { class: 'chip or' }, '금회 기성률 자동 계산')),
    el('div', { class: 'stats', id: 'fin-bill', style: 'margin-top:8px' },
      stat('전회까지 기성금액 (' + fg(prevP) + '%)', won(prevAmt)),
      stat('금회 기성률', fg(curRate) + '%p'),
      stat('금회 기성금액', won(curAmt)),
      stat('이번 달 청구액 (부가세 포함)', won(claim))),
    el('div', { class: 'sub', style: 'margin-top:8px' }, '공급가액 ' + won(curAmt) + ' · 부가세(10%) ' + won(vat) + ' · 청구액 ' + won(claim) + ' · 기성 누계(' + fg(progress) + '%) ' + won(cum)),
    el('div', { class: 'row', style: 'margin-top:12px;align-items:center' }, draftBtn,
      el('span', { class: 'ksub' }, '초안은 대표 확인 후 세금계산서 발행·청구에 쓰세요. 선급금·하자보수보증금 공제는 현장 조건에 따라 추가됩니다.'))));

  /* ---------- 실행예산 단가표 (영수증 단가 초과 경고 기준) ---------- */
  const bItems = S.data.budgetItems.filter(b => b.site_id === sid);
  const itName = el('input', { id: 'bi-name', placeholder: '예: 철근 D13', value: S.bill.item.name || '', oninput: e => { S.bill.item.name = e.target.value; } });
  const itSpec = el('input', { id: 'bi-spec', placeholder: 'SD400', value: S.bill.item.spec || '', oninput: e => { S.bill.item.spec = e.target.value; } });
  const itUnit = el('input', { id: 'bi-unit', placeholder: '톤', value: S.bill.item.unit || '', oninput: e => { S.bill.item.unit = e.target.value; } });
  const itPrice = moneyInput({ id: 'bi-price', placeholder: '920,000', value: S.bill.item.price ? num(S.bill.item.price) : '', oninput: e => { S.bill.item.price = unc(e.target.value); } });
  const addItem = el('button', { type: 'button', class: 'btn dark', id: 'bi-add', onclick: async ev => {
    if (!itName.value.trim()) { flash('품목명을 적어 주세요.', 'warn'); return; }
    ev.target.disabled = true;
    const res = await insertBudgetItem({ company_id: S.company.id, site_id: sid, cat: 'mat', name: itName.value.trim(), spec: itSpec.value.trim() || null, unit: itUnit.value.trim() || null, unit_price: Math.max(0, unc(itPrice.value)) });
    ev.target.disabled = false;
    if (!res.ok) { flash(res.message, 'bad'); return; }
    flash('실행예산 단가표에 넣었습니다 — 영수증 단가가 이보다 비싸면 경고합니다.');
    S.bill.item = {}; await reloadNow();
  } }, '단가표에 추가');
  wrap.append(el('section', { class: 'card', id: 'bl-items' },
    el('h2', null, '실행예산 단가표 (' + bItems.length + '품목)'),
    el('div', { class: 'sub' }, '영수증·거래명세서 품목의 단가를 이 표와 대조해 실행예산 단가 초과를 경고합니다 (영수증 탭).'),
    bItems.length ? table(['품목', '규격', '단위', '실행예산 단가 (원)', ''], bItems.map(b => el('tr', null, td(b.name), td(b.spec || '—'), td(b.unit || '—'), td(num(b.unit_price), 'n'),
      td(el('button', { type: 'button', class: 'btn sm bad', onclick: async ev => { ev.target.disabled = true; const r = await deleteBudgetItem(b); if (!r.ok) flash(r.message, 'bad'); await reloadNow(); } }, '삭제')))), null, [3]) : el('div', { class: 'empty' }, '등록된 단가표 품목이 없습니다.'),
    el('div', { class: 'row', style: 'margin-top:8px' }, el('label', { class: 'f' }, '품목', itName), el('label', { class: 'f' }, '규격', itSpec), el('label', { class: 'f' }, '단위', itUnit), el('label', { class: 'f' }, '단가 (원)', itPrice), addItem)));

  function openDraftModal() {
    const todayS = today();
    const d = dlabel(todayS);
    const billDoc = el('div', { class: 'doc', id: 'doc-bill' },
      el('h3', null, '기 성 청 구 서'), el('div', { class: 'dsub' }, '작성일 ' + todayS + ' · 초안'),
      el('table', null, el('tr', null, el('th', null, '공사명'), el('td', null, site.name), el('th', null, '발주처'), el('td', null, site.owner || '—')),
        el('tr', null, el('th', null, '수급인'), el('td', null, S.company.name), el('th', null, '계약금액'), el('td', { class: 'n' }, won(contract)))),
      el('table', { style: 'margin-top:8px' }, el('thead', null, el('tr', null, el('th', null, '구분'), el('th', { class: 'n' }, '금액 (원)'))),
        el('tbody', null,
          el('tr', null, el('td', null, '도급금액'), el('td', { class: 'n' }, won(contract))),
          el('tr', null, el('td', null, '전회까지 기성금액 (' + fg(prevP) + '%)'), el('td', { class: 'n' }, won(prevAmt))),
          el('tr', null, el('td', null, '이번 기성률 (' + fg(curRate) + '%)'), el('td', { class: 'n' }, fg(curRate) + '%')),
          el('tr', null, el('td', null, '이번 기성금액'), el('td', { class: 'n' }, won(curAmt))),
          el('tr', null, el('td', null, '부가가치세 (10%)'), el('td', { class: 'n' }, won(vat))),
          el('tr', { style: 'font-weight:800' }, el('td', null, '이번 달 청구액'), el('td', { class: 'n' }, won(claim))),
          el('tr', null, el('td', null, '기성 누계 (' + fg(progress) + '%)'), el('td', { class: 'n' }, won(cum))))),
      el('p', null, '위 금액을 기성금으로 청구합니다. ' + todayS + ' · 청구인 ' + S.company.name + ' (인)'));
    const taxDoc = el('div', { class: 'doc', id: 'doc-tax' },
      el('h3', null, '세금계산서 발행 내역'), el('div', { class: 'dsub' }, '작성일자 ' + todayS + ' · 초안'),
      el('table', null, el('tr', null, el('th', null, '공급자'), el('td', null, S.company.name), el('th', null, '공급받는자'), el('td', null, site.owner || '—')),
        el('tr', null, el('th', null, '품목'), el('td', { colspan: '3' }, '공사 기성금 (' + todayS.slice(0, 4) + '년 ' + Number(todayS.slice(5, 7)) + '월분)')),
        el('tr', null, el('th', null, '공급가액'), el('td', { class: 'n' }, won(curAmt)), el('th', null, '세액'), el('td', { class: 'n' }, won(vat))),
        el('tr', { style: 'font-weight:800' }, el('th', null, '합계금액'), el('td', { class: 'n', colspan: '3' }, won(claim))),
        el('tr', null, el('th', null, '비고'), el('td', { colspan: '3' }, '기성청구서 초안 · 공정률 ' + fg(progress) + '%'))),
      el('p', null, '초안입니다 — 대표 확인 후 세금계산서 발행과 청구를 진행하세요.'));
    openModal('기성청구서 · 세금계산서 초안', el('div', { class: 'col', style: 'gap:12px' }, billDoc, taxDoc),
      [el('button', { type: 'button', class: 'btn pri', id: 'btn-print-draft', onclick: () => window.print() }, '인쇄 / PDF 미리보기'),
       el('span', { class: 'ksub', style: 'align-self:center' }, d + ' 기준 · 브라우저 인쇄 화면으로 A4 출력 미리보기가 열립니다')]);
  }

  return wrap;
}
