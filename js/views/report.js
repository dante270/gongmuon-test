// 서류 > 3 신고 자료 (v=20261231-4) — 시제품(app.html v4.18) reportCardHTML 구조 그대로
//   확정된 일보의 개인별 출역일수·공수·지급액으로 일용근로자 근로내용확인신고 표를 만든다 · 현장바(sitebar) + 월 필터 한 줄
import { S } from '../state.js?v=20261231-7';
import { el, col, td, today, won, num, fg, mlabel, downloadCsv, dlabel, sortBy, pad, nextMonth, monthEnd, copyText, flash } from '../util.js?v=20261231-7';
import { mySites, siteById, logWorkersOf, workerFee, isExec } from '../derive.js?v=20261231-7';
import { render } from '../shell.js?v=20261231-7';
import { secHead, siteBarHTML } from './exec_common.js?v=20261231-7';

export function viewReport() {
  const ro = isExec();
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, '등록된 현장이 없습니다.');
  if (!S.report.month) S.report.month = today().slice(0, 7);
  if (!S.report.site || !sites.some(s => s.id === S.report.site)) S.report.site = sites[0].id;
  const sid = S.report.site, site = siteById(sid) || {};
  const month = S.report.month;
  const wrap = col();

  wrap.append(siteBarHTML(sites, sid, id => { S.report.site = id; render(); }));
  wrap.append(el('div', { class: 'expfbar', id: 'rp-filter' },
    el('label', null, '월', el('input', { id: 'rp-month', type: 'month', value: month, onchange: e => { if (e.target.value) { S.report.month = e.target.value; render(); } } })),
    el('span', { class: 'ksub' }, '확정된 작업일보 기준 · 직영·인력사무소 소속만 담고 업체(세금계산서) 소속은 뺍니다 · 이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || ''))));

  const logs = S.data.dailyLogs.filter(l => l.site_id === sid && String(l.log_date).startsWith(month));
  const conf = logs.filter(l => l.status === 'confirmed');
  const pend = logs.length - conf.length;

  const per = new Map();
  for (const log of conf) {
    for (const w of logWorkersOf(log.id)) {
      const q = Number(w.work_qty) || 0;
      if (!(q > 0) || w.pay_type === '업체') continue;
      const k = w.worker_id || ('name:' + w.name);
      const r = per.get(k) || { name: w.name, job: w.job || '', days: new Set(), gongsu: 0, pay: 0 };
      r.days.add(log.log_date); r.gongsu += q; r.pay += workerFee(w).gross;
      per.set(k, r);
    }
  }
  const rows = sortBy([...per.values()], r => r.name);
  const gongsuSum = rows.reduce((s, r) => s + r.gongsu, 0), paySum = rows.reduce((s, r) => s + r.pay, 0);
  const head = ['성명', '직종', '출역일수', '공수', '지급액'];
  const csv = [head].concat(rows.map(r => [r.name, r.job, r.days.size, r.gongsu, Math.round(r.pay)]));
  const label = (site.name || '').replace(' (예시)', '');

  const trs = rows.map(r => el('tr', null,
    el('td', null, el('b', null, r.name)),
    el('td', null, r.job || '—'),
    el('td', { class: 'n' }, r.days.size),
    el('td', { class: 'n' }, fg(r.gongsu)),
    el('td', { class: 'n' }, num(r.pay))));
  const tbl = rows.length
    ? el('div', { class: 'scroll', style: 'margin-top:8px' },
      el('table', { class: 'tbl ctable', id: 'report-table' },
        el('thead', null, el('tr', null, el('th', null, '성명'), el('th', null, '직종'), el('th', { class: 'n' }, '출역일수'), el('th', { class: 'n' }, '공수'), el('th', { class: 'n' }, '지급액'))),
        el('tbody', null, trs)))
    : el('div', { class: 'empty', style: 'margin-top:8px' }, '이번 달 확정된 출역이 없습니다 — 일보가 확정되면 자동으로 집계됩니다.');

  const nm = nextMonth(month), t = today();
  const dshort = d => String(d || '').slice(5).replace('-', '/');
  const dl = (n, d) => { const r = Math.round((new Date(d + 'T00:00:00') - new Date(t + 'T00:00:00')) / 86400000); return n + ' ' + dshort(d) + ' (' + (r < 0 ? '지남' : r === 0 ? '오늘' : 'D-' + r) + ')'; };

  const card = el('section', { class: 'card', id: 'report-card' },
    secHead(4, '신고 자료 (일용근로자 근로내용확인신고)', '확정된 일보의 개인별 출역일수·공수·지급액으로 신고 표를 만듭니다',
      el('span', { class: 'chip or' }, mlabel(month) + ' 확정 기준 · ' + rows.length + '명 · ' + fg(gongsuSum) + '공수')),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '확정된 일보의 개인별 출역일수·공수·지급액으로 신고 표를 만듭니다. 실제 신고 전 노무사·세무사 확인이 필요합니다.'),
    pend ? el('div', { class: 'note warn', id: 'rp-note', style: 'margin-top:8px' }, '확인 대기·수정 요청인 작업일보가 ' + pend + '건 있습니다. 모두 확정한 뒤 신고 자료를 쓰세요.') : null,
    tbl,
    el('div', { class: 'row', style: 'margin-top:10px;align-items:center' },
      ro ? el('span', { class: 'ksub' }, '대표 조회 전용 — CSV 다운로드는 본사에서 합니다.')
        : [el('button', { type: 'button', class: 'btn sm', id: 'rp-csv', disabled: rows.length === 0 || null, onclick: () => downloadCsv('공무온_일용근로자_' + month + '_' + label.replace(/\s+/g, '') + '.csv', csv) }, 'CSV 다운로드'),
          el('button', { type: 'button', class: 'btn sm', id: 'rp-tsv', disabled: rows.length === 0 || null, onclick: async () => { const tsv = [head].concat(rows.map(r => [r.name, r.job, r.days.size, r.gongsu, Math.round(r.pay)])).map(x => x.join('\t')).join('\n'); const ok = await copyText(tsv); flash(ok === false ? '복사하지 못했습니다 — 브라우저 권한을 확인하세요.' : 'TSV 를 복사했습니다 — 엑셀에 붙여 넣으세요.', ok === false ? 'warn' : 'ok'); } }, 'TSV 복사 (엑셀 붙여넣기)')],
      el('span', { class: 'ksub' }, mlabel(month) + ' 합계 · 노무비 ' + won(paySum))),
    el('div', { class: 'ksub', style: 'margin-top:6px' }, '신고 기한(참고) — 근로내용확인신고 ' + dl('고용보험', nm + '-15') + ' · 일용근로소득 지급명세서 ' + dl('국세청', nm + '-' + pad(monthEnd(nm))) + ' · 기한은 일반 원칙이라 휴일이면 다음 날로 넘어갈 수 있으니 노무사에게 확인하세요.'),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '주민등록번호·계좌는 이 화면에 표시하지 않습니다. 명부(workers)에는 rrn_masked만 저장합니다.'));
  wrap.append(card);
  return wrap;
}
