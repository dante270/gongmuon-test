// 명부·현장 관리 탭 — 현장 등록(Starter 한도 안내)·소장 초대/배정·근로자/장비 명부
import { S } from '../state.js?v=20261230-6';
import { sb, errorText } from '../client.js?v=20261230-6';
import { el, col, table, td, chips, dlabel, dshort, today, won, num, fg, unc, moneyInput, flash, openModal, closeModal } from '../util.js?v=20261230-6';
import { isHQ, isExec, allSites, mySites, siteById, siteName, memberById, managersOfSite, managerMembers, who, memberByUserId, wbsOf, siteKind, safetyManaged, siteDone, siteDoneDate, sitePeriod } from '../derive.js?v=20261230-6';
import { PLAN_LABEL, SITE_STATUS, WORKER_PAY_TYPES, WBS_TPL, ORDER_KINDS, SITE_PHASES } from '../config.js?v=20261230-6';
import { createWorker, createEquipment, updateRow } from '../data.js?v=20261230-6';
import { venIn } from './subcon.js?v=20261230-6';
import { openEquipContractModal } from './equip_contract.js?v=20261230-6';
import { openContractModal } from './contracts.js?v=20261230-6';
import { render, reloadNow } from '../shell.js?v=20261230-6';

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
function policyBox(s) {
  const pp = sitePeriod(s);
  const kind = siteKind(s), managed = safetyManaged(s), done = siteDone(s) || s.status === '준공';
  if (isExec()) {
    // 대표 · 보기 전용 — 스위치를 눌러 바꿀 수 없게 현재 값만 정적으로 보여 준다
    return el('div', { class: 'policybox', 'data-policy-site': s.id },
      el('div', { class: 'polrow' },
        el('span', { class: 'mlbl' }, '공사기간'),
        el('span', { class: 'sitedates' }, el('span', { class: 'sd-lbl' }, '착공'), el('b', null, s.start_date ? dshort(s.start_date) : '미입력'), ' ~ ', el('span', { class: 'sd-lbl' }, '준공'), el('b', null, s.end_date ? dshort(s.end_date) : '미입력')),
        el('span', { class: 'ddchip ' + pp.cls, id: 'site-dd-' + s.id }, pp.badge), pp.has || pp.done ? el('span', { class: 'elapb' }, pp.elapTxt) : null),
      el('div', { class: 'polrow' }, el('span', { class: 'mlbl' }, '발주 구분'), el('span', { class: 'chip' + (kind === '관급' ? ' or' : '') }, kind)),
      el('div', { class: 'polrow' }, el('span', { class: 'mlbl' }, '안전관리비 정산 관리'), el('span', { class: 'chip ' + (managed ? 'ok' : '') }, managed ? '적용' : '미적용')),
      el('div', { class: 'polrow' }, el('span', { class: 'mlbl' }, '현장 상태'), el('span', { class: 'chip ' + (done ? 'ok' : '') }, done ? '준공 완료' + (siteDoneDate(s) ? ' (' + siteDoneDate(s) + ')' : '') : '진행 중')));
  }
  const patch = async (p, msg) => {
    const r = await updateRow('sites', s.id, p);
    if (!r.ok) { flash(r.message, 'bad'); return; }
    flash(msg);
    await reloadNow();
  };
  const seg = (items, cur, onPick, label) => el('div', { class: 'tgseg', role: 'group', 'aria-label': label },
    items.map(([v, t]) => el('button', { type: 'button', 'data-pol': v, 'aria-pressed': String(String(cur) === String(v)), onclick: () => onPick(v) }, t)));
  const doneDateInp = el('input', { type: 'date', class: 'minp', id: 'site-done-' + s.id, value: siteDoneDate(s) || '', 'aria-label': s.name + ' 준공일 (실준공·사용승인일)',
    onchange: e => patch({ done_date: e.target.value || null }, s.name + ' 준공일을 ' + (e.target.value || '비움') + '(으)로 저장했습니다.') });
  return el('div', { class: 'policybox', 'data-policy-site': s.id },
    el('div', { class: 'polrow' },
      el('span', { class: 'mlbl' }, '공사기간'),
      el('span', { class: 'sitedates' }, el('span', { class: 'sd-lbl' }, '착공'), el('b', null, s.start_date ? dshort(s.start_date) : '미입력'), ' ~ ', el('span', { class: 'sd-lbl' }, '준공'), el('b', null, s.end_date ? dshort(s.end_date) : '미입력')),
      el('span', { class: 'ddchip ' + pp.cls, id: 'site-dd-' + s.id }, pp.badge), pp.has || pp.done ? el('span', { class: 'elapb' }, pp.elapTxt) : null),
    el('div', { class: 'polrow' },
      el('span', { class: 'mlbl' }, '발주 구분'),
      seg(ORDER_KINDS.map(k => [k, k]), kind, k => patch({ order_kind: k, safety_manage: k === '관급' }, s.name + ' 발주 구분을 ' + k + '(으)로 바꿨습니다. ' + (k === '관급' ? '안전관리비 정산 관리 기본 적용' : '안전관리비 정산 관리 기본 미적용')), s.name + ' 발주 구분'),
      el('span', { class: 'ksub' }, '관급 → 안전관리비 정산 관리 적용 기본 · 민간 → 미적용 기본 (아래에서 필요하면 따로 켜고 끔 수 있음)')),
    el('div', { class: 'polrow' },
      el('span', { class: 'mlbl' }, '안전관리비 정산 관리'),
      seg([['1', '적용'], ['0', '미적용']], managed ? '1' : '0', v => patch({ safety_manage: v === '1' }, s.name + ' 안전관리비 정산 관리를 ' + (v === '1' ? '적용' : '미적용') + '(으)로 바꿨습니다.'), s.name + ' 안전관리비 정산 관리'),
      el('span', { class: 'ksub' }, '미적용 현장은 안전관리비 누락 경고를 띄우지 않고 기존 자료만 보존합니다')),
    el('div', { class: 'polrow' },
      el('span', { class: 'mlbl' }, '현장 상태'),
      seg([['진행 중', '진행 중'], ['준공 완료', '준공 완료']], done ? '준공 완료' : '진행 중', v => patch(v === '준공 완료'
        ? { site_phase: '준공 완료', done_date: s.done_date || today(), status: '준공' }
        : { site_phase: '진행 중', done_date: null, status: s.status === '준공' ? '진행' : s.status },
        s.name + ' 현장 상태를 ' + v + '(으)로 바꿨습니다.'), s.name + ' 현장 상태'),
      done ? el('label', { class: 'ksub', style: 'display:inline-flex;align-items:center;gap:6px;color:var(--ink);font-weight:800;flex:none' }, '준공일', doneDateInp) : null,
      el('span', { class: 'ksub' }, '준공 완료로 바꾸면 빨간 지연 경고가 사라지고 네이비 「준공 완료 (YYYY-MM-DD)」 배지 · 열람·정산 모드로 바뀝니다')));
}

export function viewSites() {
  const box = col();
  const sites = allSites();
  const max = Number(S.company.max_sites) || 0;
  box.append(el('div', { class: 'note ' + (sites.length >= max ? 'warn' : 'ok'), id: 'site-plan-note' },
    '요금제 ' + (PLAN_LABEL[S.company.plan] || S.company.plan) + ' · 등록 현장 ' + sites.length + ' / ' + max + '곳'
    + (sites.length >= max ? ' — 한도에 도달했습니다. 새 현장을 등록하면 요금제 한도 안내와 함께 등록이 막힙니다(상위 요금제 전환 필요).' : '')));

  // 현장 등록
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
      company_id: S.company.id,
      name,
      owner: f.owner.value.trim() || null,
      addr: f.addr.value.trim() || null,
      start_date: f.start_date.value || null,
      end_date: f.end_date.value || null,
      status: f.status.value,
      safety_budget: Math.max(0, Math.round(unc(f.safety_budget.value))),
      wbs: wv.wbs,
      order_kind: f.order_kind.value,
      safety_manage: f.order_kind.value === '관급',
      site_phase: f.status.value === '준공' ? '준공 완료' : '진행 중',
      done_date: f.status.value === '준공' ? (f.end_date.value || today()) : null,
    }).select('id');
    // 도급금액은 본사·대표만 보는 표에 따로 저장한다. 실패하면 방금 만든 빈 현장을 되돌린다.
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
    await reloadNow();
  } }, '현장 등록');

  // 대표 · 보기 전용 — 현장 등록 폼은 본사만 본다
  if (!isExec()) box.append(el('section', { class: 'card' },
    el('h2', null, '현장 등록'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, 'Starter 요금제는 현장을 2곳까지 등록할 수 있습니다. 한도를 넘으면 DB가 막고 그 안내 문구를 그대로 보여 줍니다.'),
    el('div', { class: 'row' },
      el('label', { class: 'f', style: 'flex:2 1 240px' }, '현장명 *', f.name), el('label', { class: 'f' }, '건축주·발주처', f.owner),
      el('label', { class: 'f' }, '진행 상태', f.status)),
    el('div', { class: 'row' },
      el('label', { class: 'f', style: 'flex:2 1 240px' }, '현장 소재지', f.addr), el('label', { class: 'f' }, '도급금액 (원)', f.amount)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '착공일', f.start_date), el('label', { class: 'f' }, '준공예정일', f.end_date),
      el('label', { class: 'f' }, '발주 구분', f.order_kind),
      el('label', { class: 'f' }, '안전관리비 계상액 (원)', f.safety_budget)),
    el('div', { class: 'f' }, el('div', { style: 'font-size:var(--fs-sm);font-weight:700;color:var(--sub)' }, '공종·비중 (공정률 계산용, 합계 100%)'),
      el('div', { class: 'sub', style: 'margin:2px 0 6px' }, '내역서 금액 비율로 정하세요. 소장이 주 1회 공종별 진척(%)을 체크하면 비중을 곱해 전체 공정률이 자동 계산됩니다. 등록 후 [공종·비중 설정]으로 고칠 수 있습니다.'), wbEd.node),
    el('div', { class: 'row', style: 'margin-top:8px' }, addBtn)));

  // 현장 목록 + 소장 배정
  const listCard = el('section', { class: 'card' }, el('h2', null, '등록 현장 (' + sites.length + '곳)'));
  if (!sites.length) listCard.append(el('div', { class: 'empty' }, '등록된 현장이 없습니다.'));
  for (const s of sites) {
    const mgrs = managersOfSite(s.id);
    const candidates = managerMembers().filter(m => !mgrs.some(x => x.member.id === m.id));
    const msel = el('select', { 'aria-label': s.name + ' 배정할 소장 선택', style: 'width:auto;min-width:170px' },
      candidates.length ? candidates.map(m => el('option', { value: m.id }, m.name + (m.phone ? ' · ' + m.phone : ''))) : el('option', { value: '' }, '배정할 소장 없음'));
    const assignBtn = el('button', { type: 'button', class: 'btn sm dark', disabled: candidates.length === 0, onclick: async () => {
      if (!msel.value) return;
      const { data, error } = await sb.from('site_managers').insert({ company_id: S.company.id, site_id: s.id, member_id: msel.value }).select('id');
      if (error) { flash('소장을 배정하지 못했습니다: ' + errorText(error), 'bad'); return; }
      if (!data || !data.length) { flash('소장을 배정할 권한이 없습니다.', 'bad'); return; }
      flash(siteName(s.id) + '에 ' + ((memberById(msel.value) || {}).name || '소장') + ' 소장을 배정했습니다.');
      await reloadNow();
    } }, '소장 배정');

    listCard.append(el('div', { style: 'padding:12px 0;border-bottom:1px solid var(--line)', 'data-site-id': s.id },
      el('div', { class: 'row between' },
        el('div', null, el('b', { style: 'font-size:16px' }, s.name), ' ',
          el('span', { class: 'chip' + (s.status === '진행' ? ' ok' : '') }, s.status), ' ',
          el('span', { class: 'sub' }, won(s.amount))),
        el('div', { class: 'row', style: 'gap:6px' },
          isExec() ? null : el('button', { type: 'button', class: 'btn sm', onclick: () => openSiteWbs(s) }, '공종·비중 설정'),
          isExec() ? null : el('button', { type: 'button', class: 'btn sm bad', onclick: async () => {
            if (!window.confirm('[' + s.name + '] 현장을 지울까요? 이 현장의 작업일보·경비·안전관리비 기록도 함께 지워집니다.')) return;
            const { data, error } = await sb.from('sites').delete().eq('id', s.id).select('id');
            if (error) { flash('현장을 지우지 못했습니다: ' + errorText(error), 'bad'); return; }
            if (!data || !data.length) { flash('현장을 지울 권한이 없습니다.', 'bad'); return; }
            flash(s.name + ' 현장을 지웠습니다.');
            await reloadNow();
          } }, '현장 삭제'))),
      el('div', { class: 'sub', style: 'margin-top:4px' },
        ['건축주 ' + (s.owner || '—'), s.addr || '주소 미입력',
          '착공 ' + (s.start_date ? dshort(s.start_date) : '—'), '준공예정 ' + (s.end_date ? dshort(s.end_date) : '—'),
          '안전관리비 계상 ' + won(s.safety_budget), '도급 ' + won(s.amount)].join(' · ')),
      policyBox(s),
      el('div', { class: 'sub', style: 'margin-top:2px' }, '공종·비중: ' + wbsOf(s).map(x => x.n + ' ' + x.w + '%').join(' · ') + (Array.isArray(s.wbs) && s.wbs.length ? '' : ' (기본 틀)')),
      el('div', { class: 'row', style: 'margin-top:8px;align-items:center' },
        el('span', { class: 'sub', style: 'font-weight:700' }, '배정 소장:'),
        mgrs.length ? mgrs.map(x => el('span', { class: 'chip warn' }, x.member.name + ' 소장 ',
          isExec() ? null : el('button', { type: 'button', class: 'btn sm bad', style: 'min-height:28px;padding:0 8px;margin-left:4px', 'aria-label': x.member.name + ' 소장 배정 해제', onclick: async () => {
            const { error } = await sb.from('site_managers').delete().eq('id', x.assignment.id).select('id');
            if (error) { flash('배정을 해제하지 못했습니다: ' + errorText(error), 'bad'); return; }
            flash(x.member.name + ' 소장의 ' + s.name + ' 배정을 해제했습니다.');
            await reloadNow();
          } }, '해제'))) : el('span', { class: 'sub' }, '없음'),
        (!isExec() && candidates.length) ? msel : null, (!isExec() && candidates.length) ? assignBtn : null)));
  }
  box.append(listCard);

  // 구성원 초대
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
    const { data, error } = await sb.rpc('add_company_member', {
      p_company_id: S.company.id, p_email: email, p_role: mem.role.value,
      p_name: mem.name.value.trim() || null, p_phone: mem.phone.value.trim() || null,
    });
    invBtn.disabled = false; invBtn.textContent = '구성원 추가';
    if (error) { flash(errorText(error), 'bad'); return; }
    const roleKo = mem.role.value === 'hq' ? '본사' : mem.role.value === 'exec' ? '대표(보기 전용)' : '현장소장';
    flash((mem.name.value.trim() || email) + ' 님을 ' + roleKo + '(으)로 추가했습니다.' + (mem.role.value === 'manager' ? ' [계약 관리 → 원도급 계약]의 현장 목록에서 소장을 배정하세요.' : ''));
    await reloadNow();
  } }, '구성원 추가');

  const members = S.data.members || [];
  box.append(el('section', { class: 'card' },
    el('h2', null, '구성원 (' + members.length + '명)'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, '초대할 분은 먼저 같은 이메일로 공무온에 회원가입해야 합니다(이메일 인증 완료 후). 가입한 이메일을 찾아 회사 구성원으로 연결합니다.'),
    members.length ? table(['이름', '역할', '연락처', '상태', ''], members.map(m => el('tr', null,
      td(m.name + (m.user_id === S.user.id ? ' (나)' : '')), td(m.role === 'hq' ? '본사 (hq)' : m.role === 'exec' ? '대표 · 보기 전용 (exec)' : '현장소장 (manager)'), td(m.phone || '—'), td(m.active === false ? '사용 중지' : '사용 중'), td(m.user_id === S.user.id || isExec() ? '' : memberSwitch(m))))) : el('div', { class: 'empty' }, '구성원이 없습니다.'),
    isExec() ? null : el('h3', null, '구성원 추가 (이메일로 찾기)'),
    isExec() ? null : el('div', { class: 'row' },
      el('label', { class: 'f' }, '가입 이메일 *', mem.email), el('label', { class: 'f' }, '이름', mem.name),
      el('label', { class: 'f' }, '연락처', mem.phone), el('label', { class: 'f' }, '역할', mem.role)),
    isExec() ? null : el('div', { class: 'row', style: 'margin-top:8px' }, invBtn,
      el('span', { class: 'sub', style: 'flex:1 1 220px' }, '예: 현장소장 계정이 먼저 회원가입(이메일 확인)을 마친 뒤 여기서 이메일로 추가하면 됩니다.'))));
  return box;
}

/* ===================== 근로자 ===================== */

export function viewWorkers() {
  const box = col();
  const sites = mySites();
  const viewAll = isHQ() || isExec();
  const siteOpt = viewAll
    ? el('select', { id: 'wk-site' }, el('option', { value: '' }, '주 현장 없음'), allSites().map(s => el('option', { value: s.id, selected: s.id === S.masters.workerSite }, s.name)))
    : el('select', { id: 'wk-site' }, sites.map(s => el('option', { value: s.id, selected: s.id === (S.masters.workerSite || (sites[0] && sites[0].id)) }, s.name)));
  if (!viewAll) { if (!S.masters.workerSite || !sites.some(s => s.id === S.masters.workerSite)) S.masters.workerSite = sites[0] ? sites[0].id : ''; }
  siteOpt.value = viewAll ? (S.masters.workerSite || '') : S.masters.workerSite;
  siteOpt.addEventListener('change', e => { S.masters.workerSite = e.target.value; });

  const f = {
    name: el('input', { id: 'wk-name', placeholder: '이름' }),
    job: el('input', { id: 'wk-job', placeholder: '직종 (예: 철근공)' }),
    pay_type: el('select', { id: 'wk-pay' }, WORKER_PAY_TYPES.map(v => el('option', { value: v }, v === '사무소' ? '사무소(인력사무소)' : v))),
    org: el('input', { id: 'wk-org', placeholder: '소속(인력사무소·업체명, 직영이면 비움)' }),
    wage: moneyInput({ id: 'wk-wage', placeholder: '일당 (예: 240,000)' }),
    phone: el('input', { id: 'wk-phone', placeholder: '010-0000-0000', inputmode: 'tel' }),
    birth: el('input', { id: 'wk-birth', type: 'date' }),
  };
  let regBusy = false;
  const siteNameOf = id => { const s = (allSites().find(x => x.id === id) || mySites().find(x => x.id === id) || {}); return s.name || ''; };
  const addBtn = el('button', { type: 'button', class: 'btn', id: 'wk-add' }, '근로자 등록');
  const addContractBtn = el('button', { type: 'button', class: 'btn pri', id: 'wk-add-contract', title: '등록한 근로자를 그 현장·이 달 근로계약서 작성 폼에 바로 불러옵니다' }, '등록 후 바로 근로계약서 작성');
  // v=20261230-6 — 근로자 등록과 해당 현장 근로계약서 작성을 한 번에 (원스톱)
  const registerWorker = async thenContract => {
    if (regBusy) return;
    const name = f.name.value.trim();
    if (!name) { flash('근로자 이름을 입력해 주세요.', 'warn'); f.name.focus(); return; }
    const siteId = siteOpt.value || '';
    if (!isHQ() && !siteId) { flash('배정된 현장이 없어 신규 등록할 수 없습니다.', 'warn'); return; }
    const payType = f.pay_type.value;
    const payload = {
      company_id: S.company.id, name, job: f.job.value.trim() || null, pay_type: payType,
      org: payType === '직영' ? '직영' : (f.org.value.trim() || payType),
      wage: Math.max(0, Math.round(unc(f.wage.value))),
      phone: f.phone.value.trim() || null, birth: f.birth.value || null,
      site_id: siteId || null,
    };
    if (!isHQ()) { payload.from_site = siteId; payload.from_by = who(); }
    regBusy = true;
    addBtn.disabled = true; addContractBtn.disabled = true;
    const pressed = thenContract ? addContractBtn : addBtn;
    const label0 = pressed.textContent;
    pressed.textContent = '등록 중…';
    const res = await createWorker(payload);
    regBusy = false;
    addBtn.disabled = false; addContractBtn.disabled = false; pressed.textContent = label0;
    if (!res.ok) { flash('근로자를 등록하지 못했습니다: ' + res.message, 'bad'); return; }
    flash(name + ' 님을 근로자 명부에 등록했습니다.' + (thenContract ? ' 이어서 ' + (siteNameOf(siteId) || '현장') + ' 근로계약서를 작성합니다.' : ''));
    await reloadNow();
    if (thenContract) {
      const created = (S.data.workers || []).find(w => w.id === res.id)
        || Object.assign({ id: res.id || ('new-' + Date.now()), active: true, addr: null, bank: null, acct: null, holder: null }, payload);
      const month = today().slice(0, 7);
      openContractModal(created, month, siteId || created.site_id || '', null);
    }
  };
  addBtn.addEventListener('click', () => registerWorker(false));
  addContractBtn.addEventListener('click', () => registerWorker(true));

  // 대표 · 보기 전용 — 근로자 등록 폼은 숨김
  if (!isExec()) box.append(el('section', { class: 'card' },
    el('h2', null, '근로자 등록'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, ((isHQ() || isExec())
      ? '회사 공용 근로자 명부입니다. 여기서 등록한 근로자는 모든 현장의 출역 입력에서 고를 수 있습니다.'
      : '현장소장이 등록하는 근로자는 [등록 현장]에 연결되어 본사 확인 대상이 됩니다(현장 신규 등록).') + ' 등록과 동시에 그 현장 근로계약서까지 쓰려면 [등록 후 바로 근로계약서 작성]을 누르세요.'),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '이름 *', f.name), el('label', { class: 'f' }, '직종', f.job), el('label', { class: 'f' }, '소속 구분', f.pay_type),
      el('label', { class: 'f' }, '소속(사무소·업체명)', f.org)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '기본 일당 (원)', f.wage), el('label', { class: 'f' }, '연락처', f.phone), el('label', { class: 'f' }, '생년월일', f.birth),
      el('label', { class: 'f' }, isHQ() ? '주 현장 (선택)' : '등록 현장 *', siteOpt)),
    el('div', { class: 'row', style: 'margin-top:8px' }, addBtn, addContractBtn)));

  const workers = S.data.workers || [];
  const card = el('section', { class: 'card flat', id: 'wk-roster-card' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '근로자 명부 (' + workers.length + '명) · 회사 전체'),
      el('div', { class: 'sub' }, '회사 전체 명부는 기본으로 접혀 있습니다 — 아래 [근로계약서] 목록은 선택한 현장에 배정·출역·계약 이력이 있는 인원만 먼저 보여 줍니다.' + ((isHQ() || isExec()) ? '' : ' 연락처는 내 현장에 소속되거나 출역한 근로자만 보입니다.'))));
  if (!workers.length) card.append(el('div', { class: 'empty' }, '등록된 근로자가 없습니다.'));
  else card.append(el('details', { id: 'wk-roster-all' },
    el('summary', null, '회사 전체 근로자 명부 보기 (' + workers.length + '명)'),
    table(['이름', '직종', '구분', '소속', '일당', '연락처', '등록 경로', ''], workers.map(w => el('tr', null,
      td(el('b', null, w.name)), td(w.job || '—'), td(w.pay_type), td(w.org || '—'), td(num(w.wage), 'n'), td(w.phone || '—'),
      td(w.from_site ? chips([['warn', '현장 신규 등록']]) : '본사'),
      td(isHQ() && !isExec() ? el('button', { type: 'button', class: 'btn sm bad', 'aria-label': w.name + ' 삭제', onclick: async () => {
        if (!window.confirm(w.name + ' 님을 근로자 명부에서 지울까요?')) return;
        const { data, error } = await sb.from('workers').delete().eq('id', w.id).select('id');
        if (error) { flash('지우지 못했습니다: ' + errorText(error), 'bad'); return; }
        if (!data || !data.length) { flash('지울 권한이 없습니다.', 'bad'); return; }
        flash(w.name + ' 님을 명부에서 지웠습니다.');
        await reloadNow();
      } }, '삭제') : ''))))));
  box.append(card);
  return box;
}

/* ===================== 장비 ===================== */

export function viewEquipment() {
  const box = col();
  const sites = mySites();
  const viewAll = isHQ() || isExec();
  const siteOpt = viewAll
    ? el('select', { id: 'eq-site' }, el('option', { value: '' }, '주 현장 없음'), allSites().map(s => el('option', { value: s.id, selected: s.id === S.masters.equipSite }, s.name)))
    : el('select', { id: 'eq-site' }, sites.map(s => el('option', { value: s.id, selected: s.id === (S.masters.equipSite || (sites[0] && sites[0].id)) }, s.name)));
  if (!viewAll) { if (!S.masters.equipSite || !sites.some(s => s.id === S.masters.equipSite)) S.masters.equipSite = sites[0] ? sites[0].id : ''; }
  siteOpt.value = viewAll ? (S.masters.equipSite || '') : S.masters.equipSite;
  siteOpt.addEventListener('change', e => { S.masters.equipSite = e.target.value; });

  const KINDS = ['굴착기', '지게차', '기중기', '덤프트럭', '카고크레인', '고소작업차', '사다리차', '콘크리트펌프', '살수차', '기타'];
  const f = {
    kind: el('input', { id: 'eq-kind', placeholder: '예: 굴착기', list: 'eq-kind-list' }),
    spec: el('input', { id: 'eq-spec', placeholder: '규격 (예: 0.6㎥, 25t)' }),
    reg_no: el('input', { id: 'eq-reg', placeholder: '등록번호/차량번호' }),
    vendor: venIn({ id: 'eq-vendor', placeholder: '업체명' }, '장비'),
    day_rate: moneyInput({ id: 'eq-day', placeholder: '1일 임대료 (원)' }),
    monthly: el('input', { id: 'eq-monthly', type: 'checkbox' }),
    month_rate: moneyInput({ id: 'eq-month', placeholder: '월대 금액 (원)' }),
    op_name: el('input', { id: 'eq-op', placeholder: '운전원 이름' }),
    op_phone: el('input', { id: 'eq-opphone', placeholder: '운전원 연락처', inputmode: 'tel' }),
  };
  const datalist = el('datalist', { id: 'eq-kind-list' }, KINDS.map(k => el('option', { value: k })));

  const addBtn = el('button', { type: 'button', class: 'btn pri', id: 'eq-add', onclick: async () => {
    const kind = f.kind.value.trim();
    if (!kind) { flash('장비 종류를 입력해 주세요.', 'warn'); f.kind.focus(); return; }
    const siteId = siteOpt.value || '';
    if (!isHQ() && !siteId) { flash('배정된 현장이 없어 신규 등록할 수 없습니다.', 'warn'); return; }
    const payload = {
      company_id: S.company.id, kind, spec: f.spec.value.trim() || null, reg_no: f.reg_no.value.trim() || null,
      vendor: f.vendor.value.trim() || null,
      day_rate: Math.max(0, Math.round(unc(f.day_rate.value))), monthly: !!f.monthly.checked,
      month_rate: Math.max(0, Math.round(unc(f.month_rate.value))),
      op_name: f.op_name.value.trim() || null, op_phone: f.op_phone.value.trim() || null,
      site_id: siteId || null,
    };
    if (!isHQ()) { payload.from_site = siteId; payload.from_by = who(); }
    addBtn.disabled = true; addBtn.textContent = '등록 중…';
    const res = await createEquipment(payload);
    addBtn.disabled = false; addBtn.textContent = '장비 등록';
    if (!res.ok) { flash('장비를 등록하지 못했습니다: ' + res.message, 'bad'); return; }
    flash(kind + ' ' + f.spec.value.trim() + ' 장비를 명부에 등록했습니다.');
    await reloadNow();
  } }, '장비 등록');

  // 대표 · 보기 전용 — 장비 등록 폼은 숨김
  if (!isExec()) box.append(el('section', { class: 'card' },
    el('h2', null, '장비 등록'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, '회사 공용 장비 명부입니다. 건설기계·화물차의 1일 임대료나 월대 금액을 적어 두면 출역·작업일보에서 금액이 자동으로 들어갑니다.'),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '종류 *', f.kind), datalist,
      el('label', { class: 'f' }, '규격', f.spec), el('label', { class: 'f' }, '등록번호/차량번호', f.reg_no),
      el('label', { class: 'f' }, '업체명', f.vendor)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '1일 임대료 (원)', f.day_rate),
      el('label', { class: 'ck', style: 'flex:0 1 110px' }, f.monthly, '월대 여부'),
      el('label', { class: 'f' }, '월대 금액 (원)', f.month_rate),
      el('label', { class: 'f' }, '운전원', f.op_name), el('label', { class: 'f' }, '운전원 연락처', f.op_phone)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, isHQ() ? '주 현장 (선택)' : '등록 현장 *', siteOpt)),
    el('div', { class: 'row', style: 'margin-top:8px' }, addBtn)));

  const eqs = S.data.equipment || [];
  const card = el('section', { class: 'card flat' },
    el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '장비 명부 (' + eqs.length + '대)'),
      (isHQ() || isExec()) ? null : el('div', { class: 'sub' }, '운전원 연락처는 내 현장에 소속되거나 투입된 장비만 보입니다.')));
  if (!eqs.length) card.append(el('div', { class: 'empty' }, '등록된 장비가 없습니다.'));
  else card.append(table(['종류', '규격', '등록번호', '업체', '1일 임대료', '월대', '운전원', '등록 경로', ''], eqs.map(q => el('tr', null,
    td(el('b', null, q.kind)), td(q.spec || '—'), td(q.reg_no || '—'), td(q.vendor || '—'),
    td(q.monthly ? '—' : num(q.day_rate), 'n'), td(q.monthly ? num(q.month_rate) + '원' : '—', 'n'),
    td((q.op_name || '—') + (q.op_phone ? ' · ' + q.op_phone : '')),
    td(q.from_site ? chips([['warn', '현장 신규 등록']]) : '본사'),
    td(el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
      el('button', { type: 'button', class: 'btn sm', id: 'eq-view-' + q.id, 'aria-label': (q.kind + ' ' + (q.spec || '')).trim() + ' 건설기계 임대차계약서 보기', onclick: () => openEquipContractModal(q.id) }, '계약서 보기'),
      isHQ() && !isExec() ? el('button', { type: 'button', class: 'btn sm bad', 'aria-label': q.kind + ' 삭제', onclick: async () => {
        if (!window.confirm(q.kind + ' ' + (q.reg_no || '') + ' 장비를 지울까요?')) return;
        const { data, error } = await sb.from('equipment').delete().eq('id', q.id).select('id');
        if (error) { flash('지우지 못했습니다: ' + errorText(error), 'bad'); return; }
        if (!data || !data.length) { flash('지울 권한이 없습니다.', 'bad'); return; }
        flash('장비를 명부에서 지웠습니다.');
        await reloadNow();
      } }, '삭제') : null))))));
  box.append(card);
  return box;
}
