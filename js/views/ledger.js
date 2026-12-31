// 서류 > 4 경리 내보내기 (v=20261231-4) — 시제품(app.html v4.18) viewLedger 구조 그대로
//   공무 5분류(노무·자재·장비·외주·현장경비) 장부를 CSV(UTF-8 BOM) / 엑셀(.xls)로 내려받는다.
//   날짜 · 현장 · 공무분류 · 거래처/성명 · 품목/내용 · 공급가 · VAT · 합계 · 증빙구분 · 지급상태 · 미지급금 · 비고
//   ① 1 경리 내보내기(필터·KPI·다운로드) ② 2 공무 5분류 소계 ③ 3 내보내기 미리보기
import { S } from '../state.js?v=20261231-8';
import { el, col, td, dshort, won, num, today } from '../util.js?v=20261231-8';
import { allSites, isHQ, siteName } from '../derive.js?v=20261231-8';
import { LEDGER_HEAD } from '../config.js?v=20261231-8';
import { ledgerRows, ledgerTotals, downloadLedgerCsv, downloadLedgerExcel } from '../ledger.js?v=20261231-8';
import { render } from '../shell.js?v=20261231-8';
import { secHead } from './exec_common.js?v=20261231-8';

export function viewLedger() {
  const sites = isHQ() ? allSites() : allSites();
  const st = S.ledger;
  if (st.site && !sites.some(s => s.id === st.site)) st.site = '';
  const rows = ledgerRows({ site: st.site, from: st.from, to: st.to });
  const t = ledgerTotals(rows);
  const wrap = col();

  const filt = el('div', { class: 'expfbar', id: 'lg-filters' },
    el('label', null, '현장', el('select', { id: 'lg-site', onchange: e => { st.site = e.target.value; render(); } },
      el('option', { value: '' }, '전체 현장'), sites.map(s => el('option', { value: s.id, selected: s.id === st.site }, s.name)))),
    el('label', null, '기간 시작', el('input', { id: 'lg-from', type: 'date', value: st.from || '', onchange: e => { st.from = e.target.value; render(); } })),
    el('label', null, '기간 끝', el('input', { id: 'lg-to', type: 'date', value: st.to || '', onchange: e => { st.to = e.target.value; render(); } })),
    el('span', { class: 'ksub', id: 'lg-range' }, (st.site ? siteName(st.site) : '전체 현장') + ' · ' + ((st.from || st.to) ? ((st.from || '처음') + ' ~ ' + (st.to || '오늘')) : '전체 기간') + ' · ' + today() + ' 기준'));

  const stats = el('div', { class: 'stats', id: 'lg-stats', style: 'margin-top:10px' },
    el('div', { class: 'stat' }, el('span', null, '전체 건수'), el('b', null, rows.length, el('small', null, '건'))),
    el('div', { class: 'stat' }, el('span', null, '공급가 합계'), el('b', null, num(t.supply), el('small', null, '원'))),
    el('div', { class: 'stat' }, el('span', null, 'VAT 합계 (10% 절사)'), el('b', null, num(t.vat), el('small', null, '원'))),
    el('div', { class: 'stat hi' }, el('span', null, '합계 (VAT 포함)'), el('b', null, num(t.total), el('small', null, '원'))),
    el('div', { class: 'stat' + (t.unpaid > 0 ? ' hi' : '') }, el('span', null, '미지급금 (공급가 기준)'), el('b', null, num(t.unpaid), el('small', null, '원'))));

  const expSec = el('section', { class: 'card', id: 'sec-ledger' },
    secHead(1, '경리 내보내기', '공무온이 쌓은 공무 자료를 단테 경리부가 그대로 받아 회계 계정만 붙일 수 있는 기본 양식으로 내려받습니다. 공무 분류는 노무 · 자재 · 장비 · 외주 · 현장경비 5가지입니다', el('span', { class: 'chip or' }, 'CSV · 엑셀')),
    filt, stats,
    el('div', { class: 'row', style: 'margin-top:12px;align-items:center' },
      el('button', { type: 'button', class: 'btn pri', id: 'lg-csv', disabled: rows.length ? null : true, onclick: () => downloadLedgerCsv(rows, st) }, 'CSV 다운로드 (UTF-8 BOM)'),
      el('button', { type: 'button', class: 'btn dark', id: 'lg-xls', disabled: rows.length ? null : true, onclick: () => downloadLedgerExcel(rows, st) }, '엑셀(.xls) 다운로드'),
      el('span', { class: 'ksub' }, 'CSV 는 UTF-8 BOM 으로 저장되어 엑셀에서 한글이 깨지지 않습니다. 엑셀(.xls)은 엑셀이 바로 여는 표 형식입니다. 공급가 · VAT(10% 원미만 절사) · 합계 3열이며, 노무(직영·일용 일당)는 비과세로 VAT 0원입니다. 미지급금은 공급가 기준(부가세 별도)입니다.')),
    el('div', { class: 'note or', style: 'margin-top:8px', id: 'lg-note' }, '공개 시제품은 ', el('b', null, '외주 기성의 지급 처리'), '만 기록합니다. 노무·장비·자재·안전관리비와 선지급(개인카드·현금) 현장경비는 지급 기록이 없으면 미지급으로 집계됩니다.'));

  const sumSec = el('section', { class: 'card', id: 'lg-cat-sum' },
    secHead(2, '공무 5분류 소계', '노무 · 자재 · 장비 · 외주 · 현장경비', el('span', { class: 'ksub' }, rows.length + '건')),
    (() => {
      const names = ['노무', '자재', '장비', '외주', '현장경비'];
      const body = names.map(name => {
        const c = t.byCat[name] || { n: 0, supply: 0, vat: 0, total: 0, unpaid: 0 };
        return el('tr', { 'data-cat': name }, el('td', null, el('b', null, name), name === '노무' ? el('span', { class: 'chip ok' }, '비과세') : null),
          el('td', { class: 'n' }, c.n + '건'), el('td', { class: 'n' }, num(c.supply)), el('td', { class: 'n' }, num(c.vat)), el('td', { class: 'n' }, num(c.total)), el('td', { class: 'n' }, num(c.unpaid)));
      });
      body.push(el('tr', { style: 'font-weight:800;background:var(--tint)' }, el('td', null, '합계'), el('td', { class: 'n' }, rows.length + '건'), el('td', { class: 'n' }, num(t.supply)), el('td', { class: 'n' }, num(t.vat)), el('td', { class: 'n' }, num(t.total)), el('td', { class: 'n' }, num(t.unpaid))));
      return el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { class: 'tbl', id: 'lg-cat-sum-table' },
        el('thead', null, el('tr', null, el('th', null, '공무분류'), el('th', { class: 'n' }, '건수'), el('th', { class: 'n' }, '공급가'), el('th', { class: 'n' }, 'VAT'), el('th', { class: 'n' }, '합계'), el('th', { class: 'n' }, '미지급금'))),
        el('tbody', null, body)));
    })());

  const prev = rows.slice(-50).reverse();
  const prevBody = prev.map(r => el('tr', null,
    el('td', null, dshort(r.date)), el('td', null, r.site), el('td', null, el('b', null, r.cat)), el('td', null, r.party), el('td', null, r.what),
    el('td', { class: 'n' }, num(r.supply)), el('td', { class: 'n' }, num(r.vat)), el('td', { class: 'n' }, el('b', null, num(r.total))),
    el('td', null, r.proof), el('td', null, r.status), el('td', { class: 'n' }, num(r.unpaid || 0)), el('td', null, r.memo || '')));
  const prevSec = el('section', { class: 'card', id: 'lg-preview' },
    secHead(3, '내보내기 미리보기 (' + rows.length + '건 중 최근 ' + prev.length + '건)', '내려받는 파일과 같은 12개 열 — ' + LEDGER_HEAD.join(' · '), el('span', { class: 'ksub' }, '최신순')),
    prev.length
      ? el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { class: 'tbl', id: 'lg-preview-table' },
        el('thead', null, el('tr', null, LEDGER_HEAD.map(h => el('th', { class: (h === '공급가' || h === 'VAT' || h === '합계' || h === '미지급금') ? 'n' : null }, h)))),
        el('tbody', null, prevBody)))
      : el('div', { class: 'empty', style: 'margin-top:8px' }, '이 조건에 내보낼 공무 자료가 없습니다.'));

  wrap.append(expSec, sumSec, prevSec);
  return wrap;
}
