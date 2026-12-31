// 대표 '원가·기성' — 시제품(app.html v4.18) viewExecBill 구조 그대로 이식 (v=20261231-2)
//   현장바(현장 선택 칩 · 관급/민간 · 착공~준공 · D-day · 공기 경과 · 도급액) + KPI 4칸 + ① 실행예산 대비표 ② 외주·도급·지급 ③ 추가공사·설계변경
//   대표는 보기 전용 — 편성·수정·지급 버튼은 표시하지 않는다(조회 전용 칩).
import { S } from '../state.js?v=20261231-2';
import { el, col, dlabel, dshort, num, today, vatOf, fg } from '../util.js?v=20261231-2';
import { allSites, siteById, siteName, isExec } from '../derive.js?v=20261231-2';
import { extraOf, live } from '../cost.js?v=20261231-2';
import { liveContracts } from './subcon.js?v=20261231-2';
import { render } from '../shell.js?v=20261231-2';
import { secHead, jumpChips, siteBarHTML } from './exec_common.js?v=20261231-2';
import { budgetCalc } from './ceo.js?v=20261231-2';

const N = v => Number(v) || 0;
const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);
const vat3 = s => { const v = N(s); return { supply: v, vat: vatOf(v), total: v + vatOf(v) }; };

function finKpisHTML(f) {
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

function vatRuleHTML(f) {
  const v = f.vat3sum || { supply: f.sum.act, vat: 0, total: f.sum.act };
  const row = (a, b, c, d2) => el('div', { class: 'vr-row' }, el('span', null, a), el('span', { class: 'vr-num' }, b), el('span', { class: 'vr-num' }, c), el('span', { class: 'vr-num' }, d2));
  return el('div', { class: 'vatrule', id: 'vat-rule' },
    row('금액 표시 기준 (3열)', '공급가액', '부가세 (10%)', '합계 (VAT 포함)'),
    row('과세 항목 — 자재·장비·외주·경비', '금액 그대로', '공급가 × 10% (원 미만 절사)', '공급가 + 부가세'),
    row('비과세 — 노무비 · 직영 일당', '금액 그대로', '0원', '금액 그대로'),
    el('div', { class: 'vat3box', id: 'vat3-sum' },
      el('div', null, el('span', null, '집행 누계 공급가액'), el('b', null, num(v.supply) + '원')),
      el('div', null, el('span', null, '부가세 (과세분 10%·절사)'), el('b', null, num(v.vat) + '원')),
      el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, num(v.total) + '원'))),
    el('div', { class: 'ksub' }, '실행예산 대비표의 실행예산·집행·예상 최종원가는 모두 ', el('b', null, '공급가액 기준'), '이며, 부가세 = Math.floor(공급가 × 10%) · 합계 = 공급가 + 부가세로 표시합니다. 직영 일당·노무비는 부가세 비과세(0원)입니다.'));
}

function finRowsHTML(f) {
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
  rows.push(vatRuleHTML(f));
  return rows;
}

function stageChip(st) {
  if (st === '확정') return el('span', { class: 'chip ok' }, '③ 승인 · 지급 확정');
  if (st === '반려') return el('span', { class: 'chip bad' }, '반려');
  if (st === '상신') return el('span', { class: 'chip warn' }, '② 현장 검토 완료 · 본사 상신');
  return el('span', { class: 'chip or' }, '① 협력업체 청구 접수');
}

function subkFlowHTML(cs) {
  const open = [];
  for (const c of cs) for (const x of c.claims) if (x.status === '청구' || x.status === '상신') open.push({ c, x });
  open.sort((a, b) => (String(a.x.claimed_on || '') < String(b.x.claimed_on || '') ? 1 : -1));
  const cards = open.length ? open.map(({ c, x }) => {
    const rev = x.review_amount != null && x.review_amount !== '' ? N(x.review_amount) : null;
    const thisAmt = x.status === '확정' ? N(x.conf_amount) : (rev != null ? rev : N(x.req_amount));
    return el('section', { class: 'pend', style: 'margin-top:8px', 'data-claim': c.id + '-' + x.no },
      el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, x.no + '회차 · ' + c.v.name), stageChip(x.status),
        el('span', { class: 'ksub' }, dlabel(x.claimed_on || '') + (x.reviewed_on ? ' · 검토 ' + dlabel(x.reviewed_on) : '')),
        el('span', { class: 'ksub', style: 'margin-left:auto' }, (c.k.trade || ''))),
      el('div', { class: 'pend-nums' }, el('span', null, '계약금액 ', el('b', null, num(c.amt) + '원')), el('span', null, '기지급 ', el('b', null, num(c.paid) + '원')),
        el('span', null, '업체 청구 ', el('b', null, num(x.req_amount) + '원')), el('span', null, '이번 반영 ', el('b', null, num(thisAmt) + '원')),
        el('span', null, '반영 후 잔액 ', el('b', { class: c.amt - c.paid - thisAmt < 0 ? 'bad' : null }, num(c.amt - c.paid - thisAmt) + '원'))),
      (x.review_memo || x.review_name) ? el('div', { class: 'ksub' }, '검토 메모: ' + (x.review_memo || '') + (x.review_name ? ' · ' + x.review_name : '')) : null,
      el('div', { class: 'ksub' }, '대표 · 보기 전용 — 승인·반려·지급 처리는 본사 [기성·외주·추가공사]에서 합니다.'));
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

function subkTableHTML(cs) {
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
      el('td', { class: 'wrap' }, chip, c.unpaid > 0 ? el('br') : null, c.unpaid > 0 ? el('span', { class: 'chip warn' }, '미지급 · 본사 송금 대기') : null));
  });
  const vAmt = vat3(tot.amt), vConf = vat3(tot.conf), vBal = vat3(Math.max(0, tot.amt - tot.paid));
  const box = (id, label, v) => el('div', { class: 'vat3box', id, style: 'margin-top:8px' },
    el('div', null, el('span', null, label + ' — 공급가액'), el('b', null, num(v.supply) + '원')),
    el('div', null, el('span', null, '부가세 (10% · 원미만 절사)'), el('b', null, num(v.vat) + '원')),
    el('div', null, el('span', null, '합계 (VAT 포함)'), el('b', null, num(v.total) + '원')));
  return [
    el('div', { class: 'scroll' }, el('table', { class: 'tbl', id: 'subk-table' },
      el('thead', null, el('tr', null, ['업체 · 공종', '계약 공급가액', '부가세 (10%)', '계약 합계 (VAT 포함)', '기성 확정', '기지급액', '미지급금', '잔액', '상태'].map((h, i) => el('th', { class: i >= 1 && i <= 7 ? 'n' : null }, h)))),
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

function chgSection(sid) {
  const list = extraOf(sid).slice().sort((a, b) => (String(a.created_at || '') < String(b.created_at || '') ? 1 : -1));
  const head = secHead(3, '추가공사 · 설계변경', '발주처 지시·현장여건 상이로 늘어난 공사는 근거(사유·금액)를 남겨야 정산에서 인정받습니다', el('span', { class: 'chip' }, '조회 전용'));
  if (!list.length) return el('section', { class: 'card', id: 'sec-chg' }, head, el('div', { class: 'empty' }, '등록된 추가공사·설계변경이 없습니다.'));
  const rows = list.map(c => el('div', { class: 'pend', style: 'margin-top:8px' },
    el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, c.title || '추가공사'),
      c.status === '합의' ? el('span', { class: 'chip ok' }, '합의') : el('span', { class: 'chip warn' }, c.status || '협의중'),
      c.reason ? el('span', { class: 'chip or' }, c.reason) : null,
      el('span', { class: 'ksub', style: 'margin-left:auto' }, dlabel(String(c.created_at || '').slice(0, 10)) + (c.by_name ? ' · ' + c.by_name : ''))),
    el('div', { class: 'pend-nums' }, el('span', null, '예상 ', el('b', null, num(c.est_amt) + '원')), el('span', null, '합의 ', el('b', null, num(c.agreed_amt) + '원'))),
    el('div', { class: 'row', style: 'gap:6px;margin-top:6px' },
      c.photo_path ? el('span', { class: 'chip ok' }, '현장 사진 ✓') : el('span', { class: 'chip' }, '사진 없음'), ' ',
      c.drawing_path ? el('span', { class: 'chip ok' }, '도면·지시서 ✓') : el('span', { class: 'chip' }, '도면 없음')),
    c.memo ? el('div', { class: 'ksub' }, c.memo) : null));
  return el('section', { class: 'card', id: 'sec-chg' }, head, ...rows);
}

export function viewMoney() {
  const sites = allSites();
  if (!sites.length) return el('div', { class: 'card empty' }, '등록된 현장이 없습니다. [계약 편성 → 현장 · 원도급 등록]에서 현장을 먼저 등록해 주세요.');
  S.money = S.money || { site: '' };
  if (!S.money.site || !sites.some(s => s.id === S.money.site)) S.money.site = sites[0].id;
  const sid = S.money.site, site = siteById(sid) || {}, f = budgetCalc(sid);
  const cs = liveContracts().filter(c => c.k.site_id === sid);

  const head = el('div', null,
    el('h1', null, '원가·기성'),
    el('div', { class: 'sub' }, '현장별 ', el('b', null, '실행예산 대비 원가'), '와 ', el('b', null, '외주 도급계약·기성·지급'), ', 추가공사·설계변경을 봅니다. 원도급 기성청구는 현장별 계약 조건·대출 관계에 따라 오프라인으로 진행합니다. 실행예산은 표 오른쪽 ', el('b', null, '[실행예산 편성·수정]'), '에서 바로 고칩니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || ''), ' · 대표'));

  const bar = siteBarHTML(sites, sid, id => { S.money.site = id; render(); });
  const chips = jumpChips([['sec-budget', '실행예산 대비표', 1], ['sec-subk', '외주 · 도급 · 지급', 2], ['sec-chg', '추가공사 · 설계변경', 3]]);
  const stats = el('div', { class: 'stats k4', id: 'fin-kpis' }, finKpisHTML(f));

  const note = ['금회 기성률 ', el('b', null, f1(f.curRate * 100) + '%p'), ' = 이번 달 누계 ' + N(site.progress) + '% − 전월 누계 ' + N(site.prev_progress) + '% · 도급금액 × ' + f1(f.curRate * 100) + '% = ', el('b', null, num(f.curAmt) + '원')];
  const budget = el('section', { class: 'card', id: 'sec-budget' },
    secHead(1, '실행예산 대비표 (현장 원가)', '집행 = 지금까지 쓴 돈 · 예상 최종 = 집행 누계 ÷ 공정률', el('span', { class: 'chip' }, '조회 전용')),
    el('div', { class: 'prgbox' },
      el('div', { class: 'sectionhead' }, el('h3', { class: 'prgttl' }, '이번 달 누계 공정률'), el('span', { class: 'chip or' }, '전월 누계 ' + N(site.prev_progress) + '%')),
      el('div', { class: 'prg-static' }, el('b', null, N(site.progress) + '%'), el('span', { class: 'sub', id: 'prg-note' }, note))),
    el('div', { id: 'fin-rows', style: 'margin-top:6px' }, finRowsHTML(f)));

  const subk = el('section', { class: 'card', id: 'sec-subk' },
    secHead(2, '외주(협력업체) 도급계약 · 기성 · 지급', '① 협력업체 청구 접수(현장소장·본사) → ② 현장소장 검토·본사 상신 → ③ 본사·대표 승인(지급 확정)', el('span', { class: 'chip' }, '현황 조회')),
    el('div', { class: 'mlbl', style: 'margin:2px 0 2px' }, '진행 중인 기성 청구 (3단계)'), ...subkFlowHTML(cs),
    el('div', { class: 'mlbl', style: 'margin:14px 0 4px' }, '협력업체별 계약·기성·지급 현황'), ...subkTableHTML(cs));

  return col(head, bar, chips, stats, budget, subk, chgSection(sid));
}
