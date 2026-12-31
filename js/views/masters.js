// 명부·현장 관리 탭 — 현장 등록(Starter 한도 안내)·소장 초대/배정·근로자/장비 명부
import { S } from '../state.js?v=20261231-8';
import { sb, errorText } from '../client.js?v=20261231-8';
import { el, col, table, td, chips, dlabel, dshort, today, won, num, fg, unc, moneyInput, flash, openModal, closeModal, addD, dayDiff } from '../util.js?v=20261231-8';
import { isHQ, isExec, allSites, mySites, siteById, siteName, memberById, managersOfSite, managerMembers, who, memberByUserId, wbsOf, siteKind, safetyManaged, siteDone, siteDoneDate, sitePeriod } from '../derive.js?v=20261231-8';
import { PLAN_LABEL, SITE_STATUS, WORKER_PAY_TYPES, WBS_TPL, ORDER_KINDS, SITE_PHASES } from '../config.js?v=20261231-8';
import { createWorker, createEquipment, updateRow, updateFinance, saveSiteBudgets } from '../data.js?v=20261231-8';
import { venIn } from './subcon.js?v=20261231-8';
import { live } from '../cost.js?v=20261231-8';
import { openEquipContractModal, openEquipContractEditor, equipContractsEntry, openNewEquipModal } from './equip_contract.js?v=20261231-8';
import { openContractModal, laborContractsEntry, contractsSection } from './contracts.js?v=20261231-8';
import { render, reloadNow } from '../shell.js?v=20261231-8';
import { secHead, periodBadge, periodBar, siteBarHTML } from './exec_common.js?v=20261231-8';

export function viewMasters() {
  if (!isHQ() && !isExec() && S.masters.sub === 'sites') S.masters.sub = 'workers';
  const wrap = col();
  wrap.append(el('div', null,
    el('h1', { text: '명부·현장 관리' }),
    el('div', { class: 'sub', text: (isHQ() || isExec())
      ? '요금제 현장 수 한도, 현장 등록, 현장소장 초대·배정, 근로자·장비 명부를 관리합니다.'
      : '본사 근로자·장비 명부를 조회하고, 배정된 현장에 새 근로자·장비를 등록할 수 있습니다.' })));

  const subs = (isHQ() || isExec())
    ? [['sites', '현장·소장'], ['workers', '근로자'], ['equipment', '장비']]
    : [['workers', '근로자'], ['equipment', '장비']];
  wrap.append(el('div', { class: 'subtabs', role: 'group', 'aria-label': '명부 구분' },
    subs.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(S.masters.sub === k), onclick: () => { S.masters.sub = k; render(); } }, t))));

  if (S.masters.sub === 'sites') wrap.append(viewSites());
  else if (S.masters.sub === 'equipment') wrap.append(viewEquipment());
  else wrap.append(viewWorkers());
  return wrap;
}

/* ===================== 공종·비중 편집기 (공정률 1단계 · 본사) ===================== */

function wbsEditor(initial) {
  const wb = (initial && initial.length ? initial : WBS_TPL.map(([n, w]) => ({ n, w }))).map(x => ({ n: x.n, w: +x.w || 0 }));
  const box = el('div', { class: 'wbs-ed' }), tot = el('b');
  const sum = () => { const s = wb.reduce((a, x) => a + (+x.w || 0), 0); tot.textContent = '합계 ' + s + '%'; tot.className = s === 100 ? 'wb-ok' : 'wb-bad'; };
  const draw = () => {
    box.replaceChildren(...wb.map((x, i) => el('div', { class: 'wbs-r' },
      el('input', { value: x.n, placeholder: '공종명', 'aria-label': '공종 ' + (i + 1) + ' 이름', oninput: e => { x.n = e.target.value; } }),
      el('label', { class: 'wp-i' }, el('input', { type: 'number', min: '0', max: '100', inputmode: 'numeric', value: String(x.w), 'aria-label': '공종 ' + (i + 1) + ' 비중 (%)', oninput: e => { x.w = +e.target.value || 0; sum(); } }), el('span', null, '%')),
      el('button', { type: 'button', class: 'btn sm', 'aria-label': '공종 ' + (i + 1) + ' 삭제', onclick: () => { wb.splice(i, 1); draw(); } }, '삭제'))),
      el('div', { class: 'row', style: 'gap:8px;align-items:center' },
        el('button', { type: 'button', class: 'btn sm', onclick: () => { wb.push({ n: '', w: 0 }); draw(); } }, '+ 공종 추가'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => { wb.splice(0, wb.length, ...WBS_TPL.map(([n, w]) => ({ n, w }))); draw(); } }, '기본 틀(건축 신축)로'), tot));
    sum();
  };
  draw();
  const get = () => {
    const wbs = wb.map(x => ({ n: String(x.n || '').trim(), w: Math.round(+x.w || 0) })).filter(x => x.n);
    if (!wbs.length || wbs.reduce((a, x) => a + x.w, 0) !== 100) return { error: '공종 비중 합계를 100%로 맞춰 주세요.' };
    if (new Set(wbs.map(x => x.n)).size !== wbs.length) return { error: '같은 이름의 공종이 있습니다.' };
    return { wbs };
  };
  return { node: box, get };
}

function openSiteWbs(s) {
  const ed = wbsEditor(wbsOf(s));
  openModal('공종·비중 설정 · ' + s.name, el('div', { class: 'col', style: 'gap:10px' },
    el('div', { class: 'sub' }, '현장 공정률 계산에 쓰는 공종과 비중입니다(합계 100%). 내역서 금액 비율로 정하세요. 공종 이름을 바꾸면 그 공종의 지난 체크값은 이어지지 않습니다.'),
    ed.node), [
    el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'),
    el('button', { type: 'button', class: 'btn pri', id: 'wbs-save', onclick: async ev => {
      const wv = ed.get(); if (wv.error) { flash(wv.error, 'warn'); return; }
      ev.target.disabled = true;
      const { data, error } = await sb.from('sites').update({ wbs: wv.wbs }).eq('id', s.id).select('id');
      ev.target.disabled = false;
      if (error) { flash('공종·비중을 저장하지 못했습니다: ' + errorText(error), 'bad'); return; }
      if (!data || !data.length) { flash('권한이 없어 저장하지 못했습니다.', 'bad'); return; }
      closeModal(); flash(s.name + ' 공종·비중을 저장했습니다.');
      await reloadNow();
    } }, '저장')]);
}

// 퇴사 등으로 접근을 막거나 다시 열기. 중지하면 다음 조회부터 회사 자료가 보이지 않는다(서버에서 차단).
function memberSwitch(m) {
  const off = m.active === false;
  return el('button', { type: 'button', class: 'btn sm ' + (off ? '' : 'bad'), 'aria-label': m.name + (off ? ' 다시 사용' : ' 사용 중지'), onclick: async ev => {
    if (!off && !confirm(m.name + ' 님의 사용을 중지할까요? 바로 회사 자료를 볼 수 없게 됩니다. 입력한 기록은 그대로 남습니다.')) return;
    ev.target.disabled = true;
    const { data, error } = await sb.from('company_members').update({ active: off }).eq('id', m.id).select('id');
    ev.target.disabled = false;
    if (error || !data.length) { flash(error ? errorText(error) : '권한이 없어 바꾸지 못했습니다.', 'bad'); return; }
    flash(m.name + (off ? ' 님이 다시 사용할 수 있습니다.' : ' 님의 사용을 중지했습니다.'));
    await reloadNow();
  } }, off ? '다시 사용' : '사용 중지');
}

/* ===================== 현장 · 소장 (본사) ===================== */

// v4.6 — 현장 정책 스위치: 발주 구분(관급/민간) · 안전관리비 정산 관리(적용/미적용) · 현장 상태(진행 중/준공 완료 + 준공일)
const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
const dow = d => DOW_KO[new Date(d + 'T00:00:00').getDay()] + '요일';

function policyBox(s) {
  const kind = siteKind(s), managed = safetyManaged(s), done = siteDone(s) || s.status === '준공';
  const patch = async (p, msg) => {
    const r = await updateRow('sites', s.id, p);
    if (!r.ok) { flash(r.message, 'bad'); return; }
    flash(msg);
    await reloadNow();
  };
  const seg = (items, cur, onPick, label) => el('div', { class: 'tgseg', role: 'group', 'aria-label': label },
    items.map(([v, t]) => el('button', { type: 'button', 'data-pol': v, 'aria-pressed': String(String(cur) === String(v)), disabled: isExec() || null, onclick: () => onPick(v) }, t)));
  const doneDateInp = el('input', { type: 'date', class: 'minp', id: 'siteDoneDate', value: siteDoneDate(s) || '', 'aria-label': s.name + ' 준공일 (실준공·사용승인일)', style: 'min-height:34px;padding:2px 8px;font-size:13px;width:auto', onchange: e => patch({ done_date: e.target.value || null }, s.name + ' 준공일을 ' + (e.target.value || '비움') + '(으)로 저장했습니다.') });
  return el('div', { class: 'policybox', id: 'site-policy', 'data-policy-site': s.id },
    el('div', { class: 'polrow' },
      el('span', { class: 'mlbl' }, '발주 구분'),
      seg(ORDER_KINDS.map(k => [k, k]), kind, k => patch({ order_kind: k, safety_manage: k === '관급' }, s.name + ' 발주 구분을 ' + k + '(으)로 바꿨습니다. ' + (k === '관급' ? '안전관리비 정산 관리 기본 적용' : '안전관리비 정산 관리 기본 미적용')), s.name + ' 발주 구분'),
      el('span', { class: 'ksub' }, '관급 → 안전관리비 정산 관리 ', el('b', null, '적용'), ' 기본 · 민간 → ', el('b', null, '미적용'), ' 기본 (필요하면 수동으로 켜고 끌 수 있습니다)')),
    el('div', { class: 'polrow' },
      el('span', { class: 'mlbl' }, '안전관리비 정산 관리'),
      seg([['1', '적용'], ['0', '미적용']], managed ? '1' : '0', v => patch({ safety_manage: v === '1' }, s.name + ' 안전관리비 정산 관리를 ' + (v === '1' ? '적용' : '미적용') + '(으)로 바꿨습니다.'), s.name + ' 안전관리비 정산 관리'),
      el('span', { class: 'ksub' }, '산업안전보건법 제72조 — 총공사금액 2,000만 원 이상인 공사는 안전관리비를 계상·정산합니다. ', el('b', null, '미적용'), ' 현장은 상단 경보·확인·마감의 누락 경고를 띄우지 않고 기존 자료를 그대로 보존합니다.')),
    el('div', { class: 'polrow' },
      el('span', { class: 'mlbl' }, '현장 상태'),
      seg([['진행 중', '진행 중'], ['준공 완료', '준공 완료']], done ? '준공 완료' : '진행 중', v => patch(v === '준공 완료'
        ? { site_phase: '준공 완료', done_date: s.done_date || today(), status: '준공' }
        : { site_phase: '진행 중', done_date: null, status: s.status === '준공' ? '진행' : s.status },
        s.name + ' 현장 상태를 ' + v + '(으)로 바꿨습니다.'), s.name + ' 현장 상태'),
      done ? el('label', { class: 'ksub', style: 'display:inline-flex;align-items:center;gap:6px;font-weight:800;color:var(--ink);flex:none' }, '준공일(실준공·사용승인일) ', doneDateInp) : null,
      el('span', { class: 'ksub' }, '준공 완료로 바꾸면 빨간 ', el('b', null, '준공 D+N 지연'), ' 경고가 사라지고 ', el('b', null, '준공 완료 (YYYY-MM-DD)'), ' 배지 · 공기 100%로 마감되며, 현장일보는 추가 정산·열람 모드로 바뀝니다.')));
}

/* ---------- + 현장 직접 등록 (모달) — 기존 등록 폼·공종·비중을 모달로 옮김, Starter 한도 안내는 모달 안에서만 ---------- */
function openSiteCreateModal() {
  const max = Number(S.company.max_sites) || 0, n = allSites().length;
  const f = {
    name: el('input', { id: 'site-name', placeholder: '예: 김해 공장 증축' }),
    owner: el('input', { id: 'site-owner', placeholder: '건축주·발주처 (선택)' }),
    addr: el('input', { id: 'site-addr', placeholder: '현장 소재지 (선택)' }),
    amount: moneyInput({ id: 'site-amount', placeholder: '도급금액 (원)' }),
    start_date: el('input', { id: 'site-start', type: 'date' }),
    end_date: el('input', { id: 'site-end', type: 'date' }),
    order_kind: el('select', { id: 'site-order-kind' }, ORDER_KINDS.map(v => el('option', { value: v, selected: v === '민간' }, v + (v === '관급' ? ' (안전관리비 정산 관리 적용)' : ' (미적용)')))),
    status: el('select', { id: 'site-status' }, SITE_STATUS.map(v => el('option', { value: v, selected: v === '진행' }, v))),
    safety_budget: moneyInput({ id: 'site-safety', placeholder: '안전관리비 계상액 (원)' }),
  };
  const wbEd = wbsEditor(null);
  const addBtn = el('button', { type: 'button', class: 'btn pri', id: 'site-add', onclick: async () => {
    const name = f.name.value.trim();
    if (!name) { flash('현장명을 입력해 주세요.', 'warn'); f.name.focus(); return; }
    if (f.start_date.value && f.end_date.value && f.end_date.value < f.start_date.value) { flash('준공예정일은 착공일보다 빠를 수 없습니다.', 'warn'); return; }
    const wv = wbEd.get();
    if (wv.error) { flash(wv.error, 'warn'); return; }
    addBtn.disabled = true; addBtn.textContent = '등록 중…';
    const { data, error } = await sb.from('sites').insert({
      company_id: S.company.id, name, owner: f.owner.value.trim() || null, addr: f.addr.value.trim() || null,
      start_date: f.start_date.value || null, end_date: f.end_date.value || null, status: f.status.value,
      safety_budget: Math.max(0, Math.round(unc(f.safety_budget.value))), wbs: wv.wbs, order_kind: f.order_kind.value,
      safety_manage: f.order_kind.value === '관급', site_phase: f.status.value === '준공' ? '준공 완료' : '진행 중',
      done_date: f.status.value === '준공' ? (f.end_date.value || today()) : null,
    }).select('id');
    let finError = null;
    if (!error && data && data.length) {
      const fin = await sb.from('site_finance').insert({ site_id: data[0].id, company_id: S.company.id, amount: Math.max(0, Math.round(unc(f.amount.value))) }).select('site_id');
      finError = fin.error;
      if (finError) await sb.from('sites').delete().eq('id', data[0].id);
    }
    addBtn.disabled = false; addBtn.textContent = '현장 등록';
    if (error || finError) { flash('현장을 등록하지 못했습니다: ' + errorText(error || finError), 'bad'); return; }
    if (!data || !data.length) { flash('현장을 등록할 권한이 없습니다.', 'bad'); return; }
    flash(name + ' 현장을 등록했습니다.');
    closeModal();
    S.masters.siteId = data[0].id;
    await reloadNow();
  } }, '현장 등록');
  openModal('+ 현장 직접 등록 — ' + (PLAN_LABEL[S.company.plan] || S.company.plan) + ' · 등록 현장 ' + n + ' / ' + max + '곳',
    el('div', { class: 'col', id: 'site-create-modal', style: 'gap:8px' },
      el('div', { class: 'note ' + (n >= max ? 'warn' : 'ok'), id: 'site-plan-note' },
        '요금제 ' + (PLAN_LABEL[S.company.plan] || S.company.plan) + ' · 등록 현장 ' + n + ' / ' + max + '곳'
        + (n >= max ? ' — 한도에 도달했습니다. 새 현장을 등록하면 요금제 한도 안내와 함께 등록이 막힙니다(상위 요금제 전환 필요).' : '')),
      el('div', { class: 'row' },
        el('label', { class: 'f', style: 'flex:2 1 240px' }, '현장명 *', f.name), el('label', { class: 'f' }, '건축주·발주처', f.owner), el('label', { class: 'f' }, '진행 상태', f.status)),
      el('div', { class: 'row' }, el('label', { class: 'f', style: 'flex:2 1 240px' }, '현장 소재지', f.addr), el('label', { class: 'f' }, '도급금액 (원)', f.amount)),
      el('div', { class: 'row' }, el('label', { class: 'f' }, '착공일', f.start_date), el('label', { class: 'f' }, '준공예정일', f.end_date), el('label', { class: 'f' }, '발주 구분', f.order_kind), el('label', { class: 'f' }, '안전관리비 계상액 (원)', f.safety_budget)),
      el('div', { class: 'f' }, el('div', { style: 'font-size:var(--fs-sm);font-weight:700;color:var(--sub)' }, '공종·비중 (공정률 계산용, 합계 100%)'),
        el('div', { class: 'sub', style: 'margin:2px 0 6px' }, '내역서 금액 비율로 정하세요(합계 100%). 소장이 주 1회 공종별 진척(%)을 체크하면 비중을 곱해 전체 공정률이 자동 계산됩니다.'), wbEd.node)),
    [el('button', { type: 'button', class: 'btn', id: 'site-create-cancel', onclick: closeModal }, '취소'), addBtn]);
}

/* ---------- [공사기간 수정] 모달 ---------- */
function openSitePeriodModal(s) {
  if (isExec()) return;
  const pp0 = sitePeriod(s);
  const sIn = el('input', { id: 'sp-start', type: 'date', value: s.start_date || '' });
  const eIn = el('input', { id: 'sp-end', type: 'date', value: s.end_date || '' });
  const hint = el('div', { class: 'ksub', id: 'sp-hint' });
  const draw = () => {
    if (!sIn.value || !eIn.value) { hint.textContent = '착공일과 준공일을 모두 입력해 주세요.'; return; }
    if (eIn.value <= sIn.value) { hint.replaceChildren(el('b', null, '준공일은 착공일보다 뒤여야 합니다.')); return; }
    const p = sitePeriod({ start_date: sIn.value, end_date: eIn.value, site_phase: s.site_phase, status: s.status, done_date: s.done_date });
    hint.replaceChildren('변경 후 — 총 ', el('b', null, p.total + '일'), ' · ', periodBadge(p), ' · ', el('b', null, p.elapTxt));
  };
  sIn.addEventListener('change', draw); eIn.addEventListener('change', draw); draw();
  openModal('공사기간 수정 — ' + s.name, el('div', { class: 'col', style: 'gap:10px' },
    el('div', { class: 'row' }, el('label', { class: 'f' }, '착공일', sIn), el('label', { class: 'f' }, '준공일', eIn)),
    hint, el('div', { class: 'ksub' }, '저장하면 상단 현장 바 · 대표 경영 현황 · 이 화면의 착공일·준공일·D-day와 공기 경과율이 즉시 바뀝니다.')),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'),
      el('button', { type: 'button', class: 'btn pri', id: 'sp-save', onclick: async ev => {
        if (!sIn.value || !eIn.value || eIn.value <= sIn.value) { flash('착공일·준공일을 확인해 주세요.', 'warn'); return; }
        ev.target.disabled = true;
        const r = await updateRow('sites', s.id, { start_date: sIn.value, end_date: eIn.value });
        ev.target.disabled = false;
        if (!r.ok) { flash(r.message, 'bad'); return; }
        closeModal(); flash(s.name + ' 공사기간을 ' + dshort(sIn.value) + ' ~ ' + dshort(eIn.value) + '(으)로 저장했습니다.'); await reloadNow();
      } }, '저장')]);
}

/* ---------- + 원도급계약서 등록 (자동 세팅) ---------- */
function openPrimeModal(s) {
  if (isExec()) return;
  const f = {
    doc: el('input', { id: 'prime-doc', value: '원도급 표준계약서', placeholder: '계약서명' }),
    owner: el('input', { id: 'prime-owner', value: s.owner || '', placeholder: '발주처' }),
    amount: moneyInput({ id: 'prime-amount', value: s.amount ? num(s.amount) : '', placeholder: '도급금액 (공급가)' }),
    cdate: el('input', { id: 'prime-cdate', type: 'date', value: today() }),
    start: el('input', { id: 'prime-start', type: 'date', value: s.start_date || '' }),
    end: el('input', { id: 'prime-end', type: 'date', value: s.end_date || '' }),
    addr: el('input', { id: 'prime-addr', value: s.addr || s.address || '', placeholder: '공사현장 주소' }),
    kind: el('select', { id: 'prime-kind' }, ORDER_KINDS.map(k => el('option', { value: k, selected: k === siteKind(s) }, k))),
    method: el('input', { id: 'prime-method', value: '관급/사급 병행 — 관급: 레미콘·철근 일부 / 사급: 마감재·창호', placeholder: '계약 방식' }),
  };
  const prev = el('div', { class: 'autoset', id: 'primePreview' });
  const plan = () => { const amt = Math.round(unc(f.amount.value)); return { amt, budget: { labor: Math.round(amt * 0.22), mat: Math.round(amt * 0.31), equip: Math.round(amt * 0.06), exp: Math.round(amt * 0.03), sub: Math.round(amt * 0.31) }, safety: Math.round(amt * 0.0148) }; };
  const ddTxt = d => { const n = dayDiff(today(), d); return n === 0 ? 'D-DAY' : (n > 0 ? 'D-' + n : 'D+' + (-n)); };
  const draw = () => {
    const pl = plan(), kind = f.kind.value;
    const cdate = f.cdate.value || today();
    const keys = [
      { label: '키스콘 건설공사대장 통보', date: addD(cdate, 30), basis: '건산법 §22⑥·시행령 §26① — 도급계약 체결일부터 30일 이내 건설산업종합정보망 통보' },
      { label: '착공계 (착공신고서)', date: f.start.value || '', basis: '건축법 §21① — 공사 착수 전까지 허가권자(지자체) 신고' },
    ];
    prev.replaceChildren(
      el('div', { class: 'as-b' }, el('h4', null, '① 현장 기본정보 (자동 입력)'), el('p', null, (s.name || '') + ' · ' + (f.owner.value || '발주처')),
        el('span', null, '도급 ' + won(pl.amt) + '(공급가) · 공사기간 ' + (f.start.value || '미입력') + ' ~ ' + (f.end.value || '미입력') + ' · ' + (f.addr.value || '주소 미입력'), el('br'), f.method.value + ' · 계약일 ' + cdate, el('br'), '발주 구분 ', el('b', null, kind), ' · 안전관리비 정산 관리 기본 ', el('b', null, kind === '관급' ? '적용' : '미적용'), ' (산업안전보건법 §72 총공사금액 2,000만 원 이상 안내)')),
      el('div', { class: 'as-b' }, el('h4', null, '② 키스콘·착공계 법정기한 D-day (자동 계산)'),
        el('div', { class: 'ddchips' }, keys.map(k => el('span', { class: 'dday ' + (k.date && dayDiff(today(), k.date) <= 14 ? 'warn' : '') }, el('b', null, k.label), ' ' + k.date + ' · ' + ddTxt(k.date)))),
        el('span', null, keys.map((k, i) => [i ? el('br') : null, k.label + ': ' + k.basis]))),
      el('div', { class: 'as-b' }, el('h4', null, '③ 안전관리비 계상액 (자동 산출)'), el('p', null, won(pl.safety)), el('span', null, '도급금액 × 1.5% (시연 예시 요율)')),
      el('div', { class: 'as-b' }, el('h4', null, '④ 실행예산 기준선 (자동 편성 · 수정 가능)'), el('span', null, '노무비 ' + won(pl.budget.labor) + ' · 자재비 ' + won(pl.budget.mat) + ' · 장비비 ' + won(pl.budget.equip) + ' · 경비 ' + won(pl.budget.exp) + ' · 외주비 ' + won(pl.budget.sub), el('br'), '노무 22% · 자재 31% · 장비 6% · 경비 3% · 외주 31% 자동 편성 → 등록 후 [실행예산 편성·수정]에서 조정')));
  };
  [f.amount, f.kind, f.start, f.end, f.owner, f.addr, f.method, f.cdate].forEach(i => { i.addEventListener('input', draw); i.addEventListener('change', draw); });
  draw();
  openModal('원도급계약서 등록 자동 세팅 — ' + s.name, el('div', { class: 'col', id: 'prime-modal', style: 'gap:10px' },
    el('div', { class: 'sub' }, '예시 원도급계약서 확인 → 등록하면 ① 현장 기본정보 ② 키스콘·착공계 법정기한 D-day ③ 안전관리비 계상액 ④ 실행예산 기준선이 한 번에 세팅됩니다'),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '계약서명', f.doc), el('label', { class: 'f' }, '발주처', f.owner), el('label', { class: 'f' }, '계약일', f.cdate)),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '도급금액 (원)', f.amount), el('label', { class: 'f' }, '착공일', f.start), el('label', { class: 'f' }, '준공일', f.end), el('label', { class: 'f' }, '발주 구분', f.kind)),
    el('div', { class: 'ksub', id: 'pmKindNote' }, '관급 → 안전관리비 정산 관리 적용 기본 · 민간 → 미적용 기본 (산업안전보건법 제72조 — 총공사금액 2,000만 원 이상 공사는 안전관리비 계상·정산 안내).'),
    el('div', { class: 'row' }, el('label', { class: 'f', style: 'flex:2 1 240px' }, '공사현장 주소', f.addr), el('label', { class: 'f', style: 'flex:2 1 240px' }, '계약 방식', f.method)),
    prev,
    el('div', { class: 'ksub' }, '등록하면 새 현장으로 전환되고 「현장 · 원도급 등록」에 원도급계약서·법정기한 D-day가 표시됩니다. 실행예산은 등록 후 [실행예산 편성·수정]에서 조정합니다.')),
    [el('button', { type: 'button', class: 'btn', onclick: closeModal }, '취소'),
      el('button', { type: 'button', class: 'btn pri', id: 'prime-save', onclick: async ev => {
        const amt = Math.round(unc(f.amount.value));
        if (!amt) { flash('도급금액을 입력해 주세요.', 'warn'); f.amount.focus(); return; }
        if (f.start.value && f.end.value && f.end.value <= f.start.value) { flash('준공일은 착공일보다 뒤여야 합니다.', 'warn'); return; }
        ev.target.disabled = true;
        const pl = plan(), kind = f.kind.value;
        const r1 = await updateRow('sites', s.id, { owner: f.owner.value.trim() || null, addr: f.addr.value.trim() || null, start_date: f.start.value || null, end_date: f.end.value || null, order_kind: kind, safety_manage: kind === '관급', safety_budget: pl.safety });
        if (!r1.ok) { ev.target.disabled = false; flash(r1.message, 'bad'); return; }
        const r2 = await updateFinance(s.id, { amount: amt });
        if (!r2.ok) { ev.target.disabled = false; flash(r2.message || '도급금액을 저장하지 못했습니다.', 'bad'); return; }
        const r3 = await saveSiteBudgets(s.id, S.company.id, [['labor', '노무비', pl.budget.labor], ['mat', '자재비', pl.budget.mat], ['equip', '장비비', pl.budget.equip], ['exp', '경비', pl.budget.exp], ['sub', '외주비', pl.budget.sub]].map(([cat, name, budget]) => ({ cat, name, budget })));
        ev.target.disabled = false;
        if (!r3.ok) { flash('실행예산 편성에 실패했습니다: ' + r3.message, 'bad'); return; }
        closeModal(); flash(s.name + ' 원도급계약서 자동 세팅을 반영했습니다 — 도급 ' + num(amt) + '원 · 실행예산 ' + num(pl.budget.labor + pl.budget.mat + pl.budget.equip + pl.budget.exp + pl.budget.sub) + '원 편성 · 안전관리비 계상 ' + num(pl.safety) + '원.'); await reloadNow();
      } }, '등록하고 자동 세팅 적용')]);
}

/* ---------- 현장 삭제 — 2단계 확인 모달 (오클릭 방지) : 현장명을 정확히 입력해야 [영구 삭제] 활성화 ---------- */
export function openSiteDeleteModal(s) {
  if (isExec()) return;
  const want = String(s.name || '').trim();
  const inp = el('input', { id: 'site-del-name', type: 'text', placeholder: want, autocomplete: 'off', 'aria-label': '삭제할 현장명 입력' });
  const hint = el('div', { class: 'ksub', id: 'site-del-hint' }, '현장명을 정확히 입력하면 [영구 삭제]가 활성화됩니다.');
  const delBtn = el('button', { type: 'button', class: 'btn bad solid', id: 'site-del-confirm', disabled: true, onclick: async () => {
    if (inp.value.trim() !== want) return;
    delBtn.disabled = true; delBtn.textContent = '삭제 중…';
    const { data, error } = await sb.from('sites').delete().eq('id', s.id).select('id');
    if (error) { delBtn.disabled = false; delBtn.textContent = '영구 삭제'; flash('현장을 지우지 못했습니다: ' + errorText(error), 'bad'); return; }
    if (!data || !data.length) { delBtn.disabled = false; delBtn.textContent = '영구 삭제'; flash('현장을 지울 권한이 없습니다.', 'bad'); return; }
    closeModal(); flash(s.name + ' 현장을 영구 삭제했습니다.', 'warn'); await reloadNow();
  } }, '영구 삭제');
  inp.addEventListener('input', () => {
    const ok = inp.value.trim().length > 0 && inp.value.trim() === want;
    delBtn.disabled = !ok;
    hint.textContent = ok ? '현장명이 일치합니다 — [영구 삭제]를 누르면 되돌릴 수 없습니다.' : '현장명을 정확히 입력하면 [영구 삭제]가 활성화됩니다.';
  });
  openModal('현장 삭제 — ' + s.name, el('div', { class: 'col', id: 'site-del-modal', style: 'gap:10px' },
    el('div', { class: 'note bad' }, '이 현장을 영구 삭제합니다. 이 현장의 작업일보·경비·안전관리비 기록이 함께 영구 삭제되며 되돌릴 수 없습니다.'),
    el('div', { class: 'ksub' }, '계속하려면 아래에 현장명을 정확히 입력하세요: ', el('b', null, s.name)),
    el('label', { class: 'f' }, '현장명 입력', inp), hint),
    [el('button', { type: 'button', class: 'btn', id: 'site-del-cancel', onclick: closeModal }, '취소'), delBtn]);
  setTimeout(() => inp.focus(), 30);
}

export function viewSites() {
  const box = col();
  const sites = allSites();
  const ro = isExec();
  if (!sites.length) {
    box.append(el('section', { class: 'card', id: 'reg-site' },
      secHead(1, '현장 · 원도급 등록', '현장 기본정보 · 소장 배정 · 발주 구분·안전관리비 정산 관리 · 준공 상태 · 원도급계약서 자동 세팅 · 실행예산 편성',
        ro ? null : el('button', { type: 'button', class: 'btn pri sm', id: 'btn-add-site', onclick: openSiteCreateModal }, '+ 현장 직접 등록')),
      el('div', { class: 'empty' }, '등록된 현장이 없습니다. [+ 현장 직접 등록]으로 첫 현장을 등록하세요.')));
    return box;
  }
  if (!S.masters.siteId || !sites.some(s => s.id === S.masters.siteId)) S.masters.siteId = sites[0].id;
  const s = siteById(S.masters.siteId) || sites[0];
  const pp = sitePeriod(s);
  const mgrs = managersOfSite(s.id);
  const max = Number(S.company.max_sites) || 0;

  box.append(siteBarHTML(sites, s.id, id => { S.masters.siteId = id; render(); }));

  const right = ro ? el('span', { class: 'chip' }, '조회 전용') : [
    el('button', { type: 'button', class: 'btn pri sm', id: 'btn-prime', onclick: () => openPrimeModal(s) }, '+ 원도급계약서 등록 (자동 세팅)'),
    el('button', { type: 'button', class: 'btn sm', id: 'btn-budget-site', onclick: () => { S.bill.site = s.id; S.bill.prg = null; S.bill.prev = null; S.tab = 'bill'; render(); requestAnimationFrame(() => { const t = document.getElementById('sec-budget'); if (t) { try { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { t.scrollIntoView(); } } }); } }, '실행예산 편성·수정'),
    el('button', { type: 'button', class: 'btn sm', id: 'btn-add-site', onclick: openSiteCreateModal }, '+ 현장 직접 등록')];

  const periodPanel = el('div', { class: 'datepanel', id: 'site-period' },
    el('div', { class: 'dp-cell' }, el('span', null, '착공일'), el('b', null, s.start_date || '미입력'), el('em', null, s.start_date ? dow(s.start_date) : '착공일 미입력')),
    el('span', { class: 'dp-arrow', 'aria-hidden': 'true' }, '→'),
    el('div', { class: 'dp-cell' }, el('span', null, '준공일'), el('b', null, s.end_date || '미입력'), el('em', null, s.end_date ? dow(s.end_date) + ' · 총 ' + pp.total + '일' : '준공일 미입력')),
    el('div', { class: 'dp-badges' }, periodBadge(pp), (pp.has || pp.done) ? el('span', { class: 'elapb' }, pp.elapTxt) : null,
      ro ? null : el('button', { type: 'button', class: 'btn pri sm', id: 'btn-edit-period', onclick: () => openSitePeriodModal(s) }, '공사기간 수정')),
    periodBar(pp, Number(s.progress) || 0));

  const kv = (label, v) => el('div', null, el('span', null, label), el('b', null, v));
  const kvgrid = el('div', { class: 'kvgrid', id: 'site-kv' },
    kv('현장명', s.name), kv('발주처', s.owner || '—'), kv('도급금액 (공급가액 기준)', num(s.amount) + '원'),
    kv('공사기간', (pp.has || pp.done) ? '총 ' + pp.total + '일 · ' + pp.elapTxt : '미입력'), kv('발주 구분', siteKind(s)), kv('안전관리비 정산 관리', safetyManaged(s) ? '적용' : '미적용'),
    kv('현장 상태', (siteDone(s) || s.status === '준공') ? '준공 완료' : '진행 중'), kv('준공일 (실준공·사용승인일)', siteDoneDate(s) || '미입력'),
    kv('주소', s.addr || s.address || '—'), kv('담당 소장', mgrs.length ? mgrs.map(x => x.member.name + ' 소장').join(', ') : '—'));

  /* 소장 배정 — 누르면 배정/해제 (배정된 소장은 사업주/업체 명부에서 선택) */
  const cands = managerMembers();
  const mgrBtns = cands.map(m => {
    const on = mgrs.some(x => x.member.id === m.id);
    return el('button', { type: 'button', class: 'sitchip', 'data-mgr': m.id, 'aria-pressed': String(on), disabled: ro || null, onclick: async () => {
      if (ro) return;
      if (on) {
        const a = mgrs.find(x => x.member.id === m.id);
        const { error } = await sb.from('site_managers').delete().eq('id', a.assignment.id).select('id');
        if (error) { flash('배정을 해제하지 못했습니다: ' + errorText(error), 'bad'); return; }
        flash(m.name + ' 소장의 ' + s.name + ' 배정을 해제했습니다.'); await reloadNow();
      } else {
        const { data, error } = await sb.from('site_managers').insert({ company_id: S.company.id, site_id: s.id, member_id: m.id }).select('id');
        if (error) { flash('소장을 배정하지 못했습니다: ' + errorText(error), 'bad'); return; }
        if (!data || !data.length) { flash('소장을 배정할 권한이 없습니다.', 'bad'); return; }
        flash(m.name + ' 소장을 ' + s.name + '에 배정했습니다.'); await reloadNow();
      }
    } }, m.name + ' 소장 ', el('span', { class: 'ksub' }, m.phone || ''), on ? ' ✓' : '');
  });
  if (!cands.length) mgrs.forEach(x => mgrBtns.push(el('span', { class: 'sitchip', 'aria-pressed': 'true' }, x.member.name + ' 소장')));

  box.append(el('section', { class: 'card regsec', id: 'reg-site' },
    secHead(1, '현장 · 원도급 등록', '현장 기본정보 · 소장 배정 · 발주 구분·안전관리비 정산 관리 · 준공 상태 · 원도급계약서 자동 세팅 · 실행예산 편성', right),
    periodPanel, policyBox(s), kvgrid,
    el('div', { class: 'ksub', style: 'margin-top:10px;font-weight:800;color:var(--ink)' }, '소장 배정 — 누르면 이 현장 담당으로 배정/해제'),
    el('div', { class: 'row', style: 'margin-top:6px' }, ...(mgrBtns.length ? mgrBtns : [el('span', { class: 'ksub' }, '등록된 현장소장 구성원이 없습니다. 아래 구성원 추가에서 현장소장을 먼저 추가하세요.')])),
    // v=20261231-4 — 사용자 확정: [공종·비중 설정] 버튼·비율 설명줄 삭제 (실행예산 편성·수정과 다른 기능이라 화면에서 제거) · 현장 삭제는 2단계 확인 모달
    ro ? null : el('div', { class: 'row', style: 'margin-top:10px;gap:6px' },
      el('button', { type: 'button', class: 'btn sm bad', id: 'btn-site-del', onclick: () => openSiteDeleteModal(s) }, '현장 삭제'))));

  /* 구성원 초대 — 시제품에는 없는 테스트본 기능이지만 계정·권한 관리에 필요해 아래 카드로 유지한다 */
  const mem = {
    email: el('input', { id: 'mem-email', type: 'email', placeholder: '초대할 분의 가입 이메일' }),
    name: el('input', { id: 'mem-name', placeholder: '이름 (예: 김현우)' }),
    phone: el('input', { id: 'mem-phone', placeholder: '연락처 (선택)', inputmode: 'tel' }),
    role: el('select', { id: 'mem-role' }, el('option', { value: 'manager', selected: true }, '현장소장 (manager)'), el('option', { value: 'hq' }, '본사 (hq)'), el('option', { value: 'exec' }, '대표 · 보기 전용 (exec)')),
  };
  const invBtn = el('button', { type: 'button', class: 'btn pri', id: 'mem-add', onclick: async () => {
    const email = mem.email.value.trim();
    if (!email) { flash('초대할 분의 이메일을 입력해 주세요.', 'warn'); mem.email.focus(); return; }
    invBtn.disabled = true; invBtn.textContent = '추가 중…';
    const { data, error } = await sb.rpc('add_company_member', { p_company_id: S.company.id, p_email: email, p_role: mem.role.value, p_name: mem.name.value.trim() || null, p_phone: mem.phone.value.trim() || null });
    invBtn.disabled = false; invBtn.textContent = '구성원 추가';
    if (error) { flash(errorText(error), 'bad'); return; }
    const roleKo = mem.role.value === 'hq' ? '본사' : mem.role.value === 'exec' ? '대표(보기 전용)' : '현장소장';
    flash((mem.name.value.trim() || email) + ' 님을 ' + roleKo + '(으)로 추가했습니다.' + (mem.role.value === 'manager' ? ' [계약 → 현장·원도급 등록]의 소장 배정에서 맡길 현장을 누르세요.' : ''));
    await reloadNow();
  } }, '구성원 추가');
  const members = S.data.members || [];
  box.append(el('section', { class: 'card', id: 'mem-card' },
    el('h2', null, '구성원 (' + members.length + '명) · 초대'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, '초대할 분은 먼저 같은 이메일로 공무온에 회원가입해야 합니다(이메일 인증 완료 후). 가입한 이메일을 찾아 회사 구성원으로 연결합니다.'),
    members.length ? table(['이름', '역할', '연락처', '상태', ''], members.map(m => el('tr', null,
      td(m.name + (m.user_id === S.user.id ? ' (나)' : '')), td(m.role === 'hq' ? '본사 (hq)' : m.role === 'exec' ? '대표 · 보기 전용 (exec)' : '현장소장 (manager)'), td(m.phone || '—'), td(m.active === false ? '사용 중지' : '사용 중'), td(m.user_id === S.user.id || ro ? '' : memberSwitch(m))))) : el('div', { class: 'empty' }, '구성원이 없습니다.'),
    ro ? null : el('h3', null, '구성원 추가 (이메일로 찾기)'),
    ro ? null : el('div', { class: 'row' },
      el('label', { class: 'f' }, '가입 이메일 *', mem.email), el('label', { class: 'f' }, '이름', mem.name),
      el('label', { class: 'f' }, '연락처', mem.phone), el('label', { class: 'f' }, '역할', mem.role)),
    ro ? null : el('div', { class: 'row', style: 'margin-top:8px' }, invBtn,
      el('span', { class: 'sub', style: 'flex:1 1 220px' }, '예: 현장소장 계정이 먼저 회원가입(이메일 확인)을 마친 뒤 여기서 이메일로 추가하면 됩니다.'))));
  return box;
}

/* ===================== 근로계약 (근로자) ===================== */
// v=20261230-7 — 근로자 등록 단독 카드·근로자 명부(전체)를 폐기. 상단 진입 카드(현장+월 → [🔍 근로자 불러오기] · [+ 신규 등록·계약])와
//   하단 이 현장 근로계약 목록만 표시한다 (contracts.js laborContractsEntry / contractsSection).
export function viewWorkers() {
  const box = col();
  const en = laborContractsEntry();
  if (en) box.append(en);
  const cc = contractsSection();
  if (cc) box.append(cc);
  if (!en) box.append(el('div', { class: 'card empty' }, '현장이 없어 근로계약을 작성할 수 없습니다. 본사가 현장을 먼저 등록하고 소장을 배정해야 합니다.'));
  return box;
}

/* ===================== 장비계약 (장비) ===================== */
// v=20261230-7 — 장비 등록 단독 카드·회사 전체 장비 명부를 폐기. 상단 진입 카드(현장 → [🔍 장비 불러오기] · [+ 신규 장비 등록·계약])와
//   하단 이 현장 장비계약 목록(등록·일대 투입·월대 계약·DB 불러옴)만 표시한다.
export function viewEquipment() {
  const box = col();
  const en = equipContractsEntry();
  if (!en) { box.append(el('div', { class: 'card empty' }, '등록된 현장이 없어 장비계약을 작성할 수 없습니다. 본사가 현장을 먼저 등록하고 소장을 배정해야 합니다.')); return box; }
  box.append(en);
  const listSite = S.masters.equipListSite;
  const eqs = (S.data.equipment || []).filter(q => q.active !== false);
  const logSiteOf = new Map((S.data.dailyLogs || []).map(l => [l.id, l.site_id]));
  const usedIds = new Set(), usedCnt = new Map();
  for (const le of (S.data.logEquipment || [])) {
    if (!le.equipment_id || logSiteOf.get(le.log_id) !== listSite) continue;
    usedIds.add(le.equipment_id);
    usedCnt.set(le.equipment_id, (usedCnt.get(le.equipment_id) || 0) + 1);
  }
  // v=20261231-4 — 계약서 서명 보관용으로 monthly_rate 0 인 rentals 행이 생길 수 있다 → 월대 계약은 monthly_rate>0 인 행만 센다
  const rentRows = (S.data.rentals || []).filter(r => live(r) && r.site_id === listSite && r.equipment_id && Number(r.monthly_rate) > 0);
  const rentIds = new Set(rentRows.map(r => r.equipment_id));
  const activeRentOf = qid => rentRows.filter(r => r.equipment_id === qid && r.start_date <= today() && (!r.end_date || r.end_date >= today())).sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0] || null;
  const extraIds = new Set((S.equipExtra && S.equipExtra[listSite]) || []);
  const isSiteEq = q => q.site_id === listSite || rentIds.has(q.id) || usedIds.has(q.id) || extraIds.has(q.id);
  const listQs = eqs.filter(isSiteEq);
  const signedEq = 0;
  const card = el('section', { class: 'card regsec', id: 'reg-equip' },
    el('div', { class: 'sechead' },
      el('span', { class: 'secbar', 'aria-hidden': 'true' }), el('span', { class: 'secnum' }, '1'),
      el('div', { class: 'sectitle' }, el('h2', { class: 'sech2', id: 'eq-list-title' }, '장비 등록 · 임대차계약'),
        el('span', { class: 'secsub' }, '계약 단가는 현장별·장비별 조건에 맞게 입력 · 일대는 당일 일보에서 체크·금액 확인, 월대는 사용 중일 때만 일보에 올라오고 [반납(철수)]로 종료')),
      el('div', { class: 'secright' },
        el('span', { class: 'chip or' }, listQs.length + '대'),
        (isHQ() || (!isHQ() && !isExec())) ? el('button', { type: 'button', class: 'btn pri sm', id: 'eq-new-contract', onclick: () => openNewEquipModal(listSite) }, '+ 장비등록/계약') : null)),
    el('div', { class: 'row', style: 'margin-top:6px;gap:8px;align-items:center' },
      el('span', { class: 'ksub', id: 'eq-list-hint', style: 'flex:1 1 220px;min-width:0' },
        siteName(listSite) + ' · 이 현장에 등록·배정·계약된 장비 ' + listQs.length + '대만 표시합니다. 다른 장비는 [🔍 장비 불러오기]로 회사 전체 DB에서 찾아 계약서를 작성하세요.')),
    !listQs.length ? el('div', { class: 'empty', id: 'eq-empty' }, '이 현장에 등록·배정·계약된 장비가 없습니다. 상단 [🔍 장비 불러오기] 또는 [+ 신규 장비 등록·계약]으로 장비계약서를 작성하세요.')
      : el('div', { class: 'scroll' }, el('table', { id: 'eq-table' },
        el('thead', null, el('tr', null,
          el('th', { scope: 'col' }, '종류'), el('th', { scope: 'col' }, '규격'), el('th', { scope: 'col' }, '등록번호'), el('th', { scope: 'col' }, '업체'),
          el('th', { scope: 'col', class: 'n' }, '1일 임대료'), el('th', { scope: 'col', class: 'n' }, '월대'), el('th', { scope: 'col' }, '운전원'),
          el('th', { scope: 'col' }, '이 현장 상태'), el('th', { scope: 'col' }, ''))),
        el('tbody', null, listQs.map(q => {
          const links = [];
          const ar = activeRentOf(q.id);
          if (q.site_id === listSite) links.push(['ok', '등록']);
          if (ar) links.push(['or', '월대 사용 중 ' + String(ar.start_date).slice(5) + '~']);
          else if (rentIds.has(q.id)) links.push(['', '월대 종료']);
          if (usedIds.has(q.id)) links.push(['', '일대 투입' + ((usedCnt.get(q.id) || 0) > 1 ? ' ' + usedCnt.get(q.id) + '회' : '')]);
          if (extraIds.has(q.id) && q.site_id !== listSite && !rentIds.has(q.id) && !usedIds.has(q.id)) links.push(['or', 'DB 불러옴']);
          return el('tr', { 'data-eq-row': q.id },
            td(el('b', null, q.kind)), td(q.spec || '—'), td(q.reg_no || '—'), td(q.vendor || '—'),
            td(q.monthly ? '—' : num(q.day_rate), 'n'), td(q.monthly ? num(q.month_rate) + '원' : '—', 'n'),
            td((q.op_name || '—') + (q.op_phone ? ' · ' + q.op_phone : '')),
            td(chips(links)),
            td(el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
              el('button', { type: 'button', class: 'btn sm pri', id: 'eq-view-' + q.id, 'aria-label': (q.kind + ' ' + (q.spec || '')).trim() + ' 건설기계 임대차계약서 보기', onclick: () => openEquipContractModal(q.id, listSite) }, '계약서보기'),
              (!isExec() && ar) ? el('button', { type: 'button', class: 'btn sm', id: 'eq-return-' + q.id, 'aria-label': (q.kind + ' ' + (q.spec || '')).trim() + ' 반납(철수)', onclick: async ev => {
                if (!window.confirm((q.kind || '장비') + ' ' + (q.spec || '') + ' 월대 임대차를 오늘(' + today() + ') 반납(철수) 처리할까요?')) return;
                ev.target.disabled = true;
                const r = await updateRow('equipment_rentals', ar.id, { end_date: today() });
                if (!r.ok) { ev.target.disabled = false; flash(r.message, 'bad'); return; }
                flash((q.kind || '장비') + ' 반납(철수) 처리했습니다 — 오늘까지 일할 계산되고 일보 장비 목록에서 빠집니다.'); await reloadNow();
              } }, '반납(철수)') : null,
              isExec() ? null : el('button', { type: 'button', class: 'btn sm', id: 'eq-write-' + q.id, 'aria-label': (q.kind + ' ' + (q.spec || '')).trim() + ' 장비계약 작성', onclick: () => openEquipContractEditor(q.id, listSite) }, '작성'),
              isHQ() && !isExec() ? el('button', { type: 'button', class: 'btn sm bad', id: 'eq-del-' + q.id, 'aria-label': q.kind + ' 삭제', onclick: async () => {
                if (!window.confirm(q.kind + ' ' + (q.reg_no || '') + ' 장비를 지울까요?')) return;
                const { data, error } = await sb.from('equipment').delete().eq('id', q.id).select('id');
                if (error) { flash('지우지 못했습니다: ' + errorText(error), 'bad'); return; }
                if (!data || !data.length) { flash('지울 권한이 없습니다.', 'bad'); return; }
                flash('장비를 회사 DB에서 지웠습니다.');
                await reloadNow();
              } }, '삭제') : null)));
        })))));
  box.append(card);
  return box;
}
