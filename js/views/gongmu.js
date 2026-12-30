// 안전관리비 탭 (v4.6) — 관급·적용 현장의 안전관리비 집행과 증빙(개인보호구 5종 / 시설·기타 4종) Storage 업로드·Signed URL 미리보기
//   · 현장 정책 스위치 「안전관리비 정산 관리」가 미적용이면 누락 경고를 띄우지 않고 [정산 관리 켜기] 버튼만 제공한다 (기존 데이터 보존).
//   · v2.1 의 협력업체(외주)·현장 원가는 [기성·외주·추가공사] 탭으로 옮겼다.
import { S } from '../state.js?v=20261230-4';
import { sb, errorText } from '../client.js?v=20261230-4';
import { insertSafetyItem, setSafetyStatus, deleteSafetyItem, updateRow } from '../data.js?v=20261230-4';
import { el, col, stat, dlabel, today, won, num, vatOf, unc, moneyInput, flash } from '../util.js?v=20261230-4';
import { isHQ, isExec, mySites, siteById, siteName, safetyItemsOf, safeMissing, safeUsedAmount, safetyManaged } from '../derive.js?v=20261230-4';
import { SAFE_CATS, safeDocsFor } from '../config.js?v=20261230-4';
import { signedFile } from './media.js?v=20261230-4';
import { venIn } from './subcon.js?v=20261230-4';
import { render, reloadNow } from '../shell.js?v=20261230-4';

export function viewGongmu() {
  const wrap = col();
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, (isHQ() || isExec()) ? '등록된 현장이 없습니다. [계약 → 현장 · 원도급 등록]에서 현장을 먼저 등록해 주세요.' : '권한이 부여된 현장이 없습니다. 본사가 [계약 → 현장 · 원도급 등록]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.gongmu.site || !sites.some(s => s.id === S.gongmu.site)) S.gongmu.site = sites[0].id;
  const sid = S.gongmu.site;
  const site = siteById(sid) || {};
  const managed = safetyManaged(site);
  const items = safetyItemsOf(sid).slice().sort((a, b) => (String(a.spent_date) < String(b.spent_date) ? 1 : -1));

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' },
      el('h1', { text: '안전관리비' }),
      el('div', { class: 'sub', text: '관급 현장의 안전관리비 집행과 증빙을 모읍니다. 개인보호구는 5종(지급대장·착용사진 포함), 그 외 항목은 4종의 증빙이 있어야 정산에서 인정받기 쉽습니다.' })),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'sf-site', onchange: e => { S.gongmu.site = e.target.value; render(); } },
        sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name + (safetyManaged(s) ? '' : ' (미적용)')))))));

  /* ---------- 미적용 현장: 경고 없이 [정산 관리 켜기]만 ---------- */
  if (!managed) {
    const onBtn = (isHQ() && !isExec())
      ? el('button', { type: 'button', class: 'btn pri', id: 'sf-enable', onclick: async ev => {
          ev.target.disabled = true;
          const r = await updateRow('sites', sid, { safety_manage: true });
          ev.target.disabled = false;
          if (!r.ok) { flash(r.message, 'bad'); return; }
          flash(siteName(sid) + ' 안전관리비 정산 관리를 켰습니다.');
          await reloadNow();
        } }, '정산 관리 켜기')
      : el('span', { class: 'ksub' }, '정산 관리 적용 여부는 본사가 [계약 > 현장 · 원도급 등록]에서 켭니다.');
    wrap.append(el('section', { class: 'card', id: 'sf-off-card' },
      el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, (site.order_kind || '민간') + ' 현장 · 안전관리비 정산 관리 미적용 (선택)'), el('span', { class: 'chip' }, '미적용')),
      el('div', { class: 'sub', style: 'margin-top:6px' }, '이 현장은 안전관리비 정산 관리를 적용하지 않습니다. 안전관리비 증빙 누락 경고·배지를 띄우지 않으며, 기존에 쌓인 자료는 그대로 보존합니다. 필요하면 아래 버튼으로 켤 수 있습니다 (산업안전보건법 제72조 — 총공사금액 2,000만 원 이상 공사는 계상·정산 대상).'),
      el('div', { class: 'row', style: 'margin-top:10px;align-items:center' }, onBtn, el('span', { class: 'ksub' }, '적용으로 바꾸면 계상액·집행률·증빙 체크를 다시 씁니다.'))));
    if (items.length) {
      wrap.append(el('section', { class: 'card', id: 'sf-preserved' },
        el('details', null, el('summary', null, '보존된 기존 안전관리비 기록 ' + items.length + '건 · ' + won(safeUsedAmount(sid))),
          el('div', { class: 'sub' }, '미적용 전환 전에 등록된 기록입니다. 지우지 않고 그대로 보존합니다.'),
          items.map(it => el('div', { class: 'w', style: 'opacity:.8' }, el('div', { class: 'who' }, el('div', { class: 'nm' }, (it.cat || '') + ' · ' + it.name), el('div', { class: 'jb' }, [it.spent_date ? dlabel(it.spent_date) : '', it.vendor].filter(Boolean).join(' · '))),
            el('b', null, won(it.amount)))))));
    }
    return wrap;
  }

  /* ---------- 적용 현장 ---------- */
  const budget = Number(site.safety_budget) || 0;
  const used = safeUsedAmount(sid);
  const rate = budget ? Math.round(used / budget * 1000) / 10 : 0;

  // 계상액 · 집행률
  const bud = moneyInput({ id: 'sf-budget', value: num(budget), placeholder: '예: 42,000,000', disabled: (isHQ() && !isExec()) ? null : true });
  const budCard = el('section', { class: 'card' },
    el('h2', null, '안전관리비 계상액 · 집행'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, '관급 현장은 안전관리비를 따로 계상해 정산합니다. 반려된 건은 사용액에서 빼고 집행률을 계산합니다. 금액은 공급가 기준이며 VAT는 10% 원미만 절사입니다.'),
    el('div', { class: 'row', style: 'align-items:end' },
      el('label', { class: 'f' }, '계상액 (예산, 원)', bud),
      (isHQ() && !isExec()) ? el('button', { type: 'button', class: 'btn dark', id: 'sf-budget-save', onclick: async ev => {
        const v = unc(bud.value);
        ev.target.disabled = true;
        const { data, error } = await sb.from('sites').update({ safety_budget: Math.max(0, Math.round(v)) }).eq('id', sid).select('id');
        ev.target.disabled = false;
        if (error) { flash('계상액을 저장하지 못했습니다: ' + errorText(error), 'bad'); return; }
        if (!data || !data.length) { flash('권한이 없어 계상액을 저장하지 못했습니다.', 'bad'); return; }
        flash(siteName(sid) + ' 안전관리비 계상액을 ' + won(v) + '으로 저장했습니다.');
        await reloadNow();
      } }, '계상액 저장') : el('div', { class: 'sub', style: 'flex:1 1 220px' }, isExec() ? '계상액(예산)은 본사가 정합니다. (대표 · 보기 전용)' : '계상액(예산)은 본사가 정합니다. 현장에서는 쓴 내역과 증빙만 올려 주세요.')),
    el('div', { class: 'stats', style: 'margin-top:10px' },
      stat('계상액', won(budget)), stat('누적 사용액 (공급가)', won(used)), stat('VAT (10% 절사)', won(vatOf(used))), stat('잔액', won(budget - used)), stat('집행률', rate + '%')),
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

  // 대표 · 보기 전용 — 사용 건 등록 폼은 숨김
  if (!isExec()) wrap.append(el('section', { class: 'card' },
    el('h2', null, '안전관리비 사용 건 등록'),
    el('div', { class: 'sub', style: 'margin:-4px 0 8px' }, '품목 분류를 바꾸면 필수 증빙이 개인보호구 5종 / 그 외 4종으로 자동으로 바뀝니다. 첨부 파일은 비공개 Storage(safety-docs 버킷, {company_id}/{site_id}/…)에 업로드됩니다. 금액은 공급가 기준 — VAT(10% 원미만 절사) · 합계는 저장된 목록에서 3열로 보여 줍니다.'),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '사용일자', dateInp), el('label', { class: 'f' }, '법정 사용항목', catSel),
      el('label', { class: 'f', style: 'flex:2 1 240px' }, '품명', nameInp), el('label', { class: 'f' }, '금액 (원, 공급가)', amtInp)),
    el('div', { class: 'row' }, el('label', { class: 'f' }, '거래처', vendorInp), el('label', { class: 'f', style: 'flex:3 1 260px' }, '메모', memoInp)),
    docBox,
    el('div', { class: 'row', style: 'align-items:center;margin-top:10px' }, saveBtn,
      el('span', { class: 'sub', style: 'flex:1 1 220px' }, '파일은 JPG·PNG·WEBP·HEIC·PDF, 20MB까지. 증빙이 하나라도 비면 저장은 되지만 [서류 누락] 배지가 붙습니다.'))));

  // 사용 내역 목록
  const listCard = el('section', { class: 'card flat' },
    el('div', { class: 'hd' },
      el('h2', { style: 'margin:0' }, '사용 내역 · 증빙 체크 (' + items.length + '건)'),
      el('div', { class: 'sub' }, '증빙 파일은 비공개 버킷에서 Signed URL(1시간)로 미리보기합니다. 금액은 공급가 · VAT(10% 절사) · 합계 3열로 표시합니다.')));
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
    if (isHQ() && !isExec()) {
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
    if (!isExec() && (isHQ() || item.status !== 'ok')) actions.append(el('button', { type: 'button', class: 'btn sm bad', onclick: async () => {
      if (!window.confirm('이 안전관리비 사용 내역과 첨부 증빙 파일을 지울까요?')) return;
      const res = await deleteSafetyItem(item);
      if (!res.ok) flash(res.message, 'bad'); else flash('사용 내역과 증빙 파일을 지웠습니다.');
      await reloadNow();
    } }, '삭제'));

    const amt = Number(item.amount) || 0;
    listCard.append(el('div', { style: 'padding:12px 16px;border-bottom:1px solid var(--line)', 'data-safety-id': item.id },
      el('div', { class: 'row between' },
        el('div', null, el('b', null, item.cat + ' · ' + item.name), ' ',
          el('span', { class: 'pill ' + stCls }, stLabel), ' ',
          item.status === 'ok' ? el('span', { class: 'chip ok' }, '본사 확인') : null, ' ',
          el('span', { class: 'chip' }, '증빙 ' + req.length + '종 · ' + (item.doc_type === 'ppe' ? '개인보호구(ppe)' : '시설(facility)'))),
        el('b', null, '공급가 ' + won(amt) + ' · VAT ' + num(vatOf(amt)) + ' · 합계 ' + num(amt + vatOf(amt)))),
      el('div', { class: 'sub', style: 'margin-top:4px' },
        [item.spent_date ? dlabel(item.spent_date) : '', item.vendor, item.memo].filter(Boolean).join(' · ')),
      docsRow, actions));
  }
  wrap.append(listCard);
  return wrap;
}
