// 공무·정산 탭 — 협력업체(외주)는 subcon.js, 현장 원가는 cost.js, 여기는 안전관리비 사용 내역 + 증빙(개인보호구 5종 / 시설·기타 4종) Storage 업로드·Signed URL 미리보기
import { S } from '../state.js';
import { sb } from '../client.js';
import { errorText } from '../client.js';
import { insertSafetyItem, setSafetyStatus, deleteSafetyItem } from '../data.js';
import { el, col, stat, dlabel, today, won, num, unc, moneyInput, flash } from '../util.js';
import { isHQ, mySites, siteById, siteName, safetyItemsOf, safeMissing, safeUsedAmount } from '../derive.js';
import { SAFE_CATS, safeDocsFor } from '../config.js';
import { signedFile } from './media.js';
import { viewSubs, venIn, refreshSubs } from './subcon.js';
import { viewCost, refreshCosts } from './cost.js';
import { render, reloadNow } from '../shell.js';

function gongmuTabs() {
  return el('div', { class: 'subtabs', role: 'group', 'aria-label': '공무·정산 구분' },
    [['safe', '안전관리비'], ['out', isHQ() ? '협력업체(외주)' : '협력업체 금액'], ['cost', '현장 원가']].map(([k, t]) => el('button', { type: 'button', 'data-gm': k, 'aria-pressed': String((S.gongmu.tab || 'safe') === k),
      onclick: () => { S.gongmu.tab = k; render(); if (k === 'out') refreshSubs(); if (k === 'cost') refreshCosts(); } }, t)));
}

export function viewGongmu() {
  const wrap = col();
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, '권한이 부여된 현장이 없습니다. 본사가 [명부·현장 관리 > 현장·소장]에서 소장을 배정하면 여기에 나타납니다.');
  if (S.gongmu.tab === 'out') return viewSubs(gongmuTabs());
  if (S.gongmu.tab === 'cost') return viewCost(gongmuTabs());
  if (!S.gongmu.site || !sites.some(s => s.id === S.gongmu.site)) S.gongmu.site = sites[0].id;
  const sid = S.gongmu.site;
  const site = siteById(sid);
  const budget = Number(site.safety_budget) || 0;
  const items = safetyItemsOf(sid).slice().sort((a, b) => (String(a.spent_date) < String(b.spent_date) ? 1 : -1));
  const used = safeUsedAmount(sid);
  const rate = budget ? Math.round(used / budget * 1000) / 10 : 0;

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 300px' },
      el('h1', { text: '공무·정산' }),
      el('div', { class: 'sub', text: '관급·사급 현장의 안전관리비 집행과 증빙을 모읍니다. 개인보호구는 5종(지급대장·착용사진 포함), 그 외 항목은 4종의 증빙이 있어야 정산에서 인정받기 쉽습니다.' })),
    el('label', { class: 'f', style: 'flex:0 1 320px' }, '현장',
      el('select', { id: 'sf-site', onchange: e => { S.gongmu.site = e.target.value; render(); } },
        sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name))))), gongmuTabs());

  // 계상액 · 집행률
  const bud = moneyInput({ id: 'sf-budget', value: num(budget), placeholder: '예: 42,000,000', disabled: isHQ() ? null : true });
  const budCard = el('section', { class: 'card' },
    el('h2', null, '안전관리비 계상액 · 집행'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, '관급 현장은 안전관리비를 따로 계상해 정산합니다. 반려된 건은 사용액에서 빼고 집행률을 계산합니다.'),
    el('div', { class: 'row', style: 'align-items:end' },
      el('label', { class: 'f' }, '계상액 (예산, 원)', bud),
      isHQ() ? el('button', { type: 'button', class: 'btn dark', id: 'sf-budget-save', onclick: async ev => {
        const v = unc(bud.value);
        ev.target.disabled = true;
        const { data, error } = await sb.from('sites').update({ safety_budget: Math.max(0, Math.round(v)) }).eq('id', sid).select('id');
        ev.target.disabled = false;
        if (error) { flash('계상액을 저장하지 못했습니다: ' + errorText(error), 'bad'); return; }
        if (!data || !data.length) { flash('권한이 없어 계상액을 저장하지 못했습니다.', 'bad'); return; }
        flash(siteName(sid) + ' 안전관리비 계상액을 ' + won(v) + '으로 저장했습니다.');
        await reloadNow();
      } }, '계상액 저장') : el('div', { class: 'sub', style: 'flex:1 1 220px' }, '계상액(예산)은 본사가 정합니다. 현장에서는 쓴 내역과 증빙만 올려 주세요.')),
    el('div', { class: 'stats', style: 'margin-top:10px' },
      stat('계상액', won(budget)), stat('누적 사용액', won(used)), stat('잔액', won(budget - used)), stat('집행률', rate + '%')),
    el('div', { style: 'height:10px;border-radius:999px;background:var(--line);overflow:hidden;margin-top:10px' },
      el('div', { style: 'height:100%;width:' + Math.min(100, Math.max(0, rate)) + '%;background:' + (rate > 100 ? 'var(--bad)' : rate >= 90 ? 'var(--warn)' : 'var(--or)') })),
    rate > 100 ? el('div', { class: 'note bad', style: 'margin-top:10px' }, '계상액을 넘었습니다. 초과분은 발주처 승인·설계변경 근거가 없으면 정산에서 불인정될 수 있습니다.') : null);
  wrap.append(budCard);

  // 사용 건 등록 (파일은 safety-docs 버킷으로 실제 업로드)
  const dateInp = el('input', { id: 'sf-date', type: 'date', value: today() });
  const catSel = el('select', { id: 'sf-cat' }, SAFE_CATS.map(c => el('option', { value: c }, c)));
  const nameInp = el('input', { id: 'sf-name', placeholder: '예: 3층 안전난간·작업발판 40m' });
  const vendorInp = venIn({ id: 'sf-vendor', placeholder: '거래처' }, '안전관리비');
  const amtInp = moneyInput({ id: 'sf-amount', placeholder: '1,860,000' });
  const memoInp = el('input', { id: 'sf-memo', placeholder: '예: 설치 전·후 사진 첨부' });
  const docBox = el('div', { class: 'col', style: 'gap:0' });
  const fileInputs = {};
  const drawDocs = () => {
    const req = safeDocsFor(catSel.value);
    const isPpe = catSel.value === '개인보호구';
    docBox.replaceChildren(
      el('div', { class: 'sub', style: 'margin:6px 0 2px;font-weight:800' }, isPpe ? '개인보호구(ppe) · 필수 증빙 5종' : '시설·기타(facility) · 필수 증빙 4종'),
      ...req.map(([k, label]) => {
        const inp = el('input', { type: 'file', accept: 'image/*,application/pdf', 'data-doc': k, 'aria-label': label + ' 파일' });
        fileInputs[k] = inp;
        return el('div', { class: 'upload-row' }, el('span', { class: 'lbl' }, label), inp);
      }));
  };
  catSel.addEventListener('change', drawDocs);
  drawDocs();

  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'sf-save', onclick: async () => {
    const name = nameInp.value.trim();
    if (!name) { flash('품명·사용 내역을 적어 주세요.', 'warn'); nameInp.focus(); return; }
    const amount = unc(amtInp.value);
    if (!amount) { flash('금액을 적어 주세요.', 'warn'); amtInp.focus(); return; }
    const reqKeys = safeDocsFor(catSel.value).map(([k]) => k);
    const files = {};
    for (const k of reqKeys) { const inp = fileInputs[k]; if (inp && inp.files && inp.files[0]) files[k] = inp.files[0]; }
    saveBtn.disabled = true; saveBtn.textContent = '업로드·저장 중…';
    const res = await insertSafetyItem({
      companyId: S.company.id, siteId: sid, spentDate: dateInp.value || today(), cat: catSel.value,
      name, vendor: vendorInp.value, amount, memo: memoInp.value, files, requiredKeys: reqKeys,
    });
    if (!res.ok) { flash(res.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '사용 내역 저장'; return; }
    if (res.missing && res.missing.length) flash('저장했습니다. 필수 증빙 ' + res.missing.length + '종이 비어 있어 [서류 누락]으로 표시됩니다.', 'warn');
    else flash('저장했습니다. 필수 증빙 ' + reqKeys.length + '종이 모두 첨부되어 [증빙 완비]입니다. 본사가 확인하면 [본사 확인]이 붙습니다.');
    await reloadNow();
  } }, '사용 내역 저장');

  wrap.append(el('section', { class: 'card' },
    el('h2', null, '안전관리비 사용 건 등록'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, '품목 분류를 바꾸면 필수 증빙이 개인보호구 5종 / 그 외 4종으로 자동으로 바뀝니다. 첨부 파일은 비공개 Storage(safety-docs 버킷, {company_id}/{site_id}/…)에 업로드됩니다.'),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '사용일자', dateInp), el('label', { class: 'f' }, '법정 사용항목', catSel),
      el('label', { class: 'f', style: 'flex:2 1 240px' }, '품명', nameInp), el('label', { class: 'f' }, '금액 (원)', amtInp)),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '거래처', vendorInp), el('label', { class: 'f', style: 'flex:3 1 260px' }, '메모', memoInp)),
    docBox,
    el('div', { class: 'row', style: 'align-items:center;margin-top:10px' }, saveBtn,
      el('span', { class: 'sub', style: 'flex:1 1 220px' }, '파일은 JPG·PNG·WEBP·HEIC·PDF, 20MB까지. 증빙이 하나라도 비면 저장은 되지만 [서류 누락] 배지가 붙습니다.'))));

  // 사용 내역 목록
  const listCard = el('section', { class: 'card flat' },
    el('div', { class: 'hd' },
      el('h2', { style: 'margin:0' }, '사용 내역 · 증빙 체크 (' + items.length + '건)'),
      el('div', { class: 'sub' }, '증빙 파일은 비공개 버킷에서 Signed URL(1시간)로 미리보기합니다.')));
  if (!items.length) listCard.append(el('div', { class: 'empty' }, '등록된 안전관리비 사용 내역이 없습니다.'));

  for (const item of items) {
    const miss = safeMissing(item);
    const req = safeDocsFor(item.cat);
    const stLabel = item.status === 'rej' ? '반려' : (miss.length ? '서류 누락' : '증빙 완비');
    const stCls = item.status === 'rej' ? 'rej' : (miss.length ? 'miss' : 'ok');
    const docsRow = el('div', { class: 'row', style: 'gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap' });
    for (const [k, label] of req) {
      const d = (item.docs || {})[k];
      docsRow.append(el('div', { class: 'row', style: 'gap:6px;align-items:center;padding:4px 8px;border:1px solid var(--line2);border-radius:10px' },
        el('span', { class: 'chip ' + (d && d.path ? 'ok' : 'bad') }, (d && d.path ? 'O ' : 'X ') + label),
        d && d.path ? signedFile('safety-docs', d.path, d.file || label, 44) : null));
    }
    const actions = el('div', { class: 'row', style: 'gap:6px;margin-top:8px;align-items:center' });
    if (isHQ()) {
      if (item.status !== 'ok') actions.append(el('button', { type: 'button', class: 'btn sm pri', onclick: async () => {
        const res = await setSafetyStatus(item, 'ok');
        if (!res.ok) flash(res.message, 'bad'); else flash('안전관리비 증빙을 확인 처리했습니다.');
        await reloadNow();
      } }, '증빙 확인'));
      if (item.status !== 'rej') actions.append(el('button', { type: 'button', class: 'btn sm', onclick: async () => {
        const res = await setSafetyStatus(item, 'rej');
        if (!res.ok) flash(res.message, 'bad'); else flash('안전관리비 항목을 반려했습니다.', 'warn');
        await reloadNow();
      } }, '반려'));
    }
    // 본사가 확인한 건은 소장이 지울 수 없다 (서버에서도 막는다)
    if (isHQ() || item.status !== 'ok') actions.append(el('button', { type: 'button', class: 'btn sm bad', onclick: async () => {
      if (!window.confirm('이 안전관리비 사용 내역과 첨부 증빙 파일을 지울까요?')) return;
      const res = await deleteSafetyItem(item);
      if (!res.ok) flash(res.message, 'bad'); else flash('사용 내역과 증빙 파일을 지웠습니다.');
      await reloadNow();
    } }, '삭제'));

    listCard.append(el('div', { style: 'padding:12px 16px;border-bottom:1px solid var(--line)', 'data-safety-id': item.id },
      el('div', { class: 'row between' },
        el('div', null, el('b', null, item.cat + ' · ' + item.name), ' ',
          el('span', { class: 'pill ' + stCls }, stLabel), ' ',
          item.status === 'ok' ? el('span', { class: 'chip ok' }, '본사 확인') : null, ' ',
          el('span', { class: 'chip' }, '증빙 ' + req.length + '종 · ' + (item.doc_type === 'ppe' ? '개인보호구(ppe)' : '시설(facility)'))),
        el('b', null, won(item.amount))),
      el('div', { class: 'sub', style: 'margin-top:4px' },
        [item.spent_date ? dlabel(item.spent_date) : '', item.vendor, item.memo].filter(Boolean).join(' · ')),
      docsRow, actions));
  }
  wrap.append(listCard);
  return wrap;
}
