// 대표 '원가·기성' — 시제품(app.html v4.18) viewExecBill 구조 그대로 이식 (v=20261231-4 공통 컴포넌트 fin_common 사용)
//   현장바(현장 선택 칩 · 관급/민간 · 착공~준공 · D-day · 공기 경과 · 도급액) + KPI 4칸 + ① 실행예산 대비표 ② 외주·도급·지급 ③ 추가공사·설계변경
//   대표는 보기 전용 — 편성·수정·지급 버튼은 표시하지 않는다(조회 전용 칩).
import { S } from '../state.js?v=20261231-7';
import { el, col, num } from '../util.js?v=20261231-7';
import { allSites, siteById, isExec } from '../derive.js?v=20261231-7';
import { liveContracts } from './subcon.js?v=20261231-7';
import { render } from '../shell.js?v=20261231-7';
import { secHead, jumpChips, siteBarHTML } from './exec_common.js?v=20261231-7';
import { budgetCalc } from './ceo.js?v=20261231-7';
import { finKpis, finRows, subkFlow, subkTable, chgSection, f1 } from './fin_common.js?v=20261231-7';

const N = v => Number(v) || 0;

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
  const stats = el('div', { class: 'stats k4', id: 'fin-kpis' }, finKpis(f));

  const note = ['금회 기성률 ', el('b', null, f1(f.curRate * 100) + '%p'), ' = 이번 달 누계 ' + N(site.progress) + '% − 전월 누계 ' + N(site.prev_progress) + '% · 도급금액 × ' + f1(f.curRate * 100) + '% = ', el('b', null, num(f.curAmt) + '원')];
  const budget = el('section', { class: 'card', id: 'sec-budget' },
    secHead(1, '실행예산 대비표 (현장 원가)', '집행 = 지금까지 쓴 돈 · 예상 최종 = 집행 누계 ÷ 공정률', el('span', { class: 'chip' }, '조회 전용')),
    el('div', { class: 'prgbox' },
      el('div', { class: 'sectionhead' }, el('h3', { class: 'prgttl' }, '이번 달 누계 공정률'), el('span', { class: 'chip or' }, '전월 누계 ' + N(site.prev_progress) + '%')),
      el('div', { class: 'prg-static' }, el('b', null, N(site.progress) + '%'), el('span', { class: 'sub', id: 'prg-note' }, note))),
    el('div', { id: 'fin-rows', style: 'margin-top:6px' }, finRows(f)));

  const subk = el('section', { class: 'card', id: 'sec-subk' },
    secHead(2, '외주(협력업체) 도급계약 · 기성 · 지급', '① 협력업체 청구 접수(현장소장·본사) → ② 현장소장 검토·본사 상신 → ③ 본사·대표 승인(지급 확정)', el('span', { class: 'chip' }, '현황 조회')),
    el('div', { class: 'mlbl', style: 'margin:2px 0 2px' }, '진행 중인 기성 청구 (3단계)'), ...subkFlow(cs, { mode: 'exec' }),
    el('div', { class: 'mlbl', style: 'margin:14px 0 4px' }, '협력업체별 계약·기성·지급 현황'), ...subkTable(cs, { mode: 'exec' }));

  return col(head, bar, chips, stats, budget, subk, chgSection(sid, { mode: 'exec', num: 3 }));
}
