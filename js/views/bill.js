// 기성·외주·추가공사 탭 중 실행예산 대비표 — 도급 실계약 금액 대비 실제 투입·실행예산·예상 이익 (도급금액·실행예산은 본사·대표만)
//   v4.6: 원도급 기성청구서·세금계산서 초안은 넣지 않는다 (원도급 기성·수금·청구서 제외).
import { S } from '../state.js?v=20261231-1';
import { saveSiteBudgets, saveSiteProgress, insertBudgetItem, deleteBudgetItem } from '../data.js?v=20261231-1';
import { el, col, stat, table, td, dlabel, dshort, today, won, num, fg, unc, moneyInput, flash, openModal, closeModal } from '../util.js?v=20261231-1';
import { isHQ, isExec, execMode, mySites, siteById, siteName } from '../derive.js?v=20261231-1';
import { BUDGET_CATS } from '../config.js?v=20261231-1';
import { siteCost } from '../cost.js?v=20261231-1';
import { render, reloadNow, setTab } from '../shell.js?v=20261231-1';
import { viewBillMgr } from './bill_mgr.js?v=20261231-1';

export function viewBill() {
  const ro = isExec();   // 대표 · 보기 전용 — 공정률·실행예산·단가표 입력을 숨기고 금액만 보여 준다
  // v=20261231-1 — 현장소장 + 대표의 「현장소장」 보기 모드는 시제품과 같은 4개 섹션(기성·외주·추가공사)
  const mgrView = !isHQ() && (!ro || execMode() === 'manager');
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, (isHQ() || ro) ? '등록된 현장이 없습니다. [계약 관리 → 원도급 계약]에서 현장을 먼저 등록해 주세요.' : '권한이 부여된 현장이 없습니다. 본사가 [계약 관리 → 원도급 계약]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.bill.site || !sites.some(s => s.id === S.bill.site)) S.bill.site = sites[0].id;
  const sid = S.bill.site;
  const site = siteById(sid) || {};
  const wrap = col();

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' }, el('h1', { text: mgrView ? '기성·외주·추가공사' : '실행예산 대비표' }),
      el('div', { class: 'sub' }, mgrView
        ? '현장 원가 · 외주 지급 · 추가공사를 한 화면에서 봅니다. 원도급 기성청구는 현장별 계약 조건·대출 관계에 따라 오프라인으로 진행합니다.'
        : '도급금액·실행예산·공정률만 확인하면 집행률과 예상원가가 자동으로 나오고, 이번 달 발주처에 낼 기성청구서·세금계산서 초안이 바로 만들어집니다.')),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'bl-site', onchange: e => { S.bill.site = e.target.value; S.bill.draft = false; S.bill.bud = {}; S.bill.prg = null; S.bill.prev = null; render(); } },
        sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name))))));

  // 현장소장 화면(대표의 「현장소장」 보기 모드 포함) — ① 실행예산 대비표(조회 전용) ② 기성 청구 검토·상신 ③ 외주 계약 현황 ④ 추가공사·설계변경
  if (mgrView) {
    if (site.name) wrap.append(el('div', { class: 'ksub', style: 'margin-top:-8px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name)));
    wrap.append(el('div', { class: 'note ok', id: 'bill-mgr-mode' }, ro
      ? '대표 · 보기 전용 — 현장소장 화면을 그대로 봅니다. 기성 청구 접수·검토 상신·추가공사 등록은 현장소장이 하고, 승인·지급 확정은 본사·대표가 합니다.'
      : '현장소장 화면 — ① 실행예산 대비표(조회 전용 · 편성·수정은 본사) ② 기성 청구 검토·상신 ③ 외주 계약 현황(현황 조회) ④ 추가공사·설계변경 등록. 계약·예산 편성은 본사가 합니다.'));
    for (const sec of viewBillMgr(sid, site)) wrap.append(sec);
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
  const prgInp = el('input', { id: 'prgNum', type: 'number', min: '0', max: '100', step: '0.1', value: String(progress), 'aria-label': '이번 달 누계 공정률', style: 'max-width:120px', disabled: ro || null, oninput: e => { S.bill.prg = e.target.value; } });
  const prevInp = el('input', { id: 'prgPrev', type: 'number', min: '0', max: '100', step: '0.1', value: String(prevP), 'aria-label': '전월 누계 공정률', style: 'max-width:120px', disabled: ro || null, oninput: e => { S.bill.prev = e.target.value; } });
  const prgSave = ro ? el('span', { class: 'ksub' }, '공정률 저장은 본사가 합니다.') : el('button', { type: 'button', class: 'btn pri', id: 'btn-save-progress', onclick: async ev => {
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
    const inp = ro ? won(r.budget) : moneyInput({ value: num(r.budget), 'data-input': 'budget', 'data-cat': r.cat, 'aria-label': r.name + ' 실행예산', style: 'max-width:130px;text-align:right', id: 'bud-' + r.cat, oninput: e => { S.bill.bud[r.cat] = unc(e.target.value); } });
    if (!ro) budInputs[r.cat] = inp;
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
  const budSave = ro ? el('span', { class: 'ksub' }, '실행예산 저장은 본사가 합니다.') : el('button', { type: 'button', class: 'btn pri sm', id: 'btn-save-budget', onclick: async ev => {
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
    el('button', { type: 'button', class: 'btn sm', onclick: () => { S.sheet.bill = 'sub'; render(); } }, ro ? '외주 도급 내역' : '외주 도급 · 지급 처리'),
    el('button', { type: 'button', class: 'btn sm', onclick: () => { S.sheet.bill = 'cost'; render(); } }, ro ? '현장 원가 상세' : '현장 원가 상세 · 추가공사'),
    el('span', { class: 'ksub' }, '하위 시트로 이동합니다. 원도급 기성·수금·청구서는 다루지 않습니다.')));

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
      td(ro ? '' : el('button', { type: 'button', class: 'btn sm bad', onclick: async ev => { ev.target.disabled = true; const r = await deleteBudgetItem(b); if (!r.ok) flash(r.message, 'bad'); await reloadNow(); } }, '삭제')))), null, [3]) : el('div', { class: 'empty' }, '등록된 단가표 품목이 없습니다.'),
    ro ? el('div', { class: 'ksub', style: 'margin-top:8px' }, '실행예산 단가표 등록·삭제는 본사가 합니다.')
      : el('div', { class: 'row', style: 'margin-top:8px' }, el('label', { class: 'f' }, '품목', itName), el('label', { class: 'f' }, '규격', itSpec), el('label', { class: 'f' }, '단위', itUnit), el('label', { class: 'f' }, '단가 (원)', itPrice), addItem)));

  return wrap;
}
