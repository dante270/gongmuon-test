// 대표 요약 — 회사 전체 · 보기 전용 (exec 역할, 또는 본사 미리보기)
// 2026-12-21 3단계: 공개 시제품(dante270/gongmuon)의 대표 요약 뷰를 정식 SaaS 데이터(S.data · RLS)에 맞춰 이식했습니다.
//   - 화면 전체가 읽기 전용입니다(저장·확정·업로드 버튼 없음). 수정은 본사(hq)·현장소장만 할 수 있습니다.
import { S } from '../state.js';
import { el, col, table, td, today, dlabel, dshort, dayDiff, mfull, prevMonth, nextMonth, monthEnd, pad, fg } from '../util.js';
import { allSites, planPct, latestProg, elapsedPct, siteCardData, siteWho, siteWhoPh, man, monthVal, forecastM, logBySiteDate, logTotals } from '../derive.js';
import { costIn, monthCost } from '../cost.js';
import { siteCard } from './sitecard.js';
import { ceoCostCard } from './cost.js';
import { ceoSubCard } from './subcon.js';
import { render } from '../shell.js';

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
        el('div', null, el('span', null, '노무비'), el('b', null, man(act.lab))),
        el('div', null, el('span', null, '장비비'), el('b', null, man(act.eq))),
        el('div', null, el('span', null, '경비'), el('b', null, man(act.ex))),
        el('div', null, el('span', null, '자재비'), el('b', null, man(act.mat))),
        el('div', null, el('span', null, '외주비'), el('b', null, man(act.out)))),
    mm === cm ? el('div', { class: 'ksub' }, note) : null,
    diff != null
      ? el('div', { class: 'mb-diff ' + (diff > 0 ? 'up' : 'down') }, '전월 대비 ' + (diff >= 0 ? '+' : '') + diff + '%' + (mm === cm ? ' (월말 예상 기준)' : ''))
      : null);
}

export function viewCeo() {
  const wrap = col(), t = today(), m = t.slice(0, 7), pm = prevMonth(m), day = +t.slice(8);
  const sites = allSites(), live = sites.filter(s => s.status !== '준공');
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

  wrap.append(el('div', null,
    el('h1', null, '대표 요약'),
    el('div', { class: 'sub' }, dlabel(t) + ' 기준 · 회사 전체 현장 요약 (보기 전용). 건축주·발주처 등 대표가 직접 나설 일만 모았습니다.')));

  wrap.append(el('section', { class: 'ceo-head', id: 'ceo-head' },
    el('div', { class: 'ceo-line' }, '진행 현장 ', el('b', null, act.length + '곳'), ' · 이번 달 투입비 ', el('b', null, man(cur.tot)), ' · 대표 챙길 일 ', el('b', { class: bad ? 'hot' : '' }, allIss.length + '건')),
    el('div', { class: 'ceo-sub' }, (bad ? '준공·대외 관련 위험 ' + bad + '건이 있습니다. 빨간 표시부터 보세요.' : allIss.length ? '급한 일은 없고, 살펴볼 일이 있습니다.' : '준공·대외 관련해 챙길 일이 없습니다.') + ' · 실무(공무·소장) 처리 중 ' + ops + '건은 담당자가 진행합니다.')));

  wrap.append(el('div', { class: 'stats kpis', id: 'ceo-kpis' },
    kpi(m + ' 투입비 (1~' + day + '일)', man(cur.tot), '직영 ' + man(cur.lab + cur.eq + cur.ex) + ' · 자재 ' + man(cur.mat) + ' · 외주 ' + man(cur.out) + (diff == null ? '' : ' · 지난달 같은 기간보다 ' + (diff >= 0 ? diff + '% 많음' : -diff + '% 적음'))),
    kpi(m + ' 노무비', man(cur.lab), '경리 확정 ' + (cur.lab ? Math.round((cur.lab - cur.pendLab) / cur.lab * 100) : 0) + '% · 공수 ' + fg(cur.g)),
    kpi('오늘 출역', todayN + '명', '진행 현장 ' + act.length + '곳 중 ' + todayIn + '곳 입력'),
    kpi('대표 챙길 일', allIss.length + '건', bad ? '위험 ' + bad + '건 포함' : '위험 없음', !!bad)));

  // 현장 목록 (준공 포함 전체)
  const stCls = { '진행': 'confirmed', '준비': 'entered', '휴면': 'returned', '준공': 'none' };
  const doneN = sites.filter(s => s.status === '준공').length;
  wrap.append(el('section', { class: 'card flat ceo-list', id: 'ceo-list' },
    el('div', { class: 'hd ceo-sec', style: 'margin:0;padding-bottom:8px' },
      el('h2', null, '현장 목록'),
      el('span', { class: 'ksub' }, '전체 ' + sites.length + '곳 · 진행 ' + act.length + '곳' + (doneN ? ' · 준공 ' + doneN + '곳' : '') + ' · 행을 누르면 현장 카드로 이동')),
    sites.length ? table(['현장', '담당 소장', '공사 기간', '계약금액', '공정률 계획 / 실적', '이번 달 투입', '신호'],
      sites.map(s => {
        const c = cards.find(x => x.sid === s.id), elp = elapsedPct(s, t), pr = latestProg(s.id), r = s.end_date ? dayDiff(t, s.end_date) : null;
        return el('tr', { class: c ? 'click' : null, onclick: c ? () => { const x = document.getElementById('cc-' + s.id); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'center' }); } : null },
          td(el('div', null, el('b', null, s.name), ' ', el('span', { class: 'pill ' + (stCls[s.status] || 'none') }, s.status || '—'), s.owner ? el('div', { class: 'ksub' }, '건축주 ' + s.owner) : null)),
          td(el('div', null, el('b', null, siteWho(s.id)), siteWhoPh(s.id) ? el('div', { class: 'ksub' }, siteWhoPh(s.id)) : null)),
          td(el('div', null, (s.start_date ? dshort(s.start_date) : '') + '~' + (s.end_date ? dshort(s.end_date) : ''),
            el('div', { class: 'ksub' + (r != null && r < 0 && s.status !== '준공' ? ' red' : '') }, s.status === '준공' ? '준공 완료' : r == null ? '' : r >= 0 ? '준공 D-' + r : '준공일 ' + (-r) + '일 지남'))),
          td(s.amount ? man(s.amount) : '—', 'n'),
          td(elp == null || s.status === '준공' ? '—' : el('span', { class: 'gp' }, Math.round(planPct(s, t)) + '% / ', el('b', { class: pr ? '' : 'na' }, pr ? pr.p + '%' : '미입력'))),
          td(man(costIn(m + '-01', t, s.id).tot), 'n'),
          td(c ? el('span', { class: 'sig ' + c.sig[0] }, el('i'), c.sig[1]) : el('span', { class: 'ksub' }, '—')));
      }), null) : el('div', { class: 'empty' }, '등록된 현장이 없습니다.')));

  wrap.append(el('div', { class: 'ceo-sec' }, el('h2', null, '현장별 현황'), el('span', { class: 'ksub' }, '준공 전 현장 ' + live.length + '곳')));
  wrap.append(cards.length ? el('div', { class: 'ceo-grid', id: 'ceo-cards' }, cards.map(c => siteCard(c))) : el('div', { class: 'empty' }, '준공 전 현장이 없습니다.'));

  wrap.append(ceoCostCard());
  wrap.append(ceoSubCard());

  // 대표가 챙길 일 + 월별 투입비 (검색)
  if (!S.ceoM || !/^\d{4}-\d{2}$/.test(S.ceoM)) S.ceoM = prevMonth(m);
  const sm = S.ceoM, spm = prevMonth(sm), snm = nextMonth(sm);
  const mIn = el('input', { type: 'month', value: sm, max: nextMonth(m), 'aria-label': '검색월 선택', onchange: e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { S.ceoM = e.target.value; render(); } } });
  const pCur = monthCost(spm).tot;
  const bySite = sites.map(s => [s, monthCost(sm, s.id)]).filter(([, c]) => c.tot > 0);
  wrap.append(el('div', { class: 'col', id: 'ceo-bottom' },
    el('section', { class: 'card' }, el('h2', null, '대표가 챙길 일'),
      el('div', { class: 'ksub', style: 'margin:-4px 0 8px' }, '준공 지연·준공일, 착공 지연, 공사 중지, 추가공사 협의, 적자 예상·예상 이익률 5% 미만만 표시합니다.'),
      allIss.length ? el('ul', { class: 'ceo-iss big' }, allIss.slice(0, 10).map(x => el('li', { class: x[0] }, x[1]))) : el('div', { class: 'empty' }, '대표가 챙길 일이 없습니다.'),
      el('div', { class: 'ksub', style: 'margin-top:10px' }, '근로계약서·출역 기록·경리 확인 같은 실무 ' + ops + '건은 공무·현장소장이 처리합니다.')),
    el('section', { class: 'card', id: 'ceo-months' },
      el('div', { class: 'mhead' },
        el('div', null, el('h2', { style: 'margin:0' }, '월별 투입비'), el('div', { class: 'ksub' }, '전월 · 검색월 · 익월(예상)을 나란히 봅니다.')),
        el('div', { class: 'mnav' },
          el('button', { type: 'button', class: 'ib', 'aria-label': '이전 달', onclick: () => { S.ceoM = spm; render(); } }, '◀'),
          el('label', { class: 'mpick', title: '월 선택' }, mfull(sm), el('span', { class: 'cv', 'aria-hidden': 'true' }, '▾'), mIn),
          el('button', { type: 'button', class: 'ib', 'aria-label': '다음 달', disabled: snm > nextMonth(m) ? true : null, onclick: () => { if (snm <= nextMonth(m)) { S.ceoM = snm; render(); } } }, '▶'))),
      el('div', { class: 'mb3' }, monthBox(spm, 'prev', monthCost(prevMonth(spm)).tot), monthBox(sm, 'cur', pCur), monthBox(snm, 'next', null)),
      sm <= m && bySite.length ? el('div', { style: 'margin-top:12px' },
        el('div', { class: 'ksub', style: 'font-weight:700;margin-bottom:4px' }, mfull(sm) + ' 현장별'),
        table(['현장', '노무비', '장비비', '경비', '자재비', '외주비', '합계'],
          bySite.map(([s, c]) => el('tr', null, td(s.name), td(man(c.lab), 'n'), td(man(c.eq), 'n'), td(man(c.ex), 'n'), td(man(c.mat), 'n'), td(man(c.out), 'n'), td(el('b', null, man(c.tot)), 'n'))),
          null, [1, 2, 3, 4, 5, 6])) : null,
      el('div', { class: 'ksub', style: 'margin-top:8px' }, '투입비 = 노무비 + 장비비(일대·월대) + 경비(안전관리비 포함) + 자재비 + 외주비(확정 기성), 부가세 별도. 도입 전 이월은 월별 금액에 넣지 않습니다. 이번 달 월말 예상 = 노무·장비·경비 실적 ÷ 지난 작업일 × 이 달 작업일 + 자재비·외주비 실적, 익월 예상 = 최근 3개월 월평균 (작업일은 일요일 제외).'))));

  return wrap;
}
