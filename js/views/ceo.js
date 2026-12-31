// 대표 '경영 현황' — 시제품(app.html v4.18) viewExecHome 구조 그대로 이식 (v=20261231-4)
//   · 상단 짙은 남색 요약 배너 없음 → 제목·설명 아래 바로 KPI 5칸(원 단위 전체 숫자)
//   · '1 전 현장 요약' 2열 카드형(공기 경과 / 공정률 막대) · 미지급금 처리 현황 · 최종 승인 필요 · 예산 초과 경보
import { S } from '../state.js?v=20261231-7';
import { el, dlabel, dshort, num, today, col, vatOf } from '../util.js?v=20261231-7';
import { allSites, siteById, siteName, sitePeriod, siteKind, siteDone, siteDoneDate, safetyManaged } from '../derive.js?v=20261231-7';
import { siteCost } from '../cost.js?v=20261231-7';
import { liveContracts } from './subcon.js?v=20261231-7';
import { render } from '../shell.js?v=20261231-7';
import { secHead, jumpChips, periodBadge, periodBar } from './exec_common.js?v=20261231-7';

const N = v => Number(v) || 0;
const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);

/* 시제품 budgetCalc — 현장 원가(실제 투입) · 실행예산 · 예상 최종원가 · 예상 이익 (공급가 기준) */
export function budgetCalc(sid, ov) {
  const s = siteById(sid) || {};
  const c = siteCost(sid, '');
  const actualBy = { labor: c.lab, mat: c.mat, equip: c.eq, exp: c.ex, sub: c.out + c.venLab };
  const bm = new Map(S.data.budgets.filter(b => b.site_id === sid).map(b => [b.cat, b]));
  const pr = ((ov && ov.progress != null) ? Number(ov.progress) : (+s.progress || 0)) / 100;
  const defs = [['labor', '노무비'], ['mat', '자재비'], ['equip', '장비비'], ['exp', '경비'], ['sub', '외주비']];
  const rows = defs.map(([k, name]) => {
    const budget = bm.has(k) ? Number(bm.get(k).budget) || 0 : 0;
    const act = actualBy[k] || 0;
    const forecast = pr > 0 ? act / pr : act;
    const diff = forecast - budget;
    return { k, name, budget, act, forecast, diff, add: 0, ar: budget ? act / budget * 100 : 0, dr: budget ? diff / budget * 100 : 0 };
  });
  const sum = rows.reduce((a, r) => ({ budget: a.budget + r.budget, act: a.act + r.act, forecast: a.forecast + r.forecast, diff: a.diff + r.diff }), { budget: 0, act: 0, forecast: 0, diff: 0 });
  sum.ar = sum.budget ? sum.act / sum.budget * 100 : 0; sum.dr = sum.budget ? sum.diff / sum.budget * 100 : 0;
  const contract = N(s.amount), profit = contract - sum.forecast, margin = contract ? profit / contract * 100 : 0;
  const prevP = ((ov && ov.prevProgress != null) ? Number(ov.prevProgress) : N(s.prev_progress)) / 100, curRate = pr - prevP, curAmt = contract * curRate, vat = Math.floor(curAmt * 0.1), claim = curAmt + vat, cum = contract * pr;
  let vatSum = 0; rows.forEach(r => { if (r.k !== 'labor') vatSum += vatOf(r.act); });
  return { rows, sum, contract, profit, margin, prevAmt: contract * prevP, curRate, curAmt, vat, claim, cum, pr, vat3sum: { supply: sum.act, vat: vatSum, total: sum.act + vatSum } };
}

function execSummary() {
  const sites = allSites();
  const contracts = liveContracts();
  const t = { contract: 0, budget: 0, act: 0, forecast: 0, profit: 0, subAmt: 0, subPaid: 0, subUnpaid: 0, overSites: 0, unpaidCount: 0, paidDoneCount: 0 };
  const rows = sites.map(s => {
    const f = budgetCalc(s.id);
    const cs = contracts.filter(c => c.k.site_id === s.id);
    const subAmt = cs.reduce((a, c) => a + c.amt, 0), subConf = cs.reduce((a, c) => a + c.conf, 0), subPaid = cs.reduce((a, c) => a + c.paid, 0);
    const unpaidList = cs.filter(c => c.unpaid > 0), paidList = cs.filter(c => c.unpaid <= 0 && c.conf > 0);
    const unpaid = Math.max(0, subConf - subPaid), bal = Math.max(0, subAmt - subPaid);
    const overs = f.rows.filter(r => r.diff > 0);
    const r = { id: s.id, s, f, subAmt, subConf, subPaid, unpaid, bal, overs, unpaidList, paidList };
    t.contract += f.contract; t.budget += f.sum.budget; t.act += f.sum.act; t.forecast += f.sum.forecast; t.profit += f.profit;
    t.subAmt += subAmt; t.subPaid += subPaid; t.subUnpaid += unpaid; if (overs.length) t.overSites++;
    t.unpaidCount += unpaidList.length; t.paidDoneCount += paidList.length;
    return r;
  });
  t.margin = t.contract ? t.profit / t.contract * 100 : 0;
  t.ar = t.budget ? t.act / t.budget * 100 : 0;
  t.subBal = Math.max(0, t.subAmt - t.subPaid);
  return { rows, t, contracts };
}

/* 최종 승인 대기 — 외주 기성 '상신' 청구 (시제품 finalApprovals) */
export function finalApprovals() {
  const out = [];
  for (const c of liveContracts()) for (const x of c.claims) if (x.status === '상신') out.push({ c, x, site: c.k.site_id, date: x.reviewed_on || x.claimed_on || '' });
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

const statCard = (label, valueNum, sub, cls, btn) => el('div', { class: 'stat' + (cls || '') },
  el('span', null, label), el('b', null, num(valueNum), el('small', null, '원')), el('em', null, sub), btn || null);

export function viewCeo() {
  const ex = execSummary(), t = ex.t, fa = finalApprovals();
  const head = el('div', null,
    el('h1', null, '경영 현황'),
    el('div', { class: 'sub' }, '전 현장 ', el('b', null, '도급 대비 원가 · 예상 이익 · 외주 잔액 · 미지급금'), '과 ', el('b', null, '최종 승인이 필요한 건'), '만 모았습니다. 실무 입력은 본사·현장소장 모드에서 합니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, dlabel(today()) + ' 기준 · 현장 ' + ex.rows.length + '개'));

  const stats = el('div', { class: 'stats', id: 'exec-kpis' },
    statCard('총 도급금액', t.contract, '현장 ' + ex.rows.length + '개'),
    statCard('집행 누계 (현장 원가)', t.act, '실행예산 대비 ' + f1(t.ar) + '%'),
    statCard('예상 이익', t.profit, '이익률 ' + f1(t.margin) + '% · 예상 원가 ' + num(t.forecast), t.profit < 0 ? ' hi' : ''),
    statCard('외주 잔액', t.subBal, '계약금액 − 기지급액'),
    statCard('미지급금', t.subUnpaid, '외주 기성 확정 − 기지급액 · 미지급 ' + t.unpaidCount + '개 업체', t.subUnpaid > 0 ? ' hi' : '',
      el('button', { type: 'button', class: 'btn sm statbtn', id: 'btn-exec-unpaid', onclick: () => { const x = document.getElementById('sec-exec-unpaid'); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, '미지급 내역 보기 ↓')));

  const chips = jumpChips([['sec-exec-sum', '전 현장 요약', 1], ['sec-exec-unpaid', '미지급금 처리 현황', 2], ['sec-exec-approve', '최종 승인 필요', 3], ['sec-exec-alert', '예산 초과 경보', 4]]);

  const cards = ex.rows.length ? ex.rows.map(r => {
    const s = r.s, f = r.f, pp = sitePeriod(s), prog = Number(s.progress) || 0;
    return el('div', { class: 'execcard' + (r.overs.length ? ' over' : ''), 'data-exec-site': r.id },
      el('div', { class: 'ec-top' }, el('b', null, s.name), r.overs.length ? el('span', { class: 'chip bad' }, '예산 초과 경보') : el('span', { class: 'chip ok' }, '예산 이내')),
      el('div', { class: 'ec-dates' },
        el('span', { class: 'ec-date' }, el('span', null, '착공'), el('b', null, s.start_date || '미입력')),
        el('span', { class: 'ec-date' }, el('span', null, pp.done ? '준공완료' : '준공'), el('b', null, pp.done && pp.doneDate ? pp.doneDate : (s.end_date || '미입력'))),
        periodBadge(pp), (pp.has || pp.done) ? el('span', { class: 'elapb' }, pp.elapTxt) : null),
      periodBar(pp, prog),
      el('div', { class: 'ec-nums' },
        el('div', null, el('span', null, '도급금액'), el('b', null, num(f.contract))),
        el('div', null, el('span', null, '집행 누계 (' + f1(f.sum.ar) + '%)'), el('b', null, num(f.sum.act))),
        el('div', null, el('span', null, '예상 이익 (이익률 ' + f1(f.margin) + '%)'), el('b', { class: f.profit < 0 ? 'bad' : null }, num(f.profit))),
        el('div', null, el('span', null, '예상 최종원가'), el('b', null, num(f.sum.forecast))),
        el('div', null, el('span', null, '외주 잔액'), el('b', null, num(r.bal))),
        el('div', null, el('span', null, '미지급금'), el('b', { class: r.unpaid > 0 ? 'bad' : null }, num(r.unpaid)),
          r.unpaid > 0
            ? el('button', { type: 'button', class: 'lnkbtn', onclick: () => { const x = document.getElementById('exec-unpaid-' + r.id); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, '미지급 ' + r.unpaidList.length + '건 내역 보기 ↓')
            : el('span', { class: 'ksub' }, r.subConf > 0 ? '지급 완료' : '외주 기성 없음'))),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn sm', id: 'btn-exec-site-' + r.id, onclick: () => { S.money = S.money || { site: '' }; S.money.site = r.id; S.tab = 'money'; render(); try { window.scrollTo(0, 0); } catch (e) { /* */ } } }, '원가·기성 자세히 보기'),
        r.overs.length ? el('span', { class: 'ksub' }, r.overs.map(o => o.name + ' +' + num(o.diff)).join(' · ')) : null));
  }) : [el('div', { class: 'empty' }, '등록된 현장이 없습니다.')];

  const sumSec = el('section', { class: 'card', id: 'sec-exec-sum' },
    secHead(1, '전 현장 요약', '도급 대비 원가 · 예상 이익 · 외주 잔액 · 미지급금', el('span', { class: 'ksub' }, '현장을 누르면 원가·기성 탭으로')),
    el('div', { class: 'execgrid' }, ...cards));

  const unpaidBlocks = ex.rows.filter(r => r.unpaidList.length || r.paidList.length).map(r => {
    const rowsU = r.unpaidList.map(c => el('div', { class: 'unpaid-row', 'data-unpaid-row': c.id },
      el('div', { class: 'ur-l' }, el('b', null, c.v.name), el('span', { class: 'ksub' }, (c.k.trade || '') + ' · 기성 확정 ' + num(c.conf) + '원 · 기지급 ' + num(c.paid) + '원')),
      el('div', { class: 'ur-m' }, el('b', { class: 'bad' }, num(c.unpaid) + '원'), el('span', { class: 'chip warn' }, '본사 송금 대기')),
      el('button', { type: 'button', class: 'btn sm', onclick: () => { S.money = S.money || { site: '' }; S.money.site = r.id; S.tab = 'money'; render(); try { window.scrollTo(0, 0); } catch (e) { /* */ } } }, '원가·기성 탭에서 보기 →')));
    const rowsD = r.paidList.map(c => {
      const lp = c.pays[c.pays.length - 1];
      return el('div', { class: 'unpaid-row done', 'data-unpaid-done': c.id },
        el('div', { class: 'ur-l' }, el('b', null, c.v.name), el('span', { class: 'ksub' }, (c.k.trade || '') + ' · 기성 확정 ' + num(c.conf) + '원 · 기지급 ' + num(c.paid) + '원' + (lp ? ' · 최근 지급 ' + dshort(lp.paid_on) : ''))),
        el('div', { class: 'ur-m' }, el('span', { class: 'chip ok' }, '지급 완료')));
    });
    return el('div', { class: 'unpaid-site', id: 'exec-unpaid-' + r.id },
      el('div', { class: 'us-top' }, el('b', null, r.s.name),
        r.unpaid > 0 ? el('span', { class: 'chip warn' }, '미지급 ' + num(r.unpaid) + '원 · ' + r.unpaidList.length + '개 업체') : el('span', { class: 'chip ok' }, '미지급 없음'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => { S.money = S.money || { site: '' }; S.money.site = r.id; S.tab = 'money'; render(); try { window.scrollTo(0, 0); } catch (e) { /* */ } } }, r.s.name.replace(' (예시)', '') + ' 원가·기성 →')),
      ...(rowsU.length ? rowsU : [el('div', { class: 'ksub', style: 'margin-top:4px' }, '이 현장에 본사 송금을 기다리는 미지급금이 없습니다.')]), ...rowsD);
  });
  const unpaidSec = el('section', { class: 'card', id: 'sec-exec-unpaid' },
    secHead(2, '미지급금 처리 현황', '외주 기성 확정 − 기지급액 · 본사 기성 탭 [지급 처리]가 반영되면 「지급 완료」로 자동 이동합니다',
      el('span', { class: 'chip ' + (t.subUnpaid > 0 ? 'warn' : 'ok'), id: 'exec-unpaid-chip' }, t.subUnpaid > 0 ? '미지급 ' + num(t.subUnpaid) + '원 · ' + t.unpaidCount + '개 업체' : '미지급 없음')),
    ...(unpaidBlocks.length ? unpaidBlocks : [el('div', { class: 'note ok' }, '미지급금이 없습니다 — 모든 외주 기성 확정액이 지급 완료됐습니다.')]));

  const approveHTML = fa.length ? fa.map(it => el('section', { class: 'pend', 'data-final-claim': it.c.id + '-' + it.x.no },
    el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, '외주 기성 ' + it.x.no + '회차 · ' + it.c.v.name), el('span', { class: 'chip warn' }, '② 현장 검토 완료 · 본사 상신'),
      el('span', { class: 'ksub' }, siteName(it.site) + ' · ' + it.c.k.trade + ' · ' + dlabel(it.x.reviewed_on || it.x.claimed_on || ''))),
    el('div', { class: 'pend-nums' }, el('span', null, '업체 청구 ', el('b', null, num(it.x.req_amount), '원')), el('span', null, '소장 검토 ', el('b', null, num(it.x.review_amount != null ? it.x.review_amount : it.x.req_amount), '원')),
      el('span', null, '계약금액 ', el('b', null, num(it.c.amt), '원')), el('span', null, '미지급 ', el('b', null, num(it.c.unpaid), '원'))),
    it.x.review_memo ? el('div', { class: 'ksub' }, '검토 메모: ' + it.x.review_memo) : null,
    el('div', { class: 'ksub' }, '대표 · 보기 전용 — 승인·반려는 본사 [기성·외주·추가공사 > 외주 · 도급 · 지급]에서 합니다.'))) : el('div', { class: 'empty' }, '최종 승인을 기다리는 건이 없습니다 — 외주 기성 상신이 올라오면 여기에 카드로 쌓입니다.');
  const approveSec = el('div', null,
    el('div', { class: 'secheadbar', id: 'sec-exec-approve' },
      secHead(3, '최종 승인이 필요한 건 ' + fa.length + '건', '외주 기성 지급 승인 최종 결재만 표시합니다',
        el('span', { class: 'chip ' + (fa.length ? 'warn' : 'ok') }, fa.length ? '결재 대기 ' + fa.length + '건' : '대기 없음'))),
    el('div', { class: 'pendlist', id: 'fin-approvals', style: 'margin-top:10px' }, approveHTML));

  const overRows = [];
  for (const r of ex.rows) for (const o of r.overs) overRows.push(el('div', { class: 'brow' },
    el('div', { class: 'brow-l' }, el('b', null, r.s.name.replace(' (예시)', '') + ' · ' + o.name), el('span', null, '실행예산 ' + num(o.budget))),
    el('div', { class: 'brow-m' }, el('div', { class: 'bar' }, el('i', { class: 'bad', style: 'width:' + Math.min(100, o.ar).toFixed(1) + '%' })),
      el('div', { class: 'brow-meta' }, '집행 ', el('b', null, num(o.act)), ' · ' + f1(o.ar) + '%  |  예상 최종 ', el('b', null, num(o.forecast)))),
    el('div', { class: 'brow-r' }, el('span', { class: 'chip bad' }, '▲ +' + num(o.diff) + ' (+' + f1(o.dr) + '%)'))));
  const alertSec = el('section', { class: 'card', id: 'sec-exec-alert' },
    secHead(4, '예산 초과 경보', '이 속도면 준공 때 실행예산을 넘는 항목 — 실행예산 편성·수정으로 바로 조정',
      el('span', { class: 'chip ' + (overRows.length ? 'bad' : 'ok') }, overRows.length ? '초과 경보 ' + t.overSites + '개 현장' : '경보 없음')),
    ...(overRows.length ? overRows : [el('div', { class: 'note ok' }, '모든 현장의 예상 최종원가가 실행예산 이내입니다.')]));

  return col(head, stats, chips, sumSec, unpaidSec, approveSec, alertSec);
}
