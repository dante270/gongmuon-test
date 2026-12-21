// 출역·작업일보 탭 — 현장소장 작성(실제 Supabase DB·Storage), 본사는 보기만
import { S } from '../state.js';
import { saveDailyLog, uploadReceiptAndInsert, deleteReceipt } from '../data.js';
import { $, el, col, stat, table, td, chips, dlabel, dshort, today, won, num, fg, unc, moneyInput, flash } from '../util.js';
import { isHQ, mySites, siteById, workerById, equipmentById, logBySiteDate, logWorkersOf, logEquipmentOf, receiptsOfLog, memberByUserId, who, wbsOf, calcProg, planPct, lastWp, wpSave } from '../derive.js';
import { LOG_STATUS, EXP_CATS, EXP_PAYS } from '../config.js';
import { signedFile } from './media.js';
import { render, ensureInputSite, reloadNow } from '../shell.js';

const blankDraft = () => ({ is_off: false, weather: '맑음', work: '', note: '', workers: [], equipment: [], wp: {} });

function loadDraftFromLog(log) {
  if (!log) { S.input.draft = blankDraft(); S.input.draftFor = 'new'; S.input.dirty = false; return; }
  S.input.draft = {
    is_off: !!log.is_off,
    weather: log.weather || '맑음',
    work: log.work || '',
    note: log.note || '',
    wp: log.wp && typeof log.wp === 'object' ? { ...log.wp } : {},
    workers: logWorkersOf(log.id).map(w => ({
      worker_id: w.worker_id, name: w.name, job: w.job || '', org: w.org || '', pay_type: w.pay_type || '직영',
      work_qty: Number(w.work_qty) || 0, is_overtime: !!w.is_overtime, is_night: !!w.is_night, is_manual: !!w.is_manual,
      wage: Number(w.wage) || 0, base_wage: Number(w.base_wage) || 0, fee_rate: Number(w.fee_rate) || 0,
    })),
    equipment: logEquipmentOf(log.id).map(e => ({
      equipment_id: e.equipment_id, name: e.name, kind: e.kind || '', reg_no: e.reg_no || '', vendor: e.vendor || '',
      monthly: !!e.monthly, amount: Number(e.amount) || 0, base_amount: Number(e.base_amount) || 0,
      work: e.work || '', time_text: e.time_text || '', memo: e.memo || '',
    })),
  };
  S.input.draftFor = log.id + ':' + (log.updated_at || '');
  S.input.dirty = false;
}

function mkWorkerLine(w) {
  return {
    worker_id: w.id, name: w.name, job: w.job || '', org: w.org || (w.pay_type === '직영' ? '직영' : ''),
    pay_type: w.pay_type || '직영', work_qty: 1, is_overtime: false, is_night: false, is_manual: false,
    wage: Number(w.wage) || 0, base_wage: Number(w.wage) || 0, fee_rate: w.pay_type === '사무소' ? 0.1 : 0,
  };
}

function mkEquipLine(q) {
  return {
    equipment_id: q.id, name: (q.kind || '장비') + (q.spec ? ' ' + q.spec : ''), kind: q.kind || '', reg_no: q.reg_no || '', vendor: q.vendor || '',
    monthly: !!q.monthly, amount: q.monthly ? 0 : (Number(q.day_rate) || 0),
    base_amount: q.monthly ? (Number(q.month_rate) || 0) : (Number(q.day_rate) || 0),
    work: '', time_text: '08:00~17:00', memo: '',
  };
}

function lockMessage(site, log, date) {
  if (site.status === '준공') return ['bad', '준공된 현장입니다. 출역·작업일보를 새로 쓸 수 없습니다.'];
  if (isHQ()) return ['info', '본사는 보기만 합니다. 현장소장이 작성한 내용이며, 고칠 내용이 있으면 [확인] 탭에서 수정 요청을 보내 주세요.'];
  if (log && log.status === 'confirmed') return ['ok', '본사가 확정한 날입니다. 확정된 작업일보는 수정할 수 없습니다.'];
  if (date > today()) return ['warn', '아직 오지 않은 날은 쓸 수 없습니다.'];
  return null;
}

export function viewInput() {
  ensureInputSite();
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' },
    isHQ() ? '등록된 현장이 없습니다. [명부·현장 관리]에서 현장을 먼저 등록하세요.'
      : '권한이 부여된 현장이 없습니다. 본사가 [명부·현장 관리 > 현장·소장]에서 소장을 배정하면 여기에 나타납니다.');

  const site = siteById(S.input.site);
  const date = S.input.date || today();
  const log = logBySiteDate(S.input.site, date);
  const key = log ? log.id + ':' + (log.updated_at || '') : 'new';
  if (!S.input.draft || (!S.input.dirty && S.input.draftFor !== key)) loadDraftFromLog(log);
  const draft = S.input.draft;
  const lock = lockMessage(site, log, date);
  const locked = !!lock;
  const wrap = col();

  const statusNode = log
    ? el('span', null, dlabel(log.log_date) + ' · ', el('span', { class: 'pill ' + log.status }, LOG_STATUS[log.status] || log.status),
      memberByUserId(log.submitted_by) ? ' · 입력 ' + memberByUserId(log.submitted_by).name : '',
      log.return_memo ? el('span', { style: 'margin-left:8px;color:var(--bad);font-weight:700' }, '본사 메모: ' + log.return_memo) : null)
    : el('span', null, dlabel(date) + ' · ', el('span', { class: 'pill none' }, '아직 저장 안 함'));

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%' },
      el('h1', { text: isHQ() ? '출역·작업일보 (보기)' : '출역·작업일보' }),
      el('div', { class: 'sub' }, statusNode)),
    el('label', { class: 'f' }, '현장',
      el('select', { id: 'in-site', onchange: e => { S.input.site = e.target.value; S.input.draft = null; S.input.dirty = false; S.input.showW = false; S.input.showE = false; render(); } },
        sites.map(s => el('option', { value: s.id, selected: s.id === S.input.site }, s.name + (s.status !== '진행' ? ' (' + s.status + ')' : ''))))),
    el('label', { class: 'f' }, '날짜',
      el('input', { id: 'in-date', type: 'date', value: date, max: today(), onchange: e => { if (e.target.value) { S.input.date = e.target.value; S.input.draft = null; S.input.dirty = false; render(); } } }))));

  if (locked) wrap.append(el('div', { class: 'note ' + (lock[0] === 'info' ? 'warn' : lock[0]) }, lock[1]));
  else if (log && log.status === 'returned') wrap.append(el('div', { class: 'note warn' }, '본사 수정 요청: ' + (log.return_memo || '내용을 확인해 주세요.') + ' · 고친 뒤 다시 저장하세요.'));

  const t = draft.workers.reduce((acc, w) => { const g = Number(w.work_qty) || 0; acc.head += g > 0 ? 1 : 0; acc.g += g; acc.amt += g * (Number(w.wage) || 0); return acc; }, { head: 0, g: 0, amt: 0 });
  const eqAmt = draft.equipment.reduce((s, e) => s + (e.monthly ? 0 : Number(e.amount) || 0), 0);
  wrap.append(el('div', { class: 'stats' },
    stat('출역', t.head + '명'),
    stat('공수', fg(t.g)),
    stat('노무비', won(t.amt)),
    stat('장비비 (부가세 별도)', won(eqAmt)),
    stat('저장 상태', locked ? '수정 불가' : (S.input.dirty ? '저장 전' : (log ? '저장됨' : '아직 저장 안 함')))));

  /* ---------- 근로자 공수 ---------- */
  const selectedWids = new Set(draft.workers.map(w => w.worker_id).filter(Boolean));
  const workerOptions = S.data.workers.filter(w => w.active !== false && !selectedWids.has(w.id));
  const wSel = el('select', { id: 'in-worker-select' },
    el('option', { value: '' }, workerOptions.length ? '근로자를 선택하세요' : '명부에 추가할 근로자가 없습니다'),
    workerOptions.map(w => el('option', { value: w.id }, w.name + ' · ' + (w.job || '직종') + ' · ' + w.pay_type + (w.org && w.org !== '직영' ? ' ' + w.org : '') + ' · 일당 ' + num(w.wage) + '원')));
  const wAdd = el('button', { type: 'button', class: 'btn pri', id: 'in-worker-add', disabled: locked, onclick: () => {
    const id = wSel.value;
    if (!id) { flash('추가할 근로자를 선택해 주세요.', 'warn'); return; }
    const w = workerById(id);
    if (!w) return;
    draft.workers.push(mkWorkerLine(w));
    S.input.dirty = true;
    render();
  } }, '+ 근로자 추가');

  const wCard = el('section', { class: 'card' },
    el('div', { class: 'row between' }, el('h2', { text: '근로자 공수', style: 'margin:0' }), el('span', { class: 'sub' }, '기본 1.0공수 · 야근 1.5 · 철야 2.0 · 직접 입력 가능')),
    el('div', { class: 'row' }, el('label', { class: 'f', style: 'flex:3 1 260px' }, '본사 근로자 명부에서 추가', wSel), wAdd),
    el('div', { id: 'in-wlist' }));
  const wlist = wCard.querySelector('#in-wlist');
  if (!draft.workers.length) wlist.append(el('div', { class: 'empty' }, '아직 추가한 근로자가 없습니다. 위에서 근로자를 골라 [+ 근로자 추가]를 누르세요.'));
  draft.workers.forEach((w, i) => {
    const qty = el('input', { type: 'number', class: 'gin', step: '0.5', min: '0.1', max: '3', value: fg(w.work_qty), disabled: locked, 'aria-label': w.name + ' 공수', onchange: ev => {
      const v = Math.round(Number(ev.target.value) * 100) / 100;
      if (!(v > 0 && v <= 3)) { flash('공수는 0보다 크고 3 이하로 적어 주세요.', 'warn'); ev.target.value = fg(w.work_qty); return; }
      w.work_qty = v; w.is_overtime = false; w.is_night = false; w.is_manual = v !== 1; S.input.dirty = true; render();
    } });
    const wage = moneyInput({ class: 'win', value: num(w.wage), disabled: locked, 'aria-label': w.name + ' 오늘 일당', onchange: ev => {
      const v = unc(ev.target.value); if (!v) { ev.target.value = num(w.wage); return; }
      w.wage = v; S.input.dirty = true; render();
    } });
    const tog = (k, label) => el('button', { type: 'button', class: 'tg', 'aria-pressed': String(!!w[k]), disabled: locked, 'aria-label': w.name + ' ' + label, onclick: () => {
      const on = !w[k];
      w.is_overtime = false; w.is_night = false;
      w[k] = on;
      w.is_manual = false;
      w.work_qty = k === 'is_overtime' ? (on ? 1.5 : 1) : (on ? 2.0 : 1);
      S.input.dirty = true; render();
    } }, label + ' ' + (k === 'is_overtime' ? '1.5' : '2.0'));
    const gross = (Number(w.work_qty) || 0) * (Number(w.wage) || 0);
    wlist.append(el('div', { class: 'w', 'data-worker-id': w.worker_id || ('line' + i) },
      el('div', { class: 'who' },
        el('div', { class: 'nm' }, w.name, ' ', chips([[w.pay_type === '사무소' ? 'warn' : '', w.pay_type], [w.is_night ? 'or' : '', w.is_night ? '철야' : w.is_overtime ? '야근' : w.is_manual ? '직접 입력' : '']])),
        el('div', { class: 'jb' }, [w.job, w.org || w.pay_type, fg(w.work_qty) + '공수', '지급 ' + won(gross * (w.pay_type === '사무소' ? (1 - (Number(w.fee_rate) || 0)) : 1))].filter(Boolean).join(' · '))),
      el('div', { class: 'ctl' },
        tog('is_overtime', '야근'), tog('is_night', '철야'),
        el('label', { class: 'mini' }, '공수', qty),
        el('label', { class: 'mini' }, '오늘 일당', wage),
        el('button', { type: 'button', class: 'btn sm bad', disabled: locked, 'aria-label': w.name + ' 빼기', onclick: () => { draft.workers.splice(i, 1); S.input.dirty = true; render(); } }, '빼기'))));
  });
  wrap.append(wCard);

  /* ---------- 장비 사용 ---------- */
  const selectedEids = new Set(draft.equipment.map(e => e.equipment_id).filter(Boolean));
  const eqOptions = S.data.equipment.filter(q => q.active !== false && !selectedEids.has(q.id));
  const eSel = el('select', { id: 'in-equip-select' },
    el('option', { value: '' }, eqOptions.length ? '장비를 선택하세요' : '명부에 추가할 장비가 없습니다'),
    eqOptions.map(q => el('option', { value: q.id }, (q.kind || '장비') + (q.spec ? ' ' + q.spec : '') + ' · ' + (q.reg_no || '차량번호 없음') + ' · ' + (q.vendor || '업체') + ' · ' + (q.monthly ? '월대 ' + num(q.month_rate) : '1일 ' + num(q.day_rate)) + '원')));
  const eAdd = el('button', { type: 'button', class: 'btn pri', id: 'in-equip-add', disabled: locked, onclick: () => {
    const id = eSel.value;
    if (!id) { flash('추가할 장비를 선택해 주세요.', 'warn'); return; }
    const q = equipmentById(id);
    if (!q) return;
    draft.equipment.push(mkEquipLine(q));
    S.input.dirty = true;
    render();
  } }, '+ 장비 추가');

  const eCard = el('section', { class: 'card' },
    el('div', { class: 'row between' }, el('h2', { text: '장비 사용', style: 'margin:0' }), el('span', { class: 'sub' }, '1일 임대료가 기본으로 들어가고, 그날 금액이 다르면 직접 고칩니다. (부가세 별도)')),
    el('div', { class: 'row' }, el('label', { class: 'f', style: 'flex:3 1 260px' }, '장비 명부에서 추가', eSel), eAdd),
    el('div', { id: 'in-elist' }));
  const elist = eCard.querySelector('#in-elist');
  if (!draft.equipment.length) elist.append(el('div', { class: 'empty' }, '오늘 사용한 장비가 없습니다. 위에서 장비를 골라 [+ 장비 추가]를 누르세요.'));
  draft.equipment.forEach((e, i) => {
    const amt = e.monthly ? null : moneyInput({ class: 'win', value: num(e.amount), disabled: locked, 'aria-label': e.name + ' 오늘 금액', onchange: ev => { e.amount = unc(ev.target.value); S.input.dirty = true; render(); } });
    const work = el('input', { class: 'tin', value: e.work || '', placeholder: '작업내용', disabled: locked, 'aria-label': e.name + ' 작업내용', oninput: ev => { e.work = ev.target.value; S.input.dirty = true; } });
    const time = el('input', { style: 'width:130px', value: e.time_text || '', placeholder: '08:00~17:00', disabled: locked, 'aria-label': e.name + ' 작업시간', oninput: ev => { e.time_text = ev.target.value; S.input.dirty = true; } });
    elist.append(el('div', { class: 'w', 'data-equipment-id': e.equipment_id || ('line' + i) },
      el('div', { class: 'who' },
        el('div', { class: 'nm' }, e.name, ' ', chips([[e.monthly ? 'warn' : '', e.monthly ? '월대' : '']])),
        el('div', { class: 'jb' }, [e.reg_no, e.vendor, e.monthly ? '월대 계약 (월 정산)' : '기본 1일 ' + won(e.base_amount) + (Number(e.amount) !== Number(e.base_amount) ? ' → 오늘 ' + won(e.amount) : '')].filter(Boolean).join(' · '))),
      el('div', { class: 'ctl' },
        e.monthly ? null : el('label', { class: 'mini' }, '오늘 금액 (부가세 별도)', amt),
        el('label', { class: 'mini' }, '작업내용', work),
        el('label', { class: 'mini' }, '작업시간', time),
        el('button', { type: 'button', class: 'btn sm bad', disabled: locked, 'aria-label': e.name + ' 빼기', onclick: () => { draft.equipment.splice(i, 1); S.input.dirty = true; render(); } }, '빼기'))));
  });
  wrap.append(eCard);

  /* ---------- 작업일보 ---------- */
  const weather = el('select', { id: 'in-weather', disabled: locked, onchange: ev => { draft.weather = ev.target.value; S.input.dirty = true; } },
    ['맑음', '흐림', '비', '눈'].map(w => el('option', { value: w, selected: draft.weather === w }, w)));
  const off = el('input', { id: 'in-off', type: 'checkbox', checked: draft.is_off, disabled: locked, onchange: ev => { draft.is_off = ev.target.checked; S.input.dirty = true; render(); } });
  const work = el('textarea', { id: 'in-work', disabled: locked, placeholder: '예) 2층 슬래브 거푸집 설치, 철근 배근 60%', oninput: ev => { draft.work = ev.target.value; S.input.dirty = true; } });
  work.value = draft.work || '';
  const note = el('textarea', { id: 'in-note', disabled: locked, placeholder: '예) 연결부 터파기 중 우수관 노출', oninput: ev => { draft.note = ev.target.value; S.input.dirty = true; } });
  note.value = draft.note || '';
  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'in-save', style: 'flex:1;min-height:52px;font-size:16.5px', disabled: locked, onclick: onSave }, '저장');
  const wpFilled = () => Object.values(draft.wp || {}).some(v => v !== '' && v != null);
  const hasCore = () => draft.workers.length > 0 || draft.equipment.length > 0 || !!(draft.work || '').trim() || !!(draft.note || '').trim();
  function syncSaveBtn() {
    if (locked) { saveBtn.disabled = true; saveBtn.textContent = '입력 불가'; return; }
    const core = hasCore(), wpT = wpFilled();
    saveBtn.disabled = !draft.is_off && !core && !wpT;
    saveBtn.textContent = (!draft.is_off && !core && wpT)
      ? (log ? '공정률 다시 저장' : '공정률만 저장')
      : (log ? '다시 저장' : '저장') + ' (' + draft.workers.length + '명 · ' + fg(t.g) + '공수 · 장비 ' + draft.equipment.length + '대)';
  }
  work.addEventListener('input', syncSaveBtn);
  note.addEventListener('input', syncSaveBtn);
  syncSaveBtn();

  wrap.append(el('section', { class: 'card' },
    el('h2', { text: '작업일보' }),
    el('div', { class: 'row' },
      el('label', { class: 'f', style: 'flex:0 1 160px' }, '날씨', weather),
      el('label', { class: 'ck', style: 'flex:0 1 180px' }, off, '휴무일 (작업 없음)')),
    el('label', { class: 'f', style: 'margin-top:10px' }, '오늘 작업', work),
    el('label', { class: 'f', style: 'margin-top:10px' }, '특이사항', note)));

  /* ---------- 공정률 체크 (주 1회): 공종별 진척 % → 비중을 곱해 전체 실적 공정률 자동 계산 (2026-12-21 이식) ---------- */
  {
    const st0 = site || {}, wl = wbsOf(st0), pw = lastWp(S.input.site, date), plan0 = planPct(st0, date);
    draft.wp = draft.wp || {};
    const wpVal = n => (draft.wp[n] != null && draft.wp[n] !== '' ? String(draft.wp[n]) : pw && pw.wp[n] != null ? String(pw.wp[n]) : '');
    const progOut = el('b', { class: 'wp-tot' }), gapOut = el('span', { class: 'chip' });
    const wpUpd = () => {
      const m = {}; for (const x of wl) m[x.n] = +wpVal(x.n) || 0;
      const p = calcProg(st0, m); progOut.textContent = p + '%';
      if (plan0 != null) {
        const g = Math.round(plan0 - p);
        gapOut.textContent = g >= 10 ? g + '%p 지연' : g >= 5 ? g + '%p 늦음' : g <= -5 ? (-g) + '%p 앞섬' : '계획대로';
        gapOut.className = 'chip ' + (g >= 10 ? 'bad' : g >= 5 ? 'warn' : 'ok');
      }
    };
    const rows = wl.map(x => {
      const bar = el('i', { style: 'width:' + Math.min(100, +wpVal(x.n) || 0) + '%' });
      const i = el('input', { class: 'wp-in', type: 'number', min: '0', max: '100', step: '5', inputmode: 'numeric', placeholder: '0', disabled: locked || null, 'aria-label': x.n + ' 진척 (%)',
        oninput: e => { draft.wp[x.n] = e.target.value; S.input.dirty = true; bar.style.width = Math.min(100, Math.max(0, +e.target.value || 0)) + '%'; wpUpd(); syncSaveBtn(); } });
      i.value = wpVal(x.n);
      return el('div', { class: 'wp-r' }, el('div', { class: 'wp-n' }, el('b', null, x.n), el('span', null, '비중 ' + x.w + '%')), el('div', { class: 'wp-bar' }, bar), el('label', { class: 'wp-i' }, i, el('span', null, '%')));
    });
    wpUpd();
    wrap.append(el('section', { class: 'card', id: 'in-wp-card' },
      el('div', { class: 'row between', style: 'gap:8px' }, el('h2', { style: 'margin:0' }, '공정률 체크 (주 1회)'),
        el('div', { class: 'wp-sum' }, el('span', null, '실적 '), progOut, plan0 != null ? el('span', null, ' / 계획 ' + Math.round(plan0) + '%') : null, plan0 != null ? gapOut : null)),
      el('div', { class: 'sub', style: 'margin:4px 0 12px' }, '공종별로 끝난 정도(%)만 적으면 본사가 정한 비중을 곱해 전체 공정률이 자동 계산됩니다.' + (pw ? ' 지난 체크(' + dshort(pw.date) + ') 값이 미리 채워져 있습니다.' : ' 계획은 착공~준공 표준 S커브 기준입니다.')),
      el('div', { class: 'wp-g' }, rows)));
  }
  if (!locked) wrap.append(el('div', { class: 'sticky' }, saveBtn));

  /* ---------- 현장 경비 (영수증 첨부 → Storage) ---------- */
  const rs = log ? receiptsOfLog(log.id) : [];
  const recCard = el('section', { class: 'card' });
  recCard.append(el('div', { class: 'row between' }, el('h2', { text: '현장 경비 사용 (영수증 첨부)', style: 'margin:0' }),
    el('span', { class: 'sub' }, rs.length ? rs.length + '건 · ' + won(rs.reduce((s, r) => s + (Number(r.amount) || 0), 0)) : '')));
  recCard.append(el('div', { class: 'sub' }, '식대·소모품·유류처럼 현장에서 쓴 돈을 영수증 사진과 함께 남깁니다. 파일은 비공개 Storage(receipts 버킷, {company_id}/{site_id}/…)에 업로드되고, 본사가 Signed URL로 미리보기를 확인한 뒤 확정·반려합니다.'));
  if (!log) {
    recCard.append(el('div', { class: 'empty' }, '작업일보를 먼저 저장하면 그날의 현장 경비(영수증)를 등록할 수 있습니다.'));
  } else {
    if (!rs.length) recCard.append(el('div', { class: 'empty' }, '이 날 등록한 현장 경비가 없습니다.'));
    rs.forEach(r => {
      const st = r.status === 'ok' ? 'ok' : r.status === 'rej' ? 'bad' : 'warn';
      const label = r.status === 'ok' ? '본사 확정' : r.status === 'rej' ? '반려' : '본사 확인 대기';
      const canDel = !locked && (r.status === 'pending' || r.status === 'rej');
      recCard.append(el('div', { class: 'w', style: 'padding:8px 0', 'data-receipt-id': r.id },
        el('div', { class: 'who' },
          el('div', { class: 'nm' }, r.cat + ' · ' + won(r.amount) + ' ', el('span', { class: 'chip ' + st }, label)),
          el('div', { class: 'jb' }, [r.pay, r.memo, r.receipt_name || '영수증 없음', r.status === 'rej' && r.hq_memo ? '반려 사유: ' + r.hq_memo : ''].filter(Boolean).join(' · '))),
        el('div', { class: 'row', style: 'gap:8px;align-items:center' },
          r.receipt_path ? signedFile('receipts', r.receipt_path, r.receipt_name || '영수증', 56) : el('span', { class: 'chip warn' }, '영수증 없음'),
          canDel ? el('button', { type: 'button', class: 'btn sm bad', onclick: async () => {
            if (!window.confirm('이 경비 영수증을 지울까요?')) return;
            const res = await deleteReceipt(r);
            if (!res.ok) flash(res.message, 'bad'); else flash('경비를 지웠습니다.');
            await reloadNow();
          } }, '빼기') : null)));
    });

    if (!locked) {
      const cat = el('select', { id: 'in-rec-cat' }, EXP_CATS.map(c => el('option', { value: c }, c)));
      const amt = moneyInput({ id: 'in-rec-amt', placeholder: '예: 84,000' });
      const pay = el('select', { id: 'in-rec-pay' }, EXP_PAYS.map(p => el('option', { value: p }, p)));
      const memo = el('input', { id: 'in-rec-memo', placeholder: '예: 형틀목공 5명 중식' });
      const file = el('input', { id: 'in-rec-file', type: 'file', accept: 'image/*,application/pdf' });
      const addBtn = el('button', { type: 'button', class: 'btn dark', id: 'in-rec-add', onclick: async () => {
        const v = unc(amt.value);
        if (!v) { flash('경비 금액을 적어 주세요.', 'warn'); amt.focus(); return; }
        const f = file.files && file.files[0];
        if (!f) { flash('영수증 사진(또는 PDF)을 첨부해 주세요.', 'warn'); file.focus(); return; }
        addBtn.disabled = true; addBtn.textContent = '업로드 중…';
        const res = await uploadReceiptAndInsert({
          companyId: S.company.id, siteId: S.input.site, logId: log.id, date: log.log_date,
          cat: cat.value, amount: v, pay: pay.value, memo: memo.value.trim(), file: f,
        });
        if (!res.ok) { flash(res.message, 'bad'); addBtn.disabled = false; addBtn.textContent = '영수증 등록'; return; }
        flash(cat.value + ' ' + won(v) + ' 영수증을 Storage에 업로드하고 경비로 등록했습니다.');
        await reloadNow();
      } }, '영수증 등록');
      recCard.append(el('div', { class: 'panel', style: 'margin-top:10px' },
        el('h3', { style: 'margin:0 0 6px' }, '+ 현장 경비 추가'),
        el('div', { class: 'row' },
          el('label', { class: 'f' }, '항목', cat), el('label', { class: 'f' }, '금액 (원)', amt),
          el('label', { class: 'f' }, '결제구분', pay), el('label', { class: 'f', style: 'flex:2 1 220px' }, '내용', memo)),
        el('div', { class: 'row', style: 'align-items:end;margin-top:8px' },
          el('label', { class: 'f', style: 'flex:3 1 260px' }, '영수증 사진/PDF (비공개 Storage 업로드)', file), addBtn),
        el('div', { class: 'sub', style: 'margin-top:6px' }, '업로드 경로: receipts/' + S.company.id + '/' + S.input.site + '/' + log.log_date + '/파일명')));
    } else if (isHQ()) {
      recCard.append(el('div', { class: 'sub', style: 'margin-top:8px' }, '본사는 [확인] 탭에서 영수증을 확인하고 경비를 확정·반려합니다.'));
    }
  }
  wrap.append(recCard);
  return wrap;
}

async function onSave() {
  const draft = S.input.draft;
  if (!draft) return;
  const payloadDraft = draft.is_off ? { ...draft, workers: [], equipment: [] } : draft;
  const wpT = Object.values(draft.wp || {}).some(v => v !== '' && v != null);
  const core = payloadDraft.workers.length || payloadDraft.equipment.length || (payloadDraft.work || '').trim() || (payloadDraft.note || '').trim();
  if (!payloadDraft.is_off && !core && !wpT) {
    flash('출역·장비·작업 내용이 비어 있습니다. 공정률(공종별 진척 %)만 적어 저장하거나, 휴무라면 [휴무일]을 체크하고 저장하세요.', 'warn');
    return;
  }
  const log = logBySiteDate(S.input.site, S.input.date);
  const site = siteById(S.input.site) || {};
  const saved = wpSave(site, S.input.site, S.input.date, draft.wp, log);
  const btn = $('in-save');
  if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
  const res = await saveDailyLog({
    siteId: S.input.site, date: S.input.date, draft: payloadDraft, existingLog: log,
    companyId: S.company.id, actorName: who(), wp: saved.wp, prog: saved.prog,
  });
  if (!res.ok) {
    flash(res.message || '저장하지 못했습니다.', 'bad');
    if (btn) { btn.disabled = false; }
    render();
    return;
  }
  flash('저장했습니다. 본사 확인 후 확정됩니다.');
  S.input.dirty = false;
  S.input.draft = null;
  await reloadNow();
}
