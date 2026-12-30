// 노무비·장비 집계 탭 — 본사 확정분 기준 월별 집계
import { S } from '../state.js?v=20261231-1';
import { el, col, stat, table, td, today, won, num, fg, mlabel, sortBy } from '../util.js?v=20261231-1';
import { mySites, logWorkersOf, logEquipmentOf, workerFee } from '../derive.js?v=20261231-1';
import { render } from '../shell.js?v=20261231-1';
import { laborContractsEntry, contractsSection } from './contracts.js?v=20261231-1';

export function viewLabor() {
  const wrap = col();
  const sites = mySites();
  if (!S.labor.month) S.labor.month = today().slice(0, 7);
  if (S.labor.site && !sites.some(s => s.id === S.labor.site)) S.labor.site = '';

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' },
      el('h1', { text: '노무비·장비 집계' }),
      el('div', { class: 'sub', text: '본사가 확정한 출역·작업일보를 기준으로 월별 노무비와 장비비를 집계합니다. 확인 대기·수정 요청 건은 집계에서 제외됩니다.' })),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'lb-site', onchange: e => { S.labor.site = e.target.value; render(); } },
        el('option', { value: '' }, '전체 현장'),
        sites.map(s => el('option', { value: s.id, selected: s.id === S.labor.site }, s.name)))),
    el('label', { class: 'f', style: 'flex:0 1 220px; max-width:100%' }, '월',
      el('input', { id: 'lb-month', type: 'month', value: S.labor.month, onchange: e => { if (e.target.value) { S.labor.month = e.target.value; render(); } } }))));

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

  wrap.append(el('div', { class: 'stats' },
    stat('확정 작업일보', conf.length + '일'),
    stat('연인원', headcountDays + '명'),
    stat('총공수', fg(gongsu)),
    stat('노무비 합계', won(labor)),
    stat('사무소 수수료', won(fee)),
    stat('장비비 합계', won(equip))));
  if (notConf) wrap.append(el('div', { class: 'note warn' }, '확인 대기·수정 요청 작업일보 ' + notConf + '건은 아직 집계에 들어가지 않았습니다. [확인·마감] 탭에서 확정하면 바로 반영됩니다.'));

  const wrows = sortBy([...perW.values()], r => r.name);
  const c1 = el('section', { class: 'card flat' },
    el('div', { class: 'hd' },
      el('h2', { style: 'margin:0' }, mlabel(S.labor.month) + ' 근로자별 노무비'),
      el('div', { class: 'sub' }, '확정된 작업일보 기준 · 금액 = 공수 × 일당 (수수료 차감 전)')));
  if (!wrows.length) c1.append(el('div', { class: 'empty' }, '이 달 확정된 출역이 없습니다.'));
  else c1.append(table(['성명', '직종', '소속', '구분', '출역일', '공수', '노무비', '수수료', '실지급'],
    wrows.map(r => el('tr', null,
      td(r.name), td(r.job || '—'), td(r.org || '—'), td(r.pay_type),
      td(r.days.size + '일', 'n'), td(fg(r.gongsu), 'n'), td(num(r.gross), 'n'), td(num(r.fee), 'n'), td(num(r.gross - r.fee), 'n'))),
    null, [4, 5, 6, 7, 8]));
  wrap.append(c1);

  const erows = sortBy([...perE.values()], r => r.name);
  const c2 = el('section', { class: 'card flat' },
    el('div', { class: 'hd' },
      el('h2', { style: 'margin:0' }, mlabel(S.labor.month) + ' 장비별 집계'),
      el('div', { class: 'sub' }, '확정된 작업일보 기준 · 월대 장비는 제외')));
  if (!erows.length) c2.append(el('div', { class: 'empty' }, '이 달 확정된 장비 사용이 없습니다.'));
  else c2.append(table(['장비', '업체', '투입일', '금액 (부가세 별도)'],
    erows.map(r => el('tr', null, td(r.name), td(r.vendor || '—'), td(r.days.size + '일', 'n'), td(num(r.amount), 'n'))),
    null, [2, 3]));
  wrap.append(c2);

  // 월별 근로계약서 (근로기준법 §17·§48·§55·§56·§60) — 상단 진입 카드(현장+월 · 불러오기/신규 등록·계약) + 서명·사본 교부 목록
  const ce = laborContractsEntry();
  if (ce) wrap.append(ce);
  const cc = contractsSection();
  if (cc) wrap.append(cc);

  return wrap;
}
