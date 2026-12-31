// 서류 > 2 노무비·장비 집계 (v=20261231-4) — 시제품(app.html v4.18) laborSummaryHTML 구조 그대로
//   확정된 작업일보(출역) 기준 월별 노무비·장비 집계 · 확인 대기·수정 요청 건은 제외 · 아래에 테스트본 근로계약 작성·서명 관리(reg-labor) 유지
import { S } from '../state.js?v=20261231-4';
import { el, col, stat, td, today, won, num, fg, mlabel, sortBy } from '../util.js?v=20261231-4';
import { mySites, siteName, logWorkersOf, logEquipmentOf, workerFee } from '../derive.js?v=20261231-4';
import { render } from '../shell.js?v=20261231-4';
import { laborContractsEntry, contractsSection } from './contracts.js?v=20261231-4';
import { secHead } from './exec_common.js?v=20261231-4';

export function viewLabor() {
  const wrap = col();
  const sites = mySites();
  if (!S.labor.month) S.labor.month = today().slice(0, 7);
  if (S.labor.site && !sites.some(s => s.id === S.labor.site)) S.labor.site = '';

  const visSite = new Set(S.labor.site ? [S.labor.site] : sites.map(s => s.id));
  const logs = S.data.dailyLogs.filter(l => String(l.log_date).startsWith(S.labor.month) && visSite.has(l.site_id));
  const conf = logs.filter(l => l.status === 'confirmed');
  const notConf = logs.length - conf.length;

  let headcountDays = 0, gongsu = 0, labor = 0, fee = 0, equip = 0;
  const perW = new Map();
  const perE = new Map();
  for (const log of conf) {
    for (const w of logWorkersOf(log.id)) {
      const q = Number(w.work_qty) || 0;
      if (!(q > 0)) continue;
      const p = workerFee(w);
      headcountDays += 1; gongsu += q; labor += p.gross; fee += p.fee;
      const k = w.worker_id || ('name:' + w.name);
      const r = perW.get(k) || { name: w.name, job: w.job || '', org: w.org || w.pay_type, pay_type: w.pay_type, days: new Set(), gongsu: 0, gross: 0, fee: 0 };
      r.days.add(log.log_date); r.gongsu += q; r.gross += p.gross; r.fee += p.fee;
      perW.set(k, r);
    }
    for (const e of logEquipmentOf(log.id)) {
      if (e.monthly) continue;
      const amt = Number(e.amount) || 0;
      equip += amt;
      const k = e.equipment_id || ('name:' + e.name);
      const r = perE.get(k) || { name: e.name, vendor: e.vendor || '', days: new Set(), amount: 0 };
      r.days.add(log.log_date); r.amount += amt;
      perE.set(k, r);
    }
  }

  const label = S.labor.site ? siteName(S.labor.site) : '전체 현장';
  const filt = el('div', { class: 'expfbar', id: 'lb-filters' },
    el('label', null, '현장', el('select', { id: 'lb-site', onchange: e => { S.labor.site = e.target.value; render(); } },
      el('option', { value: '' }, '전체 현장'), sites.map(s => el('option', { value: s.id, selected: s.id === S.labor.site }, s.name)))),
    el('label', null, '월', el('input', { id: 'lb-month', type: 'month', value: S.labor.month, onchange: e => { if (e.target.value) { S.labor.month = e.target.value; render(); } } })),
    el('span', { class: 'ksub' }, '본사가 확정한 출역·작업일보 기준 · 확인 대기·수정 요청 건은 집계에서 제외'));
  const stats = el('div', { class: 'stats', id: 'lb-stats', style: 'margin-top:10px' },
    stat('확정 작업일보', [String(conf.length), el('small', null, '일')]),
    stat('연인원', [String(headcountDays), el('small', null, '명')]),
    stat('총공수', [fg(gongsu), el('small', null, '공수')]),
    stat('노무비 합계', [num(labor), el('small', null, '원')]),
    stat('사무소 수수료', [num(fee), el('small', null, '원')]),
    stat('장비비 합계', [num(equip), el('small', null, '원')]));
  const note = notConf ? el('div', { class: 'note warn', id: 'lb-note', style: 'margin-top:8px' }, '확인 대기·수정 요청 작업일보 ' + notConf + '건은 아직 집계에 들어가지 않았습니다. [확인·마감] 탭에서 확정하면 바로 반영됩니다.') : null;

  const wrows = sortBy([...perW.values()], r => r.name);
  const c1 = el('section', { class: 'card', id: 'lb-worker' },
    secHead(1, '노무비 · 장비 집계', label + ' · ' + mlabel(S.labor.month) + ' — 확정된 작업일보 기준', el('span', { class: 'chip or' }, wrows.length + '명')),
    filt, stats, note,
    wrows.length
      ? el('div', { class: 'scroll', style: 'margin-top:10px' },
        el('table', { class: 'tbl', id: 'lb-worker-table' },
          el('thead', null, el('tr', null, ['성명', '직종', '소속', '구분', '출역일', '공수', '노무비', '수수료', '실지급'].map((h, i) => el('th', { class: i >= 4 ? 'n' : null }, h)))),
          el('tbody', null, wrows.map(r => el('tr', null,
            el('td', null, el('b', null, r.name)), el('td', null, r.job || '—'), el('td', null, r.org || '—'), el('td', null, r.pay_type),
            el('td', { class: 'n' }, r.days.size + '일'), el('td', { class: 'n' }, fg(r.gongsu)), el('td', { class: 'n' }, num(r.gross)), el('td', { class: 'n' }, num(r.fee)), el('td', { class: 'n' }, el('b', null, num(r.gross - r.fee))))))))
      : el('div', { class: 'empty', style: 'margin-top:8px' }, '이 달 확정된 출역이 없습니다.'));

  const erows = sortBy([...perE.values()], r => r.name);
  const c2 = el('section', { class: 'card', id: 'lb-equip' },
    secHead(2, mlabel(S.labor.month) + ' 장비별 집계', '확정된 작업일보 기준 · 월대 장비는 제외 (월대는 월 임대료 일할)', el('span', { class: 'ksub' }, erows.length + '대')),
    erows.length
      ? el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { class: 'tbl', id: 'lb-equip-table' },
        el('thead', null, el('tr', null, el('th', null, '장비'), el('th', null, '업체'), el('th', { class: 'n' }, '투입일'), el('th', { class: 'n' }, '금액 (부가세 별도)'))),
        el('tbody', null, erows.map(r => el('tr', null, el('td', null, el('b', null, r.name)), el('td', null, r.vendor || '—'), el('td', { class: 'n' }, r.days.size + '일'), el('td', { class: 'n' }, num(r.amount)))))))
      : el('div', { class: 'empty', style: 'margin-top:8px' }, '이 달 확정된 장비 사용이 없습니다.'));
  wrap.append(c1, c2);

  // 월별 근로계약서 (근로기준법 §17·§48·§55·§56·§60) — 테스트본 기능 유지: 상단 진입 필터(현장·계약 월) + 서명·사본 교부 목록(reg-labor)
  const ce = laborContractsEntry();
  if (ce) wrap.append(ce);
  const cc = contractsSection(3);   // 서류>노무비·장비 집계 시트에서는 1·2 뒤의 3번째 카드로 번호를 잇는다
  if (cc) wrap.append(cc);

  return wrap;
}
