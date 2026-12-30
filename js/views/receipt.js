// 영수증 탭 (v2.1) — 거래명세서·영수증·계약서 사진 → 품목·단가 확인(실행예산 단가 대조) → [실행예산에 반영] 2단계 안전장치
//   · 사진을 올리면 품목·수량·단가를 사용자가 눈으로 확인·입력한다 (자동 추출 OCR 은 아직 없음 — 지어내지 않는다).
//   · [문서 저장] = 확인 중(review) → 사용자가 확인한 뒤 [실행예산에 반영] 을 눌러야만 집행에 들어간다 (무단 자동 반영 금지).
//   · 반영은 서버 RPC(reflect_receipt_doc): 자재비 → materials, 외주비 → 외주 계약 + 확정 기성. 본사 승인은 확인 탭.
import { S } from '../state.js?v=20261231-1';
import { uploadDocPhoto, insertReceiptDoc, deleteReceiptDoc, reflectReceiptDoc, uploadReceiptAndInsert, getSignedUrl } from '../data.js?v=20261231-1';
import { el, col, stat, table, td, chips, dlabel, dshort, today, won, num, vatOf, unc, moneyInput, flash, dlabel as dl } from '../util.js?v=20261231-1';
import { isHQ, isExec, mySites, siteById, siteName, logBySiteDate } from '../derive.js?v=20261231-1';
import { RECEIPT_DOC_TYPES, RECEIPT_TARGETS, RECEIPT_STATUS, EXP_CATS, EXP_PAYS } from '../config.js?v=20261231-1';
import { render, reloadNow } from '../shell.js?v=20261231-1';

const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();

export function viewReceipt() {
  // 시제품 v4.18: 현장소장은 「경비 등록 → 내가 올린 경비(공무 5분류 소계)」 화면, 본사·대표는 확인·정산 화면
  if (!isHQ() && !isExec()) return viewReceiptSojang();
  const ro = isExec();   // 대표 · 보기 전용 — 사진·문서 등록, 실행예산 반영·삭제·경비 등록 폼을 숨긴다
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, (isHQ() || ro) ? '등록된 현장이 없습니다. [계약 관리 → 원도급 계약]에서 현장을 먼저 등록해 주세요.' : '권한이 부여된 현장이 없습니다. 본사가 [계약 관리 → 원도급 계약]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.receipt.site || !sites.some(s => s.id === S.receipt.site)) S.receipt.site = sites[0].id;
  const sid = S.receipt.site;
  const site = siteById(sid) || {};
  if (!S.receipt.form) S.receipt.form = blankForm();
  const f = S.receipt.form;
  const wrap = col();

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' }, el('h1', { text: '영수증' }),
      el('div', { class: 'sub' }, '거래명세서·영수증·계약서를 사진으로 남기고, 품목·단가를 눈으로 확인한 뒤 [실행예산에 반영]을 누릅니다. 실행예산 단가를 넘는 품목은 그 자리에서 경고합니다.')),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'rc-site', onchange: e => { S.receipt.site = e.target.value; S.receipt.form = null; render(); } },
        sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name))))));

  const budgetItems = S.data.budgetItems.filter(b => b.site_id === sid);
  const findBudget = (name, spec) => {
    const n = norm(name), sp = norm(spec);
    return budgetItems.find(b => norm(b.name) === n && (sp ? norm(b.spec) === sp : true)) || budgetItems.find(b => norm(b.name) === n) || null;
  };
  const rowOf = it => {
    const b = findBudget(it.name, it.spec);
    const qty = Number(it.qty) || 0, price = Number(it.price) || 0, amount = Math.round(qty * price);
    const budget = b ? Number(b.unit_price) || 0 : null;
    const over = budget != null && budget > 0 && price > budget;
    return { ...it, qty, price, amount, budget, over, overAmt: over ? Math.round((price - budget) * qty) : 0 };
  };

  /* ---------- 새 문서 (사진 + 내용 확인) ---------- */
  const card = el('section', { class: 'card', id: 'rc-new' }, el('h2', null, '① 영수증·계약서 사진 → 품목·단가 확인'));
  const photoBox = el('div', { style: 'margin:6px 0 10px' });
  const drawPhoto = () => {
    photoBox.replaceChildren();
    if (f.photoPreview) {
      photoBox.append(el('img', { src: f.photoPreview, alt: '올린 문서 사진', style: 'width:100%;max-height:280px;object-fit:contain;border-radius:12px;border:1px solid var(--line2);background:#F6F7F9' }),
        el('div', { class: 'row', style: 'margin-top:6px;align-items:center' }, el('span', { class: 'chip ok' }, '✓ 사진 첨부됨'), el('span', { class: 'ksub' }, f.photoFile ? f.photoFile.name : '')));
    } else {
      const inp = el('input', { type: 'file', accept: 'image/*', id: 'rc-photo', 'data-input': 'receiptPhoto', 'aria-label': '영수증·계약서 사진',
        onchange: ev => { const x = ev.target.files && ev.target.files[0]; if (!x) return; f.photoFile = x; f.photoPreview = URL.createObjectURL(x); render(); } });
      photoBox.append(el('label', { class: 'photo-drop', for: 'rc-photo' }, el('b', null, '사진 올리기 (카메라 · 파일)'), el('span', null, '거래명세서 · 영수증 · 계약서 사진 1장'), inp));
    }
  };
  drawPhoto();
  card.append(photoBox);

  const setF = (k, v) => { f[k] = v; };
  const typeSel = el('select', { id: 'rc-type', 'aria-label': '문서 종류', onchange: e => { f.doc_type = e.target.value; f.target_cat = f.doc_type === 'contract' ? 'sub' : f.target_cat; render(); } },
    RECEIPT_DOC_TYPES.map(([v, l]) => el('option', { value: v, selected: f.doc_type === v }, l)));
  const targetSel = el('select', { id: 'rc-target', 'aria-label': '반영 구분', onchange: e => { f.target_cat = e.target.value; render(); } },
    RECEIPT_TARGETS.map(([v, l]) => el('option', { value: v, selected: f.target_cat === v }, l)));
  const titleInp = el('input', { id: 'rc-title', placeholder: '예: 철근 거래명세서 / 전기 외주계약서', value: f.title || '', oninput: e => { f.title = e.target.value; } });
  const supInp = el('input', { id: 'rc-supplier', placeholder: '예: 대성철강(주)', value: f.supplier || '', oninput: e => { f.supplier = e.target.value; } });
  const noInp = el('input', { id: 'rc-docno', placeholder: '문서번호', value: f.doc_no || '', oninput: e => { f.doc_no = e.target.value; } });
  const dateInp = el('input', { id: 'rc-date', type: 'date', value: f.doc_date || today(), onchange: e => { f.doc_date = e.target.value; } });
  card.append(el('div', { class: 'row' },
    el('label', { class: 'f' }, '문서 종류', typeSel), el('label', { class: 'f' }, '반영 구분', targetSel),
    el('label', { class: 'f', style: 'flex:2 1 240px' }, '제목', titleInp),
    el('label', { class: 'f' }, '공급처 (수급인)', supInp), el('label', { class: 'f' }, '문서번호', noInp), el('label', { class: 'f' }, '작성일', dateInp)));

  const isContract = f.doc_type === 'contract';
  if (isContract) {
    const amt = moneyInput({ id: 'rc-amount', value: f.amount ? num(f.amount) : '', placeholder: '계약금액 (원, 부가세 별도)', 'aria-label': '계약금액', onchange: e => { f.amount = unc(e.target.value); } });
    const period = el('input', { id: 'rc-period', placeholder: '예: 2027-01-05 ~ 2027-03-20', value: (f.fields && f.fields.period) || '', oninput: e => { f.fields = { ...(f.fields || {}), period: e.target.value }; } });
    const terms = el('input', { id: 'rc-terms', placeholder: '예: 착공 30% · 중도금 40% · 준공 30%', value: (f.fields && f.fields.terms) || '', oninput: e => { f.fields = { ...(f.fields || {}), terms: e.target.value }; } });
    card.append(el('div', { class: 'row', style: 'margin-top:8px' },
      el('label', { class: 'f' }, '계약금액 (원)', amt), el('label', { class: 'f', style: 'flex:2 1 220px' }, '공사기간', period), el('label', { class: 'f', style: 'flex:2 1 220px' }, '지급조건', terms)));
    const subB = S.data.budgets.find(b => b.site_id === sid && b.cat === 'sub');
    if (subB) {
      const over = Number(f.amount) > Number(subB.budget);
      card.append(el('div', { class: 'note ' + (over ? 'bad' : 'ok'), id: 'rc-contract-check', style: 'margin-top:8px' },
        '외주비 실행예산 ' + won(subB.budget) + ' · 계약금액 ' + won(f.amount || 0) + (over ? ' → 실행예산 초과 +' + won(Number(f.amount) - Number(subB.budget)) + ' — 승인·확인 후 반영하세요.' : ' → 실행예산 이내')));
    } else card.append(el('div', { class: 'ksub', style: 'margin-top:8px' }, '이 현장에 외주비 실행예산이 없어 단가 대조는 건너뜁니다 — 기성 탭에서 실행예산을 먼저 넣으면 초과 경고가 보입니다.'));
  } else {
    // 품목 표 (사용자가 눈으로 확인·입력)
    const items = f.items || [];
    const rows = items.map((it, i) => {
      const r = rowOf(it);
      const cell = (key, props) => el('input', Object.assign({ 'aria-label': (it.name || ('품목 ' + (i + 1))) + ' ' + key, value: it[key] != null ? String(it[key]) : '', style: 'min-width:70px',
        oninput: e => { it[key] = key === 'qty' || key === 'price' ? Number(String(e.target.value).replace(/[^\d.]/g, '')) || 0 : e.target.value; const tr = e.target.closest('tr'); if (tr) { const rr = rowOf(it); const am = tr.querySelector('.it-amt'); if (am) am.textContent = won(rr.amount); const bd = tr.querySelector('.it-bd'); if (bd) { bd.textContent = rr.budget == null ? '예산 단가 없음' : (rr.over ? '실행예산 초과 +' + fg1((rr.price - rr.budget) / rr.budget * 100) + '%' : '예산 이내'); bd.className = 'chip it-bd ' + (rr.budget == null ? '' : rr.over ? 'bad' : 'ok'); } } } }, props));
      return el('tr', { 'data-item': i },
        td(cell('name', { placeholder: '품목명', style: 'min-width:120px' })),
        td(cell('spec', { placeholder: '규격', style: 'min-width:70px' })),
        td(cell('qty', { type: 'number', min: '0', step: 'any', style: 'min-width:64px;text-align:right' }), 'n'),
        td(cell('unit', { placeholder: '단위', style: 'min-width:52px' }), 'n'),
        td(cell('price', { type: 'number', min: '0', step: '1000', style: 'min-width:96px;text-align:right' }), 'n'),
        td(el('b', { class: 'it-amt' }, won(r.amount)), 'n'),
        td(el('span', { class: 'chip it-bd ' + (r.budget == null ? '' : r.over ? 'bad' : 'ok') }, r.budget == null ? '예산 단가 없음' : (r.over ? '실행예산 초과 +' + fg1((r.price - r.budget) / r.budget * 100) + '%' : '예산 이내') + ' · 예산 ' + num(r.budget))),
        td(el('button', { type: 'button', class: 'btn sm bad', 'aria-label': '품목 빼기', onclick: () => { f.items.splice(i, 1); render(); } }, '빼기')));
    });
    const tot = items.reduce((s, it) => s + rowOf(it).amount, 0);
    card.append(el('div', { style: 'margin-top:10px' },
      el('div', { class: 'row between' }, el('b', null, '품목·수량·단가 확인 (사진을 보며 직접 확인·입력)'), el('span', { class: 'ksub' }, '자동 추출(OCR)은 준비 중 — 확인한 값만 저장됩니다')),
      table(['품목', '규격', '수량', '단위', '단가 (원)', '금액', '실행예산 단가 대조', ''], rows, null, [2, 4, 5]),
      el('div', { class: 'row', style: 'margin-top:8px;align-items:center' },
        el('button', { type: 'button', class: 'btn sm', id: 'rc-add-item', onclick: () => { f.items.push({ name: '', spec: '', qty: 1, unit: '개', price: 0 }); render(); } }, '+ 품목 추가'),
        el('b', { id: 'rc-total' }, '공급가 ' + won(tot) + ' · VAT ' + won(vatOf(tot)) + ' · 합계 ' + won(tot + vatOf(tot))),
        el('span', { class: 'ksub' }, '실행예산 단가표 ' + (budgetItems.length ? budgetItems.length + '품목' : '없음 — 기성 탭에서 등록')))));
  }

  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'rc-save', onclick: onSave }, '② 문서 저장 (확인 중)');
  card.append(el('div', { class: 'row', style: 'margin-top:10px;align-items:center' }, saveBtn,
    el('span', { class: 'ksub', style: 'flex:1 1 240px' }, '저장만으로는 집행에 들어가지 않습니다. 아래 최근 문서에서 내용을 다시 보고 [실행예산에 반영]을 눌러야 반영됩니다.')));
  if (!ro) wrap.append(card);

  async function onSave() {
    if (!f.supplier.trim() && !f.title.trim()) { flash('공급처나 제목을 적어 주세요.', 'warn'); return; }
    let items = [], total = 0, vat = 0, over_count = 0, over_amount = 0;
    if (!isContract) {
      items = (f.items || []).filter(it => String(it.name || '').trim() && Number(it.qty) > 0 && Number(it.price) >= 0).map(rowOf);
      if (!items.length) { flash('품목을 한 줄 이상 적어 주세요 (품목·수량·단가).', 'warn'); return; }
      total = items.reduce((s, x) => s + x.amount, 0); vat = vatOf(total);
      over_count = items.filter(x => x.over).length; over_amount = items.reduce((s, x) => s + (x.overAmt || 0), 0);
      if (!total) { flash('금액이 0입니다 — 수량·단가를 확인해 주세요.', 'warn'); return; }
    } else {
      total = Number(f.amount) || 0;
      if (!total) { flash('계약금액을 적어 주세요.', 'warn'); return; }
      vat = vatOf(total);
      const subB = S.data.budgets.find(b => b.site_id === sid && b.cat === 'sub');
      if (subB && total > Number(subB.budget)) { over_count = 1; over_amount = total - Number(subB.budget); }
    }
    saveBtn.disabled = true; saveBtn.textContent = '저장 중…';
    let photo_path = null, photo_name = null;
    if (f.photoFile) {
      const up = await uploadDocPhoto({ companyId: S.company.id, siteId: sid, file: f.photoFile });
      if (!up.ok) { flash(up.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '② 문서 저장 (확인 중)'; return; }
      photo_path = up.path; photo_name = f.photoFile.name;
    }
    const res = await insertReceiptDoc({
      company_id: S.company.id, site_id: sid, doc_type: f.doc_type, title: f.title.trim() || null, supplier: f.supplier.trim() || null,
      doc_no: f.doc_no.trim() || null, doc_date: f.doc_date || today(), target_cat: f.target_cat, total_amount: Math.round(total), vat,
      items, fields: isContract ? { ...(f.fields || {}) } : {}, photo_path, photo_name, over_count, over_amount,
    });
    if (!res.ok) { flash(res.message, 'bad'); saveBtn.disabled = false; saveBtn.textContent = '② 문서 저장 (확인 중)'; return; }
    flash('문서를 저장했습니다 — 아래 목록에서 내용을 확인한 뒤 [실행예산에 반영]을 누르세요. ' + (over_count ? '실행예산 단가 초과 ' + over_count + '건 (+' + won(over_amount) + ').' : ''));
    S.receipt.form = blankForm();
    await reloadNow();
  }

  /* ---------- 최근 문서 (확인 → [실행예산에 반영]) ---------- */
  const docs = S.data.receiptDocs.filter(d => d.site_id === sid).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const list = el('section', { class: 'card flat', id: 'rc-docs' }, el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '② 최근 문서 (' + docs.length + '건)'),
    el('div', { class: 'sub' }, '확인 중(review) 문서는 내용을 눈으로 본 뒤 [실행예산에 반영] — 반영하면 자재비는 materials, 외주비는 외주 계약·확정 기성으로 만들어집니다. 반영 후 본사 승인은 확인 탭.')));
  if (!docs.length) list.append(el('div', { class: 'empty' }, '아직 올린 영수증·계약서가 없습니다.'));
  for (const d of docs) {
    const st = d.status === 'approved' ? 'ok' : d.status === 'rejected' ? 'bad' : d.status === 'reflected' ? 'warn' : 'or';
    const items = Array.isArray(d.items) ? d.items : [];
    const box = el('div', { style: 'padding:12px 16px;border-bottom:1px solid var(--line)', 'data-doc-id': d.id });
    box.append(el('div', { class: 'row between' },
      el('div', null, el('b', null, (d.title || ((RECEIPT_DOC_TYPES.find(x => x[0] === d.doc_type) || [])[1] || d.doc_type)) + ' · ' + (d.supplier || '공급처 없음')), ' ',
        el('span', { class: 'pill ' + (d.status === 'approved' ? 'confirmed' : d.status === 'rejected' ? 'returned' : d.status === 'reflected' ? 'entered' : 'none'), id: 'doc-status-' + d.id }, RECEIPT_STATUS[d.status] || d.status), ' ',
        d.target_cat === 'sub' ? el('span', { class: 'chip' }, '외주비') : el('span', { class: 'chip' }, '자재비'),
        d.over_count ? el('span', { class: 'chip bad' }, '실행예산 단가 초과 ' + d.over_count + '건 · +' + won(d.over_amount)) : null,
        d.status === 'rejected' && d.reject_memo ? el('span', { class: 'chip bad' }, '반려: ' + d.reject_memo) : null),
      el('b', null, won(d.total_amount) + (d.vat ? ' (+VAT ' + num(d.vat) + ')' : ''))));
    box.append(el('div', { class: 'ksub', style: 'margin-top:3px' }, [d.dshort ? '' : (d.doc_date ? dl(d.doc_date) : ''), d.doc_no, '저장 ' + String(d.created_at || '').slice(0, 10)].filter(Boolean).join(' · ')));
    if (items.length) {
      const itRows = items.map(it => {
        let bud;
        if (it.budget == null) bud = '—';
        else if (it.over) bud = el('span', { class: 'chip bad' }, '+' + fg1((it.price - it.budget) / it.budget * 100) + '% · 예산 ' + num(it.budget));
        else bud = el('span', { class: 'chip ok' }, '예산 ' + num(it.budget));
        return el('tr', null, td(it.name), td(it.spec || '—'), td(num(it.qty) + ' × ' + num(it.price), 'n'), td(num(it.amount), 'n'), td(bud, 'n'));
      });
      const itTable = el('table', null,
        el('thead', null, el('tr', null, ['품목', '규격', '수량 × 단가', '금액', '실행예산 단가'].map((h, i) => el('th', { class: i >= 2 ? 'n' : null }, h)))),
        el('tbody', null, itRows));
      box.append(el('div', { style: 'margin-top:6px' }, el('div', { class: 'scroll' }, itTable)));
    }
    if (d.photo_path) {
      const th = el('img', { alt: '문서 사진', style: 'width:72px;height:72px;object-fit:cover;border-radius:8px;border:1px solid var(--line2);cursor:zoom-in;margin-top:6px' });
      getSignedUrl('receipts', d.photo_path).then(u => { th.src = u; }).catch(() => {});
      box.append(th);
    }
    const act = el('div', { class: 'row', style: 'margin-top:8px;gap:8px;align-items:center' });
    if (ro && (d.status === 'review' || d.status === 'rejected')) {
      act.append(el('span', { class: 'chip' }, d.status === 'review' ? '확인 중 (반영 전)' : '반려됨 (수정 대기)'));
    } else if (d.status === 'review' || d.status === 'rejected') {
      act.append(el('button', { type: 'button', class: 'btn pri sm', id: 'doc-reflect-' + d.id, 'data-act': 'reflect', onclick: async ev => {
        ev.target.disabled = true; ev.target.textContent = '반영 중…';
        const res = await reflectReceiptDoc(d);
        if (!res.ok) { flash(res.message, 'bad'); ev.target.disabled = false; ev.target.textContent = '실행예산에 반영'; return; }
        flash(d.target_cat === 'sub' ? '외주비 실행예산에 반영했습니다 — 외주 계약·확정 기성 1건이 만들어졌습니다.' : '자재비 실행예산에 반영했습니다 — ' + (res.result && res.result.count ? res.result.count + '품목 · ' + won(res.result.total) : '반영 완료'));
        await reloadNow();
      } }, '실행예산에 반영'),
        el('span', { class: 'ksub' }, '눈으로 확인하셨나요? 이 버튼을 눌러야 집행에 반영됩니다.'),
        el('button', { type: 'button', class: 'btn sm bad', onclick: async ev => {
          if (!window.confirm('이 문서 기록(사진 포함)을 지울까요?')) return;
          ev.target.disabled = true;
          const r = await deleteReceiptDoc(d);
          if (!r.ok) flash(r.message, 'bad'); else flash('문서를 지웠습니다.');
          await reloadNow();
        } }, '삭제'));
    } else if (d.status === 'reflected') {
      act.append(el('span', { class: 'chip warn' }, '반영 완료 · 본사 승인 대기'), el('span', { class: 'ksub' }, '반영 ' + String(d.reflected_at || '').slice(0, 16).replace('T', ' ')));
    } else if (d.status === 'approved') {
      act.append(el('span', { class: 'chip ok' }, '본사 승인 ✓'));
    }
    box.append(act);
    list.append(box);
  }
  wrap.append(list);

  /* ---------- 현장 경비 영수증 (식대·소모품 — 기존 expense_receipts) ---------- */
  const siteLogs = S.data.dailyLogs.filter(l => l.site_id === sid).slice().sort((a, b) => (a.log_date < b.log_date ? 1 : -1)).slice(0, 12);
  const expCard = el('section', { class: 'card', id: 'rc-expense' }, el('h2', null, '현장 경비 영수증 (식대·소모품)'),
    el('div', { class: 'sub' }, '작업일보가 있는 날의 현장 경비를 영수증 사진과 함께 올립니다. 본사가 [확인] 탭에서 확정·반려합니다. (경비 집행에 반영)'));
  if (ro) expCard.append(el('div', { class: 'sub', style: 'margin-top:6px' }, '현장 경비 영수증 등록은 현장소장·본사가 합니다. 아래는 최근 등록 현황입니다.'));
  else if (!siteLogs.length) expCard.append(el('div', { class: 'empty' }, '작업일보가 있는 날이 없습니다 — [현장일보] 탭에서 먼저 현장일보를 저장하세요.'));
  else {
    const exDate = el('select', { id: 'rx-date' }, siteLogs.map(l => el('option', { value: l.log_date }, dl(l.log_date) + ' · ' + (String(l.work || '').split('\n')[0].slice(0, 40) || '작업일보'))));
    const exCat = el('select', { id: 'rx-cat' }, EXP_CATS.map(c => el('option', { value: c }, c)));
    const exAmt = moneyInput({ id: 'rx-amt', placeholder: '예: 84,000' });
    const exPay = el('select', { id: 'rx-pay' }, EXP_PAYS.map(p => el('option', { value: p }, p)));
    const exMemo = el('input', { id: 'rx-memo', placeholder: '예: 형틀목공 5명 중식' });
    const exFile = el('input', { id: 'rx-file', type: 'file', accept: 'image/*,application/pdf' });
    const exBtn = el('button', { type: 'button', class: 'btn dark', id: 'rx-add', onclick: async () => {
      const v = unc(exAmt.value);
      if (!v) { flash('경비 금액을 적어 주세요.', 'warn'); exAmt.focus(); return; }
      const file = exFile.files && exFile.files[0];
      if (!file) { flash('영수증 사진(또는 PDF)을 첨부해 주세요.', 'warn'); exFile.focus(); return; }
      const log = logBySiteDate(sid, exDate.value);
      if (!log) { flash('그 날짜의 작업일보가 없습니다.', 'bad'); return; }
      exBtn.disabled = true; exBtn.textContent = '업로드 중…';
      const res = await uploadReceiptAndInsert({ companyId: S.company.id, siteId: sid, logId: log.id, date: exDate.value, cat: exCat.value, amount: v, pay: exPay.value, memo: exMemo.value.trim(), file });
      if (!res.ok) { flash(res.message, 'bad'); exBtn.disabled = false; exBtn.textContent = '영수증 등록'; return; }
      flash(exCat.value + ' ' + won(v) + ' 영수증을 등록했습니다.');
      await reloadNow();
    } }, '영수증 등록');
    expCard.append(el('div', { class: 'row' }, el('label', { class: 'f' }, '날짜 (일보)', exDate), el('label', { class: 'f' }, '항목', exCat), el('label', { class: 'f' }, '금액 (원)', exAmt),
      el('label', { class: 'f' }, '결제구분', exPay), el('label', { class: 'f', style: 'flex:2 1 200px' }, '내용', exMemo)),
      el('div', { class: 'row', style: 'margin-top:8px;align-items:end' }, el('label', { class: 'f', style: 'flex:3 1 260px' }, '영수증 사진/PDF', exFile), exBtn));
  }
  const siteReceipts = S.data.receipts.filter(r => r.site_id === sid).slice(-8).reverse();
  if (siteReceipts.length) {
    const rxRows = siteReceipts.map(r => {
      const chip = el('span', { class: 'chip ' + (r.status === 'ok' ? 'ok' : r.status === 'rej' ? 'bad' : 'warn') }, r.status === 'ok' ? '확정' : r.status === 'rej' ? '반려' : '확인 대기');
      return el('tr', null, td(dshort(r.spent_date)), td(r.cat + (r.memo ? ' · ' + r.memo : '')), td(num(r.amount), 'n'), td(chip));
    });
    expCard.append(el('div', { style: 'margin-top:8px' }, table(['날짜', '항목', '금액', '상태'], rxRows, null, [2])));
  }
  wrap.append(expCard);
  return wrap;
}

const fg1 = n => (Math.round(n * 10) / 10).toFixed(1);

function blankForm() {
  return { doc_type: 'statement', target_cat: 'mat', title: '', supplier: '', doc_no: '', doc_date: today(), amount: 0, fields: {}, items: [{ name: '', spec: '', qty: 1, unit: '개', price: 0 }], photoFile: null, photoPreview: null };
}


/* ===================== v=20261231-1 — 시제품 v4.18 「경비·영수증」(현장소장) 이식 =====================
   · ① 경비 등록 — 결제수단 → 공무 5분류(노무·자재·장비·외주·현장경비)·사용처·금액 → 영수증 사진(필수)
   · ② 내가 올린 경비 — 본사 확인 상태 · 공급가/VAT/합계 3열 · 공무 5분류 소계
   · 저장은 기존 Supabase 경로 그대로(expense_receipts · Storage receipts) — uploadReceiptAndInsert() */
const P_CATS = ['노무', '자재', '장비', '외주', '현장경비'];
const P_PAYS = [
  ['법인카드', '회사 법인카드로 결제'],
  ['개인카드 선결제', '소장 개인카드로 먼저 결제 → 본사 정산'],
  ['현금·전도금', '현금·전도금에서 지출'],
];
const P_TAXFREE = { '노무': 1 };
const pVat = (amount, cat) => {
  const t = Math.round(Number(amount) || 0);
  if (P_TAXFREE[cat]) return { supply: t, vat: 0, total: t };
  let sup = Math.round(t / 1.1), v = Math.floor(sup * 0.1);
  if (sup + v < t) { sup += 1; v = Math.floor(sup * 0.1); } else if (sup + v > t) { sup -= 1; v = Math.floor(sup * 0.1); }
  if (sup + v !== t) v = Math.max(0, t - sup);
  return { supply: sup, vat: v, total: sup + v };
};
const E_FORM = { pay: '', cat: '현장경비', amt: '', memo: '', file: null, preview: null };

function viewReceiptSojang() {
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, '권한이 부여된 현장이 없습니다. 본사가 [계약 → 현장]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.receipt.site || !sites.some(s => s.id === S.receipt.site)) S.receipt.site = sites[0].id;
  const sid = S.receipt.site;
  const site = siteById(sid) || {};
  const f = E_FORM;
  const wrap = el('div', { class: 'col', id: 'rc-sojang' });

  wrap.append(el('div', null,
    el('h1', null, '경비·영수증'),
    el('div', { class: 'sub' }, '현장에서 쓴 돈은 ', el('b', null, '결제수단'), '만 고르고 공무 분류·사용처·금액·영수증 사진을 붙이면 끝. 실행예산 대조와 승인은 본사가 합니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, '이번 현장: ', el('b', { style: 'color:var(--ink)' }, site.name || ''))));

  /* ---------- ① 경비 등록 ---------- */
  const proofBox = el('div', { class: 'proofbox' + (f.file ? ' has' : ''), id: 'expProof' });
  const drawProof = () => {
    proofBox.replaceChildren();
    proofBox.className = 'proofbox' + (f.file ? ' has' : '');
    if (f.file) {
      proofBox.append(el('img', { src: f.preview, alt: '영수증 사진' }),
        el('div', { class: 'pm' }, el('b', null, '영수증 사진 첨부됨'), el('span', null, f.file.name)),
        el('label', { class: 'btn sm filebtn' }, '다른 사진', el('input', { type: 'file', accept: 'image/*', id: 'exp-photo', 'aria-label': '영수증 사진 다시 선택', onchange: ev => onPick(ev) })),
        el('button', { type: 'button', class: 'btn sm', id: 'btn-exp-clear', onclick: () => { f.file = null; f.preview = null; render(); } }, '빼기'));
    } else {
      proofBox.append(el('div', { class: 'pm' }, el('b', null, '영수증 사진 첨부 *'), el('span', null, '사진 찍기 / 파일 선택')),
        el('label', { class: 'btn sm filebtn' }, '사진 선택', el('input', { type: 'file', accept: 'image/*', id: 'exp-photo', 'aria-label': '영수증 사진 선택', onchange: ev => onPick(ev) })));
    }
  };
  const onPick = ev => { const file = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!file) return; f.file = file; f.preview = URL.createObjectURL(file); render(); };

  const payBtns = P_PAYS.map(([v, sub], i) => el('button', { type: 'button', class: 'payseg-b', id: 'payopt-' + i, 'aria-pressed': String(f.pay === v), onclick: () => { f.pay = v; render(); } },
    el('b', null, v), el('span', null, sub)));
  const amtInp = el('input', { id: 'exAmt', type: 'number', inputmode: 'numeric', min: '0', step: '1000', value: f.amt, placeholder: '예: 38000', 'aria-label': '금액 (원 · VAT 포함)', oninput: e => { f.amt = e.target.value; } });
  const memoInp = el('input', { id: 'exMemo', type: 'text', value: f.memo, placeholder: '예: 철근공 5명 중식 (김밥·음료)', 'aria-label': '사용처 (내용)', oninput: e => { f.memo = e.target.value; } });
  const catSel = el('select', { id: 'exCat', 'aria-label': '공무 분류', onchange: e => { f.cat = e.target.value; } },
    P_CATS.map(c => el('option', { value: c, selected: f.cat === c }, c)));
  const addBtn = el('button', { type: 'button', class: 'btn pri big', id: 'btn-add-exp', style: 'width:100%', onclick: async () => {
    if (!f.pay) { flash('결제수단을 먼저 고르세요.', 'warn'); return; }
    const amt = Math.round(Number(f.amt) || 0);
    if (!(amt > 0)) { flash('금액을 입력해 주세요.', 'warn'); amtInp.focus(); return; }
    if (!String(f.memo || '').trim()) { flash('사용처(내용)를 입력해 주세요.', 'warn'); memoInp.focus(); return; }
    if (!f.file) { flash('영수증 사진을 첨부해 주세요.', 'warn'); return; }
    addBtn.disabled = true; addBtn.textContent = '등록 중…';
    const res = await uploadReceiptAndInsert({ companyId: S.company.id, siteId: sid, logId: null, date: today(), cat: f.cat, amount: amt, pay: f.pay, memo: String(f.memo).trim(), file: f.file });
    addBtn.disabled = false; addBtn.textContent = '경비 등록';
    if (!res.ok) { flash(res.message, 'bad'); return; }
    flash(f.cat + ' ' + won(amt) + ' 경비를 등록했습니다 — 본사 확인 대기로 올라갔습니다.');
    f.pay = ''; f.amt = ''; f.memo = ''; f.file = null; f.preview = null; f.cat = '현장경비';
    await reloadNow();
  } }, '경비 등록');
  drawProof();
  wrap.append(el('section', { class: 'card', id: 'sec-exp-add' },
    el('div', { class: 'sechead' }, el('span', { class: 'secbar', 'aria-hidden': 'true' }), el('span', { class: 'secnum' }, '1'),
      el('div', { class: 'sectitle' }, el('h2', { class: 'sech2' }, '경비 등록'), el('span', { class: 'secsub' }, '① 결제수단 → ② 공무 분류(노무·자재·장비·외주·현장경비)·사용처·금액 → ③ 영수증 사진')),
      el('div', { class: 'secright' }, el('span', { class: 'chip or' }, '1분 컷'))),
    el('div', { class: 'mlbl', style: 'margin-bottom:6px' }, '결제수단 *'),
    el('div', { class: 'payseg', role: 'group', 'aria-label': '결제수단' }, payBtns),
    el('div', { class: 'expform2' },
      el('label', null, '공무 분류', catSel),
      el('label', null, el('span', null, '금액 (원 · VAT 포함) *'), amtInp),
      el('label', { class: 'ex-memo' }, el('span', null, '사용처 (내용) *'), memoInp)),
    proofBox,
    el('div', { class: 'row', style: 'margin-top:12px' }, addBtn),
    el('div', { class: 'ksub', style: 'margin-top:6px' }, '공무 5분류(노무·자재·장비·외주·현장경비)만 고르면 실행예산 5분류에 그대로 귀속됩니다 — 노무는 비과세(VAT 0원), 나머지는 과세(VAT 10% 원미만 절사)입니다. 등록하면 본사 「확인·마감」으로 올라갑니다.')));

  /* ---------- ② 내가 올린 경비 ---------- */
  const list = S.data.receipts.filter(r => r.site_id === sid).slice().sort((a, b) => String(b.spent_date || '').localeCompare(String(a.spent_date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const stChip = st => st === 'ok' ? el('span', { class: 'chip ok' }, '정산 승인') : st === 'rej' ? el('span', { class: 'chip bad' }, '수정 요청') : el('span', { class: 'chip warn' }, '본사 확인 대기');
  const rows = list.map(x => {
    const cat = P_CATS.includes(x.cat) ? x.cat : '현장경비';
    const v = pVat(x.amount, cat);
    const free = !!P_TAXFREE[cat];
    return el('tr', { 'data-exp': x.id },
      el('td', null, dayFmtShort(x.spent_date)),
      el('td', null, el('span', { class: 'chip ' + (x.pay === '법인카드' ? 'or' : (x.pay === '개인카드 선결제' ? 'warn' : '')) }, x.pay || '—')),
      el('td', null, el('b', null, cat)),
      el('td', { class: 'wrap' }, x.memo || ''),
      el('td', { class: 'n' }, num(v.supply)),
      el('td', { class: 'n' }, free ? el('span', { class: 'chip ok' }, '비과세 0') : num(v.vat)),
      el('td', { class: 'n' }, el('b', null, num(v.total) + '원')),
      el('td', null, stChip(x.status)),
      el('td', null, x.receipt_path ? el('button', { type: 'button', class: 'btn sm', id: 'exp-photo-view-' + x.id, onclick: async () => { try { const u = await getSignedUrl('receipts', x.receipt_path); if (u) window.open(u, '_blank', 'noopener'); } catch (e) { flash('영수증을 열지 못했습니다.', 'warn'); } } }, '영수증') : el('span', { class: 'ksub' }, '—')));
  });
  // 공무 5분류 소계
  const map = {};
  P_CATS.forEach(c => { map[c] = { n: 0, supply: 0, vat: 0, total: 0 }; });
  list.forEach(x => { const cat = P_CATS.includes(x.cat) ? x.cat : '현장경비'; const v = pVat(x.amount, cat); map[cat].n++; map[cat].supply += v.supply; map[cat].vat += v.vat; map[cat].total += v.total; });
  const tot = { n: 0, supply: 0, vat: 0, total: 0 };
  const sumRows = P_CATS.map(c => { const r = map[c]; tot.n += r.n; tot.supply += r.supply; tot.vat += r.vat; tot.total += r.total;
    return el('tr', { 'data-cat': c }, el('td', null, el('b', null, c), P_TAXFREE[c] ? el('span', { class: 'chip ok' }, '비과세') : null), el('td', { class: 'n' }, r.n + '건'), el('td', { class: 'n' }, num(r.supply)), el('td', { class: 'n' }, num(r.vat)), el('td', { class: 'n' }, el('b', null, num(r.total)))); });
  wrap.append(el('section', { class: 'card', id: 'sec-exp-my' },
    el('div', { class: 'sechead' }, el('span', { class: 'secbar', 'aria-hidden': 'true' }), el('span', { class: 'secnum' }, '2'),
      el('div', { class: 'sectitle' }, el('h2', { class: 'sech2' }, '내가 올린 경비'), el('span', { class: 'secsub' }, '본사 확인 상태 · 공무 5분류(노무·자재·장비·외주·현장경비) · 공급가/VAT/합계 3열')),
      el('div', { class: 'secright' }, el('span', { class: 'ksub' }, list.length + '건'))),
    (() => {
      if (!list.length) return el('div', { class: 'empty' }, '아직 올린 경비가 없습니다 — 위에서 첫 경비를 등록하세요.');
      const tbl = el('div', { class: 'scroll' }, el('table', { class: 'tbl', id: 'exp-my-table' },
        el('thead', null, el('tr', null, el('th', null, '일자'), el('th', null, '결제수단'), el('th', null, '공무분류'), el('th', null, '사용처'), el('th', { class: 'n' }, '공급가액'), el('th', { class: 'n' }, '부가세 (10%)'), el('th', { class: 'n' }, '합계 (VAT 포함)'), el('th', null, '상태'), el('th', null, ''))),
        el('tbody', null, rows)));
      const totRow = el('tr', { class: 'accttot' }, el('td', null, el('b', null, '합계')), el('td', { class: 'n' }, tot.n + '건'),
        el('td', { class: 'n' }, el('b', null, num(tot.supply))), el('td', { class: 'n' }, el('b', null, num(tot.vat))), el('td', { class: 'n' }, el('b', null, num(tot.total))));
      const sum = el('div', { class: 'acctsum', id: 'exp-my-acctsum' },
        el('div', { class: 'mlbl' }, '공무 5분류 소계 (노무 · 자재 · 장비 · 외주 · 현장경비 · ' + tot.n + '건)'),
        el('div', { class: 'scroll' }, el('table', { class: 'tbl exp-acct-sum-tbl' },
          el('thead', null, el('tr', null, el('th', null, '공무분류'), el('th', { class: 'n' }, '건수'), el('th', { class: 'n' }, '공급가'), el('th', { class: 'n' }, 'VAT'), el('th', { class: 'n' }, '합계 (VAT 포함)'))),
          el('tbody', null, sumRows.concat([totRow])))));
      return [tbl, sum];
    })()));
  return wrap;
}
const dayFmtShort = s => { const v = String(s || '').slice(5); if (!v) return '—'; const [m, d] = v.split('-').map(Number); return m + '/' + d; };
