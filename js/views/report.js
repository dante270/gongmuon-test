// 신고 자료 탭 (본사 전용) — 확정된 출역으로 일용근로자 근로내용 등 신고용 표 만들기
import { S } from '../state.js?v=20261230-3';
import { el, col, table, td, today, won, num, fg, mlabel, downloadCsv, dlabel, sortBy, pad } from '../util.js?v=20261230-3';
import { mySites, siteName, logWorkersOf, workerFee } from '../derive.js?v=20261230-3';
import { nextMonth, monthEnd } from '../util.js?v=20261230-3';
import { render } from '../shell.js?v=20261230-3';

export function viewReport() {
  const wrap = col();
  const sites = mySites();
  if (!S.report.month) S.report.month = today().slice(0, 7);
  if (S.report.site && !sites.some(s => s.id === S.report.site)) S.report.site = '';

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' },
      el('h1', { text: '신고 자료' }),
      el('div', { class: 'sub', text: '확정된 출역으로 신고에 옮길 표를 만듭니다. 신고는 회사나 담당 노무사·세무사가 합니다. 공제는 계산하지 않습니다.' })),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'rp-site', onchange: e => { S.report.site = e.target.value; render(); } },
        el('option', { value: '' }, '전체 현장'),
        sites.map(s => el('option', { value: s.id, selected: s.id === S.report.site }, s.name)))),
    el('label', { class: 'f', style: 'flex:0 1 220px; max-width:100%' }, '월',
      el('input', { id: 'rp-month', type: 'month', value: S.report.month, onchange: e => { if (e.target.value) { S.report.month = e.target.value; render(); } } }))));

  const visSite = new Set(S.report.site ? [S.report.site] : sites.map(s => s.id));
  const logs = S.data.dailyLogs.filter(l => String(l.log_date).startsWith(S.report.month) && visSite.has(l.site_id));
  const conf = logs.filter(l => l.status === 'confirmed');
  const pend = logs.length - conf.length;
  if (pend) wrap.append(el('div', { class: 'note warn' }, '확인 대기·수정 요청인 작업일보가 ' + pend + '건 있습니다. 모두 확정한 뒤 신고 자료를 쓰세요.'));

  // 신고 기한 안내 (다음 달 기준 고정 일정)
  const nm = nextMonth(S.report.month), t = today();
  const deadlines = [
    ['일용근로자 근로내용확인신고 (근로복지공단)', nm + '-15'],
    ['노무제공자(특고·화물차) 노무제공내역·입이직 신고', nm + '-15'],
    ['고용·산재 보험료 납부 (매월 10일)', nm + '-10'],
    ['일용근로소득 지급명세서 (국세청)', nm + '-' + pad(monthEnd(nm))],
  ];
  wrap.append(el('section', { class: 'card' },
    el('h2', null, mlabel(S.report.month) + '분 신고 기한 (참고)'),
    el('div', { class: 'col', style: 'gap:6px' }, deadlines.map(([n, d]) => {
      const r = Math.round((new Date(d + 'T00:00:00') - new Date(t + 'T00:00:00')) / 86400000);
      return el('div', { class: 'row between', style: 'border-bottom:1px solid var(--line);padding-bottom:6px' },
        el('span', { style: 'font-weight:600' }, n),
        el('span', null, dlabel(d) + ' ',
          el('span', { class: 'chip ' + (r < 0 ? '' : r <= 7 ? 'bad' : r <= 20 ? 'warn' : 'ok') }, r < 0 ? '지남' : r === 0 ? '오늘' : 'D-' + r)));
    })),
    el('div', { class: 'sub', style: 'margin-top:8px' }, '기한은 일반 원칙입니다. 휴일이면 다음 날로 넘어갈 수 있으니 노무사에게 확인하세요.')));

  // 근로자별 집계 (확정분)
  const per = new Map();
  for (const log of conf) {
    for (const w of logWorkersOf(log.id)) {
      const q = Number(w.work_qty) || 0;
      if (!(q > 0) || w.pay_type === '업체') continue;
      const k = w.worker_id || ('name:' + w.name);
      const r = per.get(k) || { name: w.name, job: w.job || '', org: w.org || w.pay_type, pay_type: w.pay_type, days: new Set(), gongsu: 0, gross: 0 };
      r.days.add(Number(String(log.log_date).slice(8)));
      r.gongsu += q;
      r.gross += workerFee(w).gross;
      per.set(k, r);
    }
  }
  const rows = sortBy([...per.values()], r => r.name);
  const head = ['성명', '직종', '소속', '구분', '출역일수', '공수', '보수총액(원)'];
  const csv = [head].concat(rows.map(r => [r.name, r.job, r.org, r.pay_type, r.days.size, r.gongsu, Math.round(r.gross)]));
  const label = S.report.site ? siteName(S.report.site) : '전체현장';

  const c1 = el('section', { class: 'card flat' },
    el('div', { class: 'hd row between' },
      el('div', null,
        el('h2', { style: 'margin:0' }, mlabel(S.report.month) + '분 일용근로자 근로내용' + (S.report.site ? ' · ' + label : '')),
        el('div', { class: 'sub' }, '직영·인력사무소 소속만 담습니다. 업체(세금계산서) 소속은 빠집니다. 보수총액은 공수×일당 (수수료 차감 전).')),
      el('button', { type: 'button', class: 'btn pri', id: 'rp-csv', disabled: rows.length === 0, onclick: () => downloadCsv('공무온_일용근로자_' + S.report.month + '_' + label + '.csv', csv) }, 'CSV 다운로드')));
  if (!rows.length) c1.append(el('div', { class: 'empty' }, '확정된 출역이 없습니다.'));
  else c1.append(table(head, rows.map(r => el('tr', null,
    td(r.name), td(r.job || '—'), td(r.org || '—'), td(r.pay_type),
    td(r.days.size + '일', 'n'), td(fg(r.gongsu), 'n'), td(num(r.gross), 'n'))), null, [4, 5, 6]));
  wrap.append(c1);

  wrap.append(el('div', { class: 'card sub' }, '주민등록번호·계좌는 이 화면에 표시하지 않습니다. 명부(workers)에는 rrn_masked만 저장합니다.'));
  return wrap;
}
