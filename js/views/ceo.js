// 대표 '경영 현황' — 회사 전체 · 보기 전용 (exec 역할, 또는 본사 미리보기)
// v4.6 1차 이식: 핵심 기준을 「실제 계약 금액(최초 + 변경) vs 실제 투입 금액(노무·자재·장비·외주·현장경비) → 잔액 · 예상 손익 · 미지급금」으로 모은다.
//   원도급 기성·수금·청구서, 건축주 정산·반환금은 넣지 않는다.
import { S } from '../state.js?v=20261230-8';
import { el, col, table, td, today, dlabel, dshort, dayDiff, mfull, prevMonth, nextMonth, monthEnd, pad, fg, num, won } from '../util.js?v=20261230-8';
import { allSites, planPct, latestProg, elapsedPct, siteCardData, siteWho, siteWhoPh, man, monthVal, forecastM, logBySiteDate, logTotals, sitePeriod, siteDone, siteDoneDate, siteKind, safetyManaged } from '../derive.js?v=20261230-8';
import { costIn, monthCost, siteCost, siteOutlook, KINDS, CHG_DONE, extraOf } from '../cost.js?v=20261230-8';
import { liveContracts } from './subcon.js?v=20261230-8';
import { payables } from './cost.js?v=20261230-8';
import { siteCard } from './sitecard.js?v=20261230-8';
import { render } from '../shell.js?v=20261230-8';

const kpi = (label, value, sub, dark) => el('div', { class: 'stat' + (dark ? ' kdark' : '') },
  el('span', null, label), el('b', null, value), sub ? el('span', { class: 'ksub' }, sub) : null);

// 월 투입비 박스 — 지난달까지는 실적, 이번 달은 실적(월말 환산 안내), 익월은 최근 3개월 월평균 예상
function monthBox(mm, kind, base) {
  const t = today(), cm = t.slice(0, 7);
  const act = monthCost(mm);
  let est = null, label = '실적', main = act.tot, note = '';
  const none = mm < cm && !act.tot;
  if (mm > cm) { const v = forecastM(mm); est = v; main = v; label = '예상'; note = '최근 3개월 월평균 (이번 달은 월말 환산)'; }
  else if (mm === cm) { est = monthVal(mm); label = '실적 (1~' + (+t.slice(8)) + '일)'; note = '월말 예상 ' + man(est) + ' (노무·장비·경비는 지금 속도 유지 시)'; }
  const diff = base != null && base > 0 && mm <= cm ? Math.round(((mm === cm ? est : act.tot) - base) / base * 100) : null;
  const head = el('div', { class: 'mb-h' },
    el('span', null, kind === 'cur' ? '검색월' : kind === 'prev' ? '전월' : '익월'),
    el('b', null, mfull(mm)));
  if (none) {
    return el('div', { class: 'mbox3 none ' + kind }, head,
      el('div', { class: 'mb-tag' }, '기록 없음'), el('div', { class: 'mb-v' }, '—'),
      el('div', { class: 'ksub' }, '이 달 투입 기록이 없습니다.'));
  }
  return el('div', { class: 'mbox3 ' + kind }, head,
    el('div', { class: 'mb-tag' }, label),
    el('div', { class: 'mb-v' }, main ? man(main) : (mm > cm ? '예상 불가' : '0원')),
    mm > cm
      ? el('div', { class: 'ksub' }, note)
      : el('div', { class: 'mb-rows' },
        el('div', null, el('span', null, '노무'), el('b', null, man(act.lab))),
        el('div', null, el('span', null, '자재'), el('b', null, man(act.mat))),
        el('div', null, el('span', null, '장비'), el('b', null, man(act.eq))),
        el('div', null, el('span', null, '외주'), el('b', null, man(act.out))),
        el('div', null, el('span', null, '현장경비'), el('b', null, man(act.ex)))),
    mm === cm ? el('div', { class: 'ksub' }, note) : null,
    diff != null
      ? el('div', { class: 'mb-diff ' + (diff > 0 ? 'up' : 'down') }, '전월 대비 ' + (diff >= 0 ? '+' : '') + diff + '%' + (mm === cm ? ' (월말 예상 기준)' : ''))
      : null);
}

export function viewCeo() {
  const wrap = col(), t = today(), m = t.slice(0, 7), pm = prevMonth(m), day = +t.slice(8);
  const sites = allSites(), live = sites.filter(s => !siteDone(s) && s.status !== '준공');
  const cur = costIn(m + '-01', t);
  const prev = costIn(pm + '-01', pm + '-' + pad(Math.min(day, monthEnd(pm))));
  let todayN = 0, todayIn = 0; const act = live.filter(s => s.status === '진행');
  for (const s of act) {
    const a = logBySiteDate(s.id, t);
    if (a) { todayIn++; if (!a.is_off) todayN += logTotals(a.id).headcount; }
  }
  const cards = live.map(s => siteCardData(s.id, s));
  const allIss = cards.flatMap(c => c.iss.map(x => [x[0], c.s.name + ' · ' + x[1]]))
    .sort((a, b) => (a[0] === 'bad' ? 0 : 1) - (b[0] === 'bad' ? 0 : 1));
  const bad = allIss.filter(x => x[0] === 'bad').length;
  const ops = cards.reduce((n, c) => n + c.ops, 0);
  const diff = prev.tot ? Math.round((cur.tot - prev.tot) / prev.tot * 100) : null;

  /* ---------- 실제 계약 금액 vs 실제 투입 금액 · 미지급금 ---------- */
  const subContracts = liveContracts();
  const per = sites.map(s => {
    const o = siteOutlook(s.id) || { rev: 0, cost: 0, left: 0, outLeft: 0, est: 0, rate: 0, chgAmt: 0, c: { lab: 0, mat: 0, eq: 0, out: 0, ex: 0, tot: 0 } };
    const ss = subContracts.filter(c => c.k.site_id === s.id);
    const unpaid = ss.reduce((n, c) => n + c.unpaid, 0), conf = ss.reduce((n, c) => n + c.conf, 0), paid = ss.reduce((n, c) => n + c.paid, 0);
    return { s, o, ss, unpaid, conf, paid, contract: Number(s.amount) || 0, chg: o.chgAmt || 0 };
  });
  const T = per.reduce((a, x) => ({
    rev: a.rev + (x.o.rev || 0), cost: a.cost + (x.o.cost || 0), left: a.left + (x.o.left || 0), est: a.est + (x.o.est || 0), outLeft: a.outLeft + (x.o.outLeft || 0),
    contract: a.contract + x.contract, chg: a.chg + x.chg, unpaid: a.unpaid + x.unpaid, conf: a.conf + x.conf, paid: a.paid + x.paid,
    lab: a.lab + x.o.c.lab, mat: a.mat + x.o.c.mat, eq: a.eq + x.o.c.eq, out: a.out + x.o.c.out, ex: a.ex + x.o.c.ex,
  }), { rev: 0, cost: 0, left: 0, est: 0, outLeft: 0, contract: 0, chg: 0, unpaid: 0, conf: 0, paid: 0, lab: 0, mat: 0, eq: 0, out: 0, ex: 0 });
  const rate = T.rev ? Math.round(T.est / T.rev * 1000) / 10 : 0;
  const pays = (() => { try { return payables(sites.map(s => s.id)); } catch (e) { return []; } })();
  const payT = pays.reduce((n, p) => n + p.amt, 0);
  const unpaidN = per.filter(x => x.unpaid > 0).length;

  wrap.append(el('div', null,
    el('h1', null, '경영 현황'),
    el('div', { class: 'sub' }, dlabel(t) + ' 기준 · 회사 전체 현장 요약 (보기 전용). 실제 계약 금액(최초 + 변경)과 실제 투입 금액(노무·자재·장비·외주·현장경비)의 차이, 예상 손익과 미지급금만 모았습니다. 원도급 기성·수금·청구서와 건축주 정산·반환금은 넣지 않습니다.')));

  wrap.append(el('section', { class: 'ceo-head', id: 'ceo-head' },
    el('div', { class: 'ceo-line' }, '진행 현장 ', el('b', null, act.length + '곳'), ' · 실제 계약 금액 ', el('b', null, man(T.rev)), ' · 실제 투입 금액 ', el('b', null, man(T.cost)), ' · 미지급금 ', el('b', { class: T.unpaid ? 'hot' : '' }, man(T.unpaid))),
    el('div', { class: 'ceo-sub' }, (bad ? '위험 신호 ' + bad + '건이 있습니다. 빨간 표시부터 보세요.' : allIss.length ? '급한 일은 없고, 살펴볼 일이 있습니다.' : '준공·대외 관련 챙길 일이 없습니다.') + ' · 실무(공무·소장) 처리 중 ' + ops + '건은 담당자가 진행합니다.')));

  wrap.append(el('div', { class: 'stats kpis', id: 'ceo-kpis' },
    kpi('실제 계약 금액 (최초 + 변경)', man(T.rev), '최초 도급 ' + man(T.contract) + ' · 변경(추가·합의) +' + man(T.chg)),
    kpi('실제 투입 금액', man(T.cost), '노무 ' + man(T.lab) + ' · 자재 ' + man(T.mat) + ' · 장비 ' + man(T.eq) + ' · 외주 ' + man(T.out) + ' · 현장경비 ' + man(T.ex)),
    kpi('잔액 (계약 − 투입)', man(T.left), '외주 계약 잔액 ' + man(T.outLeft) + ' 별도'),
    kpi('예상 손익' + (T.rev ? ' (' + rate + '%)' : ''), man(T.est), '잔액 − 외주 계약 잔액 · 직영 잔여 공사비 반영 전', T.est < 0),
    kpi('미지급금 (외주 확정 − 지급)', man(T.unpaid), (unpaidN ? '미지급 ' + unpaidN + '개 현장' : '미지급 없음') + ' · 결제 대기(노무·자재·장비·경비) ' + man(payT), T.unpaid > 0)));

  // 현장 목록 — 실제 계약 금액 vs 실제 투입 금액
  const doneN = sites.filter(s => siteDone(s) || s.status === '준공').length;
  wrap.append(el('section', { class: 'card flat ceo-list', id: 'ceo-list' },
    el('div', { class: 'hd ceo-sec', style: 'margin:0;padding-bottom:8px' },
      el('h2', null, '현장 목록 — 실제 계약 금액 vs 실제 투입 금액'),
      el('span', { class: 'ksub' }, '전체 ' + sites.length + '곳 · 진행 ' + act.length + '곳' + (doneN ? ' · 준공 완료 ' + doneN + '곳' : '') + ' · 행을 누르면 현장 카드로 이동')),
    sites.length ? table(['현장', '실제 계약 금액 (최초+변경)', '실제 투입 금액', '잔액', '예상 손익', '미지급금', '신호'],
      per.map(({ s, o, unpaid, contract, chg }) => {
        const c = cards.find(x => x.sid === s.id), pp = sitePeriod(s);
        return el('tr', { class: c ? 'click' : null, onclick: c ? () => { const x = document.getElementById('cc-' + s.id); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'center' }); } : null },
          td(el('div', null, el('b', null, s.name), ' ', el('span', { class: 'chip' + (siteKind(s) === '관급' ? ' or' : '') }, siteKind(s)), safetyManaged(s) ? null : el('span', { class: 'chip' }, '안전비 미적용'), ' ',
            el('span', { class: 'ddchip ' + pp.cls }, pp.badge),
            el('div', { class: 'ksub' }, [siteWho(s.id) + (siteWhoPh(s.id) ? ' ' + siteWhoPh(s.id) : ''), s.owner ? '건축주 ' + s.owner : ''].filter(Boolean).join(' · ')))),
          td(el('div', null, el('b', null, man(o.rev)), el('div', { class: 'ksub' }, '최초 ' + man(contract) + (chg ? ' + 변경 ' + man(chg) : ''))), 'n'),
          td(el('div', null, el('b', null, man(o.cost)), el('div', { class: 'ksub' }, '노무 ' + man(o.c.lab) + ' · 자재 ' + man(o.c.mat) + ' · 장비 ' + man(o.c.eq) + ' · 외주 ' + man(o.c.out) + ' · 경비 ' + man(o.c.ex))), 'n'),
          td(man(o.left), 'n'),
          td(el('span', { style: o.est < 0 ? 'color:var(--bad);font-weight:800' : 'font-weight:800' }, man(o.est) + (o.rev ? ' (' + o.rate + '%)' : '')), 'n'),
          td(unpaid > 0 ? el('b', { style: 'color:var(--bad)' }, man(unpaid)) : el('span', { class: 'ksub' }, '—'), 'n'),
          td(c ? el('span', { class: 'sig ' + c.sig[0] }, el('i'), c.sig[1]) : el('span', { class: 'ksub' }, '—')));
      }), null, [1, 2, 3, 4, 5]) : el('div', { class: 'empty' }, '등록된 현장이 없습니다.')));

  /* ---------- 미지급금 처리 현황 (외주 기성 확정 − 기지급) ---------- */
  const unpaidBlocks = per.filter(x => x.ss.length).map(({ s, ss, unpaid }) => {
    const up = ss.filter(c => c.unpaid > 0), dn = ss.filter(c => c.unpaid <= 0 && c.conf > 0);
    const rowsU = up.map(c => el('div', { class: 'unpaid-row', 'data-unpaid-row': c.id },
      el('div', { class: 'ur-l' }, el('b', null, c.v.name), el('div', { class: 'ksub' }, c.k.trade + ' · 공급가 확정 ' + won(c.conf) + ' · 기지급 ' + won(c.paid))),
      el('div', { class: 'ur-m' }, el('b', { class: 'bad' }, won(c.unpaid)), el('span', { class: 'chip warn' }, '본사 송금 대기')),
      el('span', { class: 'ksub' }, '본사 [기성·외주·추가공사 > 외주 · 도급 · 지급]에서 [지급 처리]')));
    const rowsD = dn.map(c => {
      const lp = (c.pays || [])[(c.pays || []).length - 1];
      return el('div', { class: 'unpaid-row done', 'data-unpaid-done': c.id },
        el('div', { class: 'ur-l' }, el('b', null, c.v.name), el('div', { class: 'ksub' }, c.k.trade + ' · 공급가 확정 ' + won(c.conf) + ' · 기지급 ' + won(c.paid) + (lp ? ' · 최근 지급 ' + dshort(lp.paid_on) : ''))),
        el('div', { class: 'ur-m' }, el('span', { class: 'chip ok' }, '지급 완료')));
    });
    return el('div', { class: 'unpaid-site', id: 'exec-unpaid-' + s.id },
      el('div', { class: 'us-top' }, el('b', null, s.name),
        unpaid > 0 ? el('span', { class: 'chip warn' }, '미지급 ' + won(unpaid) + ' · ' + up.length + '개 업체') : el('span', { class: 'chip ok' }, '미지급 없음')),
      ...(rowsU.length ? rowsU : [el('div', { class: 'ksub' }, '이 현장에 본사 송금을 기다리는 미지급금이 없습니다.')]), ...rowsD);
  });
  wrap.append(el('section', { class: 'card', id: 'ceo-unpaid' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '미지급금 처리 현황'),
      el('span', { class: 'chip ' + (T.unpaid > 0 ? 'warn' : 'ok'), id: 'ceo-unpaid-chip' }, T.unpaid > 0 ? '미지급 ' + won(T.unpaid) + ' · ' + unpaidN + '개 현장' : '미지급 없음')),
    el('div', { class: 'sub', style: 'margin-top:4px' }, '외주 기성 확정(공급가) − 기지급액입니다. 본사가 [지급 처리](부분·전액)를 기록하면 실시간으로 「지급 완료」로 옮겨집니다. 미지급금은 공급가 기준(부가세 별도)입니다.'),
    unpaidBlocks.length ? unpaidBlocks : el('div', { class: 'note ok', style: 'margin-top:8px' }, '외주 도급 계약이 없거나 미지급금이 없습니다.')));

  wrap.append(el('div', { class: 'ceo-sec' }, el('h2', null, '현장별 현황'), el('span', { class: 'ksub' }, '진행 중 현장 ' + live.length + '곳')));
  wrap.append(cards.length ? el('div', { class: 'ceo-grid', id: 'ceo-cards' }, cards.map(c => siteCard(c))) : el('div', { class: 'empty' }, '진행 중 현장이 없습니다.'));

  // 대표가 챙길 일 + 월별 투입비 (검색)
  if (!S.ceoM || !/^\d{4}-\d{2}$/.test(S.ceoM)) S.ceoM = prevMonth(m);
  const sm = S.ceoM, spm = prevMonth(sm), snm = nextMonth(sm);
  const mIn = el('input', { type: 'month', value: sm, max: nextMonth(m), 'aria-label': '검색월 선택', onchange: e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { S.ceoM = e.target.value; render(); } } });
  const pCur = monthCost(spm).tot;
  const bySite = sites.map(s => [s, monthCost(sm, s.id)]).filter(([, c]) => c.tot > 0);
  wrap.append(el('div', { class: 'col', id: 'ceo-bottom' },
    el('section', { class: 'card' }, el('h2', null, '대표가 챙길 일'),
      el('div', { class: 'ksub', style: 'margin:-4px 0 8px' }, '준공 지연·준공일, 착공 지연, 공사 중지, 추가공사 협의, 적자 예상·예상 이익률 5% 미만만 표시합니다. 준공 완료 현장은 지연 경고를 띄우지 않습니다.'),
      allIss.length ? el('ul', { class: 'ceo-iss big' }, allIss.slice(0, 10).map(x => el('li', { class: x[0] }, x[1]))) : el('div', { class: 'empty' }, '대표가 챙길 일이 없습니다.'),
      el('div', { class: 'ksub', style: 'margin-top:10px' }, '근로계약서·출역 기록·경리 확인 같은 실무 ' + ops + '건은 공무·현장소장이 처리합니다.')),
    el('section', { class: 'card', id: 'ceo-months' },
      el('div', { class: 'mhead' },
        el('div', null, el('h2', { style: 'margin:0' }, '월별 투입 금액'), el('div', { class: 'ksub' }, '전월 · 검색월 · 익월(예상)을 나란히 봅니다. 노무·자재·장비·외주·현장경비 5분류.')),
        el('div', { class: 'mnav' },
          el('button', { type: 'button', class: 'ib', 'aria-label': '이전 달', onclick: () => { S.ceoM = spm; render(); } }, '◀'),
          el('label', { class: 'mpick', title: '월 선택' }, mfull(sm), el('span', { class: 'cv', 'aria-hidden': 'true' }, '▾'), mIn),
          el('button', { type: 'button', class: 'ib', 'aria-label': '다음 달', disabled: snm > nextMonth(m) ? true : null, onclick: () => { if (snm <= nextMonth(m)) { S.ceoM = snm; render(); } } }, '▶'))),
      el('div', { class: 'mb3' }, monthBox(spm, 'prev', monthCost(prevMonth(spm)).tot), monthBox(sm, 'cur', pCur), monthBox(snm, 'next', null)),
      sm <= m && bySite.length ? el('div', { style: 'margin-top:12px' },
        el('div', { class: 'ksub', style: 'font-weight:700;margin-bottom:4px' }, mfull(sm) + ' 현장별'),
        table(['현장', '노무', '자재', '장비', '외주', '현장경비', '합계'],
          bySite.map(([s, c]) => el('tr', null, td(s.name), td(man(c.lab), 'n'), td(man(c.mat), 'n'), td(man(c.eq), 'n'), td(man(c.out), 'n'), td(man(c.ex), 'n'), td(el('b', null, man(c.tot)), 'n'))),
          null, [1, 2, 3, 4, 5, 6])) : null,
      el('div', { class: 'ksub', style: 'margin-top:8px' }, '투입 금액 = 노무(직영·인력사무소 출역) + 자재 + 장비(일대·월대 일할) + 외주(확정 기성) + 현장경비(현장 경비 + 안전관리비), 공급가 기준 · 부가세 별도. 도입 전 이월은 월별 금액에 넣지 않습니다. 이번 달 월말 예상 = 노무·장비·경비 실적 ÷ 지난 작업일 × 이 달 작업일 + 자재·외주 실적, 익월 예상 = 최근 3개월 월평균 (작업일은 일요일 제외).'))));
  return wrap;
}
