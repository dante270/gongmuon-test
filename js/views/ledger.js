// 경리 전달용 내보내기 (v4.6) — 공무 5분류(노무·자재·장비·외주·현장경비) 장부를 CSV(UTF-8 BOM) / 엑셀(.xls)로 내려받는다.
//   날짜 · 현장 · 공무분류 · 거래처/성명 · 품목/내용 · 공급가 · VAT · 합계 · 증빙구분 · 지급상태 · 미지급금 · 비고
//   현장별 / 전체 기간 필터 포함. 경리 회계 계정과목 선택 UI는 넣지 않는다 — 경리가 받아서 계정만 붙인다.
import { S } from '../state.js?v=20261230-7';
import { el, col, stat, table, td, dshort, won, num, today } from '../util.js?v=20261230-7';
import { allSites, mySites, siteName, isHQ } from '../derive.js?v=20261230-7';
import { LEDGER_HEAD, WORK_CATS } from '../config.js?v=20261230-7';
import { ledgerRows, ledgerTotals, downloadLedgerCsv, downloadLedgerExcel } from '../ledger.js?v=20261230-7';
import { render } from '../shell.js?v=20261230-7';

export function viewLedger() {
  const sites = isHQ() ? allSites() : mySites();
  const st = S.ledger;
  if (st.site && !sites.some(s => s.id === st.site)) st.site = '';
  const wrap = col();

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' },
      el('h1', { text: '경리 내보내기' }),
      el('div', { class: 'sub' }, '공무온이 쌓은 공무 자료를 단테 경리부가 그대로 받아 회계 계정만 붙일 수 있는 기본 양식으로 내려받습니다. 공무 분류는 노무 · 자재 · 장비 · 외주 · 현장경비 5가지입니다.')),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'lg-site', onchange: e => { st.site = e.target.value; render(); } },
        el('option', { value: '', selected: !st.site }, '전체 현장'), sites.map(s => el('option', { value: s.id, selected: s.id === st.site }, s.name)))),
    el('label', { class: 'f', style: 'flex:0 1 200px; max-width:100%' }, '기간 시작', el('input', { id: 'lg-from', type: 'date', value: st.from || '', onchange: e => { st.from = e.target.value; render(); } })),
    el('label', { class: 'f', style: 'flex:0 1 200px; max-width:100%' }, '기간 끝', el('input', { id: 'lg-to', type: 'date', value: st.to || '', onchange: e => { st.to = e.target.value; render(); } }))));

  const rows = ledgerRows({ site: st.site, from: st.from, to: st.to });
  const t = ledgerTotals(rows);

  wrap.append(el('div', { class: 'stats', id: 'lg-stats' },
    stat('전체 건수', rows.length + '건'),
    stat('공급가 합계', won(t.supply)),
    stat('VAT 합계 (10% 절사)', won(t.vat)),
    stat('합계 (VAT 포함)', won(t.total)),
    stat('미지급금 (공급가 기준)', won(t.unpaid))));

  wrap.append(el('section', { class: 'card' },
    el('h2', null, '내보내기 — CSV / 엑셀'),
    el('div', { class: 'sub' }, 'CSV 는 UTF-8 BOM 으로 저장되어 엑셀에서 한글이 깨지지 않습니다. 엑셀(.xls)은 엑셀이 바로 여는 표 형식입니다. 공급가 · VAT(10% 원미만 절사) · 합계 3열이며, 노무비(직영·일용 일당)는 비과세로 VAT 0원입니다. 미지급금은 공급가 기준(부가세 별도)입니다.'),
    el('div', { class: 'row', style: 'margin-top:10px;align-items:center' },
      el('button', { type: 'button', class: 'btn pri', id: 'lg-csv', disabled: rows.length ? null : true, onclick: () => downloadLedgerCsv(rows, st) }, 'CSV 다운로드 (UTF-8 BOM)'),
      el('button', { type: 'button', class: 'btn dark', id: 'lg-xls', disabled: rows.length ? null : true, onclick: () => downloadLedgerExcel(rows, st) }, '엑셀(.xls) 다운로드'),
      el('span', { class: 'ksub' }, st.site ? siteName(st.site) : '전체 현장', ' · ', (st.from || st.to) ? ((st.from || '처음') + ' ~ ' + (st.to || '오늘')) : '전체 기간', ' · ' + today() + ' 기준'))));

  // 분류별 소계
  wrap.append(el('section', { class: 'card flat' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '공무 5분류 소계'), el('div', { class: 'sub' }, '노무 · 자재 · 장비 · 외주 · 현장경비')),
    table(['공무분류', '건수', '공급가', 'VAT', '합계', '미지급금'],
      WORK_CATS.map(([k, name]) => {
        const c = t.byCat[name] || { n: 0, supply: 0, vat: 0, total: 0, unpaid: 0 };
        return el('tr', { 'data-cat': name }, td(el('b', null, name)), td(c.n + '건', 'n'), td(won(c.supply), 'n'), td(won(c.vat), 'n'), td(won(c.total), 'n'), td(won(c.unpaid), 'n'));
      }).concat([el('tr', { style: 'font-weight:800;background:var(--tint)' }, td('합계'), td(rows.length + '건', 'n'), td(won(t.supply), 'n'), td(won(t.vat), 'n'), td(won(t.total), 'n'), td(won(t.unpaid), 'n'))]),
      null, [1, 2, 3, 4, 5])));

  // 미리보기 (최근 50건)
  const prev = rows.slice(-50).reverse();
  wrap.append(el('section', { class: 'card flat', id: 'lg-preview' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '내보내기 미리보기 (' + rows.length + '건 중 최근 ' + prev.length + '건)'),
      el('div', { class: 'sub' }, '내려받는 파일과 같은 12개 열 · ' + LEDGER_HEAD.join(' · '))),
    prev.length ? table(LEDGER_HEAD, prev.map(r => el('tr', null,
      td(dshort(r.date)), td(r.site), td(el('b', null, r.cat)), td(r.party), td(r.what),
      td(num(r.supply), 'n'), td(num(r.vat), 'n'), td(el('b', null, num(r.total)), 'n'), td(r.proof), td(r.status), td(num(r.unpaid || 0), 'n'), td(r.memo || ''))), null, [5, 6, 7, 10])
      : el('div', { class: 'empty' }, '이 조건에 내보낼 공무 자료가 없습니다.')));
  return wrap;
}
