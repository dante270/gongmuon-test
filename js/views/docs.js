// 서류 탭 (v2.1) — 근로기준법 §17 월별 근로계약서 · 당일 단가 변경 확인서 · §48 임금명세서 · 신고기한(10/15/말일)·8일 룰 ·
//   현장 사진대지(자동) · 제출용 서류 4묶음(안전관리비 5종/4종 · 출역·노무비 · 법정서류 · 대관) 미리보기/인쇄
import { S } from '../state.js?v=20261230-8';
import { getSignedUrl, serveWageConfirm } from '../data.js?v=20261230-8';
import { el, col, stat, table, td, dlabel, dshort, today, nextMonth, monthEnd, pad, won, num, fg, flash, openModal, closeModal } from '../util.js?v=20261230-8';
import { isHQ, isExec, mySites, siteById, rosterWorkers, safeMissing, safeUsedAmount, safetyManaged, isLegacyExemptContract, isLegacyExempt, siteLaborRoster } from '../derive.js?v=20261230-8';
import { minWageFor } from '../config.js?v=20261230-8';
import { render, reloadNow, setTab } from '../shell.js?v=20261230-8';

// 이름 목록은 이름이 많은 회사(수십~수백 명)에서도 칩이 화면을 넘치지 않게 앞 5명까지만 적는다
const names5 = list => list.slice(0, 5).join(', ') + (list.length > 5 ? ' 외 ' + (list.length - 5) + '명' : '');

export function dailyDeductions(base) {
  let incomeTax = base > 150000 ? Math.floor((base - 150000) * 0.027) : 0;
  if (incomeTax < 1000) incomeTax = 0;                       // 소액부징수
  const localTax = Math.floor(incomeTax * 0.1);
  const employ = Math.round(base * 0.009);                   // 고용보험 0.9% (일용)
  const total = incomeTax + localTax + employ;
  return { incomeTax, localTax, employ, total, net: base - total };
}

export function viewDocs() {
  const ro = isExec();   // 대표 · 보기 전용 — 인쇄·미리보기·조회는 허용, 교부 처리 등 쓰기는 숨김
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, (isHQ() || ro) ? '등록된 현장이 없습니다. [계약 관리 → 원도급 계약]에서 현장을 먼저 등록해 주세요.' : '권한이 부여된 현장이 없습니다. 본사가 [계약 관리 → 원도급 계약]에서 소장을 배정하면 여기에 나타납니다.');
  if (!S.docs.site || !sites.some(s => s.id === S.docs.site)) S.docs.site = sites[0].id;
  if (!S.docs.month) S.docs.month = today().slice(0, 7);
  const sid = S.docs.site, month = S.docs.month;
  const site = siteById(sid) || {};
  const wrap = col();

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' }, el('h1', { text: '서류' }),
      el('div', { class: 'sub' }, '근로기준법 §17 월별 근로계약서 · 당일 단가 변경 확인서 · §48 임금명세서가 일보와 자동으로 이어지고, 신고기한·8일 룰·사진대지·제출용 서류 묶음을 한 곳에서 봅니다.')),
    el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'dc-site', onchange: e => { S.docs.site = e.target.value; render(); } }, sites.map(s => el('option', { value: s.id, selected: s.id === sid }, s.name)))),
    el('label', { class: 'f', style: 'flex:0 1 220px; max-width:100%' }, '월',
      el('input', { id: 'dc-month', type: 'month', value: month, onchange: e => { if (e.target.value) { S.docs.month = e.target.value; render(); } } }))));

  const logs = S.data.dailyLogs.filter(l => l.site_id === sid && String(l.log_date).startsWith(month)).slice().sort((a, b) => (a.log_date < b.log_date ? 1 : -1));
  const logIds = new Set(logs.map(l => l.id));
  const lwAll = S.data.logWorkers.filter(w => logIds.has(w.log_id));
  const contractsAll = S.data.laborContracts.filter(c => c.site_id === sid && c.contract_month === month);
  // v=20261230-6 — 서명·미서명 판정은 (근로자 × 이 현장 × 이 달) 기준. 과거분 예외는 서명과 섞지 않고 미서명 경고에서도 제외한다.
  const contracts = contractsAll.filter(c => !isLegacyExemptContract(c));
  const exemptContracts = contractsAll.filter(isLegacyExemptContract);
  const roster = siteLaborRoster(sid, month);
  const signedRoster = roster.filter(w => contracts.some(c => c.worker_id === w.id || (!c.worker_id && c.worker_name === w.name)));
  const exemptRoster = roster.filter(w => !signedRoster.includes(w) && (isLegacyExempt(w.id, sid, month) || exemptContracts.some(c => c.worker_id === w.id)));
  const unsigned = roster.filter(w => !signedRoster.includes(w) && !exemptRoster.includes(w));
  const overrides = lwAll.filter(w => w.is_wage_override && Number(w.work_qty) > 0);
  const minW = minWageFor(month);

  /* ================= A. 근로계약 · 임금명세서 ================= */
  const priceMap = {};
  for (const w of roster) { (priceMap[w.job || '—'] = priceMap[w.job || '—'] || {})[w.pay_type || '직영'] = Math.max(priceMap[w.job || '—'][w.pay_type || '직영'] || 0, Number(w.wage) || 0); }
  const priceRows = Object.keys(priceMap).sort().map(job => el('tr', null, td(job),
    td(priceMap[job]['직영'] ? num(priceMap[job]['직영']) : '—', 'n'), td(priceMap[job]['사무소'] ? num(priceMap[job]['사무소']) : '—', 'n'), td(priceMap[job]['업체'] ? num(priceMap[job]['업체']) : '—', 'n')));

  const aCard = el('section', { class: 'card', id: 'contract-card' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '근로계약 · 임금명세서 (당일 단가 변경 자동 연동)'),
      overrides.length ? el('span', { class: 'chip warn', id: 'contract-badge' }, '단가 변경 ' + overrides.length + '명 · 계약서 연동')
        : el('span', { class: 'chip ok', id: 'contract-badge' }, '이 달 단가 변경 0명')),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '월별 근로계약서(근로기준법 §17) 제4조 — "현장 작업 배정에 따라 타 직종 업무를 수행한 날에는 사전 고지된 직종별 단가표에 따라 당일 일당을 적용한다." 단가가 바뀐 날만 변경 확인서(1일 계약 확인)와 일자별 임금명세서(§48)가 자동으로 갱신됩니다.'),
    el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { class: 'tbl ctable' },
      el('thead', null, el('tr', null, el('th', null, '직종별 단가표 (원/일)'), el('th', { class: 'n' }, '직영'), el('th', { class: 'n' }, '사무소'), el('th', { class: 'n' }, '업체'))),
      el('tbody', null, priceRows.length ? priceRows : el('tr', null, td('명부에 근로자가 없습니다.')))))
  );

  // 월별 근로계약서 (§17) — 미서명 명단은 칩에 나열하지 않고 요약 + 펼침 목록으로 보여 준다 (278명 한 줄 넘침 방지)
  const contractRow = el('div', { class: 'ovrow', id: 'monthly-contract-row' },
    el('div', { class: 'ovl' },
      el('b', null, '월별 근로계약서 (§17) ', el('span', { class: 'chip ' + (unsigned.length ? 'warn' : 'ok'), id: 'contract-sign-chip' }, '서명 ' + signedRoster.length + ' / ' + roster.length + (unsigned.length ? ' · 미서명 ' + unsigned.length + '명' : '')),
        exemptRoster.length ? el('span', { class: 'chip lc-exempt-chip', id: 'contract-exempt-chip' }, '과거분 예외 ' + exemptRoster.length + '건 · 미서명 경고 제외') : null),
      el('span', { class: 'ksub' }, Number(month.slice(5)) + '월분 · 1일 소정근로 8시간 · 일급·주휴(§55)·연차(§60)·가산(§56)·직종별 단가표 연동 단서 포함 · 최저임금 ' + num(minW.hourly) + '원/시'),
      unsigned.length ? el('details', { class: 'ovnames', id: 'contract-unsigned-names' },
        el('summary', null, '미서명 명단 보기 (' + unsigned.length + '명)'),
        el('div', { class: 'ovnames-list', id: 'contract-unsigned-list' }, unsigned.map(w => w.name).join(', '))) : null),
    el('div', { class: 'ovact' },
      el('button', { type: 'button', class: 'btn sm', id: 'btn-contract-preview', onclick: () => openContractPreview() }, '표준 계약서 미리보기'),
      ro ? null : el('button', { type: 'button', class: 'btn sm pri', id: 'btn-contract-manage', onclick: () => { S.labor.site = sid; S.labor.month = month; setTab('docs', 'labor'); } }, '근로계약서 작성·서명 관리')));
  aCard.append(contractRow);

  if (overrides.length) {
    const ovBox = el('div', { id: 'ov-list' });
    for (const w of overrides) {
      const log = logs.find(l => l.id === w.log_id);
      const served = !!w.confirm_served_at;
      ovBox.append(el('div', { class: 'ovrow', 'data-ov': (w.worker_id || w.name), 'data-log': w.log_id },
        el('div', { class: 'ovl' },
          el('b', null, w.name + ' ', el('span', { class: 'chip ' + (served ? 'ok' : 'warn') }, served ? '단가 변경 확인 · 교부 완료 ✓' : '단가 변경 확인 · 임금명세서·일일 계약서 자동 연동')),
          el('span', { class: 'ksub' }, (log ? dshort(log.log_date).slice(5) + ' ' : '') + '명부 기본 ' + (w.base_job || w.job) + ' ' + num(w.base_wage) + '원 → 오늘 ' + w.job + ' ' + num(w.wage) + '원 · ' + fg(w.work_qty) + '공수 → ' + won(Math.round((Number(w.work_qty) || 0) * (Number(w.wage) || 0))) + (w.wage_reason ? ' · 사유: ' + w.wage_reason : ''))),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn sm pri', 'data-act': 'docPreview', onclick: () => openDocPreview(w, log) }, '변경 확인서·임금명세서 미리보기'))));
    }
    aCard.append(ovBox);
  } else {
    aCard.append(el('div', { class: 'ksub', style: 'margin-top:8px', id: 'ov-empty' }, month + ' 에는 단가가 바뀐 근로자가 없습니다 — 명부 기본 일당 그대로 적용됩니다. 단가가 바뀐 날만 여기에 변경 확인서와 임금명세서가 나타납니다.'));
  }
  wrap.append(aCard);

  /* ================= B. 월말 마감 · 신고 · 기한 ================= */
  const nm = nextMonth(month);
  // 4대보험 8일 룰: 이 달 출역일수(일 단위) ≥ 8명
  const daysByWorker = new Map();
  for (const w of lwAll) {
    if (!(Number(w.work_qty) > 0) || w.pay_type === '업체') continue;
    const k = w.worker_id || ('n:' + w.name);
    const r = daysByWorker.get(k) || { name: w.name, days: new Set(), hours: 0 };
    const log = logs.find(l => l.id === w.log_id); if (log) r.days.add(log.log_date);
    r.hours += (Number(w.work_qty) || 0) * 8;
    daysByWorker.set(k, r);
  }
  const eight = [...daysByWorker.values()].filter(r => r.days.size >= 8 || r.hours >= 60);
  const dday = d => Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
  const due = (d) => { const r = dday(d); return el('span', { class: 'chip ' + (r < 0 ? 'bad' : r <= 7 ? 'bad' : r <= 20 ? 'warn' : 'ok') }, dshort(d) + (r < 0 ? ' · 지남' : r === 0 ? ' · 오늘' : ' · D-' + r)); };
  const subCnt = (isHQ() || ro) ? S.data.subs.filter(k => k.site_id === sid && !k.deleted_at).length : (S.data.subSum || []).filter(k => k.site_id === sid).length;
  const closeRows = [
    ['기성청구 (' + Number(month.slice(5)) + '월분)', '기성 탭', el('span', { class: 'chip or' }, '기성 탭에서 초안 생성')],
    ['하도급 대금 지급 (건산법 §34)', '기성금 수령일부터 15일 이내', el('span', { class: 'chip ' + (subCnt ? 'warn' : 'ok') }, subCnt ? '외주 계약 ' + subCnt + '건 · 수령일 확인' : '외주 계약 없음')],
    ['원천세 (일용소득세) 신고·납부', '국세청', due(nm + '-10')],
    ['근로내용확인신고 (고용보험)', '근로복지공단', due(nm + '-15')],
    ['일용근로소득 지급명세서', '국세청', due(nm + '-' + pad(monthEnd(nm)))],
    ['4대보험 8일 룰 점검 (국민연금 월 8일 · 건강보험 월 60시간)', '매일 09:00 점검', el('span', { class: 'chip ' + (eight.length ? 'warn' : 'ok') }, '월 8일 이상 출역 ' + eight.length + '명' + (eight.length ? ' (' + names5(eight.map(x => x.name)) + ')' : ''))],
    ['월별 근로계약서 (§17)', '월 1회 · 신규 즉시', el('span', { class: 'chip ' + (unsigned.length ? 'warn' : 'ok') }, '서명 ' + signedRoster.length + ' / ' + roster.length + (unsigned.length ? ' · 미서명 ' + unsigned.length : '') + (exemptRoster.length ? ' · 과거분 예외 ' + exemptRoster.length + '건' : ''))],
    ['준공 서류 묶음', '준공 시 · 발주처·대관', el('span', { class: 'chip ok' }, '아래 4묶음 미리보기')],
  ];
  wrap.append(el('section', { class: 'card', id: 'closeout-card' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '월말 마감 · 신고 · 기성 · 준공 자동 완성'), el('span', { class: 'chip ok' }, '경리는 전화로 쪼지 않아도 됩니다')),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '일보 → 개인별 원장 → 계약·임금명세서 → 신고 데이터 → 기성·묶음이 끊기지 않고 이어집니다. ' + month + ' 기준 · 기한은 일반 원칙이라 휴일이면 다음 날로 넘어갈 수 있으니 노무사에게 확인하세요.'),
    el('div', { class: 'scroll', style: 'margin-top:8px' }, el('table', { class: 'tbl ctable' },
      el('thead', null, el('tr', null, el('th', null, '할 일'), el('th', null, '기한'), el('th', null, '제출처 / 상태'))),
      el('tbody', null, closeRows.map(r => el('tr', null, td(el('b', null, r[0])), td(r[1]), td(r[2]))))))));

  /* ================= C. 현장 사진대지 (자동) ================= */
  const photos = S.data.sitePhotos.filter(p => p.site_id === sid).slice().sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)));
  // 안전관리비 정산 관리 「미적용」 현장은 누락 경고·증빙 묶음을 띄우지 않는다 (기존 자료는 보존)
  const safetyAll = S.data.safetyItems.filter(x => x.site_id === sid);
  const safetyOn = safetyManaged(site);
  const safetyItems = safetyOn ? safetyAll : [];
  const tiles = [];
  for (const p of photos.slice(0, 12)) {
    const lg = S.data.dailyLogs.find(l => l.id === p.log_id);
    tiles.push({ kind: 'photo', date: p.log_date, path: p.photo_path, caption: p.caption || (lg && lg.work) || '현장 사진', sub: '일보 사진', role: 'daily' });
  }
  for (const it of safetyItems) for (const [k, d] of Object.entries(it.docs || {})) {
    if (d && d.path && !/\.pdf$/i.test(d.path)) tiles.push({ kind: 'photo', date: it.spent_date || '', path: d.path, bucket: 'safety-docs', caption: it.name + ' · ' + k, sub: '안전관리비 증빙', role: 'safety' });
  }
  const missingSafety = safetyItems.filter(x => safeMissing(x).length);
  const cutRisk = missingSafety.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const sheetTiles = tiles.slice(0, 6);
  const psGrid = el('div', { class: 'psheet', id: 'photo-sheet-card' });
  const fillSheet = () => {
    psGrid.replaceChildren();
    for (let i = 0; i < 6; i++) {
      const t = sheetTiles[i];
      if (!t) { psGrid.append(el('div', { class: 'ptile miss' }, el('div', { class: 'pthumb' }, el('span', { class: 'pcap' }, '사진' ), el('span', { class: 'pbig' }, '사진 없음')), el('b', null, '다음 일보 사진을 올리면 채워집니다'), el('span', null, site.name))); continue; }
      const img = el('img', { alt: t.caption, style: 'width:100%;height:110px;object-fit:cover;border-radius:8px;display:block;background:#EEF1F6' });
      getSignedUrl(t.bucket || 'site-photos', t.path).then(u => { img.src = u; }).catch(() => {});
      psGrid.append(el('div', { class: 'ptile' }, el('div', { class: 'pthumb' }, img, el('span', { class: 'pcap' }, dshort(t.date).slice(5))), el('b', null, t.caption), el('span', null, t.sub + ' · ' + site.name)));
    }
  };
  fillSheet();
  wrap.append(el('section', { class: 'card', id: 'photo-sheet' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '현장 사진대지 (자동)'), el('span', { class: 'chip ' + (tiles.length ? 'ok' : 'warn') }, tiles.length ? '사진 ' + tiles.length + '장 → A4 사진대지 6컷' : '사진 없음')),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '일보 사진과 안전관리비 사진을 날짜·공정 캡션과 함께 A4 사진대지(6컷)로 자동 편집합니다 — 퇴근 전 30초 컷의 결과물.'),
    psGrid,
    el('div', { class: 'row', style: 'margin-top:10px;align-items:center' },
      el('button', { type: 'button', class: 'btn pri sm', id: 'btn-sheet-print', disabled: !tiles.length || null, onclick: () => openSheetModal() }, '사진대지 인쇄 / PDF'),
      el('span', { class: 'ksub' }, tiles.length ? '최근 사진 ' + Math.min(tiles.length, 6) + '컷 · 캡션 자동(날짜·공정)' : '일보 탭에서 현장 사진을 올리면 여기 자동으로 모입니다.'))));

  /* ================= D. 서류 묶음 ================= */
  const docCounts = (() => {
    let files = 0; for (const it of safetyItems) files += Object.values(it.docs || {}).filter(d => d && d.path).length;
    return files;
  })();
  const groups = [
    { no: 'Ⅰ', name: '안전관리비 증빙', detail: '개인보호구 5종 · 시설·기타 4종', pages: Math.max(1, docCounts + 1), warn: missingSafety.length, ok: safetyOn ? (missingSafety.length ? missingSafety.length + '건 누락' : '증빙 ' + docCounts + '건 완비') : '미적용 (정산 관리 없음)', sub: safetyOn ? ('안전관리비 사용 ' + safetyItems.length + '건 · ' + won(safeUsedAmount(sid))) : '안전관리비 정산 관리 미적용 현장', act: () => { S.gongmu.site = sid; setTab('safety'); }, actLabel: '안전관리비 관리' },
    { no: 'Ⅱ', name: '출역 · 노무비', detail: '출역부 · 노무비 집계·임금대장 · 일용근로자 근로내용확인신고 표', pages: Math.max(1, logs.length) + 2, ok: '출역 ' + logs.length + '일 · ' + fg(lwAll.reduce((s, w) => s + (Number(w.work_qty) || 0), 0)) + '공수', sub: '확정 ' + logs.filter(l => l.status === 'confirmed').length + ' / ' + logs.length + '일', act: () => { S.labor.site = sid; S.labor.month = month; setTab('docs', 'labor'); }, actLabel: '노무비·장비 집계' },
    { no: 'Ⅲ', name: '법정서류', detail: '착공계 · 기성계 · 준공계(양식) · 설계변경 내역서 · 일용근로소득 지급명세서', pages: 5, ok: '5종 준비', sub: '기성계는 기성 탭 초안 연동', act: () => setTab('docs', 'report'), actLabel: '신고 자료' },
    { no: 'Ⅳ', name: '대관 · 발주처 제출', detail: '안전관리비 사용내역서 · 집행내역(관급) 요약', pages: 1, ok: safetyOn ? '1종 준비' : '해당 없음', sub: '안전관리비 계상액 ' + won(Number(site.safety_budget) || 0), act: () => { S.gongmu.site = sid; setTab('safety'); }, actLabel: '안전관리비 관리' },
  ];
  const totalPages = groups.reduce((s, g) => s + g.pages, 0) + 2;
  const missingN = missingSafety.length;
  const grpCards = groups.map(g => el('section', { class: 'card grp', 'data-grp': g.no },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, g.no + '. ' + g.name), el('span', { class: 'chip ' + (g.warn ? 'bad' : 'ok') }, g.ok)),
    el('div', { class: 'ksub' }, g.detail), el('div', { class: 'ksub', style: 'margin-top:4px' }, g.sub + ' · ' + g.pages + '쪽'),
    el('div', { class: 'row', style: 'margin-top:8px' }, el('button', { type: 'button', class: 'btn sm', onclick: g.act }, g.actLabel))));
  const bundleSec = el('section', { class: 'card', id: 'bundle-card' },
    el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '제출용 서류 4묶음'), el('span', { class: 'chip ' + (missingN ? 'bad' : 'ok') }, missingN ? '누락 ' + missingN + '건 · 총 ' + totalPages + '쪽' : '누락 0건 · 총 ' + totalPages + '쪽')),
    el('div', { class: 'ksub', style: 'margin-top:4px' }, '안전관리비 증빙(5종/4종) · 출역·노무비 · 법정서류 · 대관 제출을 탭마다 따로 뽑지 말고, 버튼 한 번으로 제출용 묶음으로 만듭니다.'),
    el('div', { class: 'split', style: 'margin-top:10px' }, grpCards));
  if (missingN) bundleSec.append(el('div', { class: 'note bad', style: 'margin-top:10px' }, '안전관리비 증빙 누락 ' + missingN + '건 — 그대로 제출하면 정산 컷트 위험 ' + won(cutRisk) + '. [안전관리비 관리]에서 증빙을 채우세요.'));
  const bundleBtn = el('button', { type: 'button', class: 'btn pri big', id: 'btn-bundle', onclick: () => openBundleModal() }, '제출용 묶음 미리보기 · 인쇄');
  bundleSec.append(el('div', { class: 'row', style: 'margin-top:12px;align-items:center' }, bundleBtn,
    el('span', { class: 'ksub' }, '표지·목차·색인 자동 · A4 세로 · ' + totalPages + '쪽 · 인쇄/PDF 는 브라우저 인쇄 화면으로 열립니다')));
  wrap.append(bundleSec);

  /* ================= 모달: 변경 확인서 · 임금명세서 ================= */
  async function openDocPreview(w, log) {
    const served = !!w.confirm_served_at;
    const workerId = w.worker_id;
    const wDays = logs.filter(l => l.id !== log.id && S.data.logWorkers.some(x => x.log_id === l.id && (workerId ? x.worker_id === workerId : x.name === w.name)));
    const days = wDays.slice(0, 8).reverse().map(l => { const x = S.data.logWorkers.find(y => y.log_id === l.id && (workerId ? y.worker_id === workerId : y.name === w.name)); return { date: l.log_date, job: x.job, wage: Number(x.wage) || 0, qty: Number(x.work_qty) || 0 }; });
    days.push({ date: log.log_date, job: w.job, wage: Number(w.wage) || 0, qty: Number(w.work_qty) || 0, today: true, changed: w.job !== w.base_job });
    const payWage = w.pay_type === '사무소' ? (x => Math.round(x * 0.9)) : (x => x);
    const dayRows = days.map(x => { const pw = payWage(x.wage), base = Math.round(x.qty * pw), ded = dailyDeductions(base); return { ...x, pw, base, ded }; });
    const sum = dayRows.reduce((a, x) => ({ base: a.base + x.base, ded: a.ded + x.ded.total, net: a.net + x.ded.net, tax: a.tax + x.ded.incomeTax, local: a.local + x.ded.localTax, employ: a.employ + x.ded.employ }), { base: 0, ded: 0, net: 0, tax: 0, local: 0, employ: 0 });
    const grossToday = Math.round((Number(w.work_qty) || 0) * (Number(w.wage) || 0));
    const companyName = S.company.name;
    const changeDoc = el('div', { class: 'doc', id: 'doc-change' },
      el('h3', null, '당일 단가 변경 확인서'), el('div', { class: 'dsub' }, '1일 근로계약 확인 · 근로기준법 §17② · ' + dayRows[dayRows.length - 1].date),
      el('table', null,
        el('tr', null, el('th', null, '근로자'), el('td', null, w.name), el('th', null, '소속'), el('td', null, w.pay_type + (w.org && w.org !== w.pay_type ? ' · ' + w.org : ''))),
        el('tr', null, el('th', null, '근무일'), el('td', null, dayRows[dayRows.length - 1].date), el('th', null, '공수'), el('td', null, fg(w.work_qty) + '공수 (기본 08:00~17:00)')),
        el('tr', null, el('th', null, '명부 기본'), el('td', null, (w.base_job || w.job) + ' · ' + won(w.base_wage)), el('th', null, '오늘 적용'), el('td', null, el('b', null, w.job + ' · ' + won(w.wage)))),
        el('tr', null, el('th', null, '변경 사유'), el('td', { colspan: '3' }, w.wage_reason || '당일 작업 배정 변경')),
        el('tr', { class: 'tot' }, el('th', null, '오늘 지급액'), el('td', { colspan: '3', class: 'n' }, won(grossToday) + '원 = ' + fg(w.work_qty) + '공수 × ' + num(w.wage) + '원'))),
      el('p', null, '위 근로자는 월별 근로계약서 제4조(직종별 단가표 연동)에 따라 오늘 하루 적용 직종·일당을 확인합니다. 명부의 기본 직종·일당은 변경되지 않습니다. ' + minW.year + '년 최저임금 ' + num(minW.hourly) + '원/시 이상 확인. 근로자 확인(서명): ____________ · 사용자 ' + companyName + ' (인) · 교부일시: ' + (served ? String(w.confirm_served_at).slice(0, 16).replace('T', ' ') : '교부 전')));
    const payslip = el('div', { class: 'doc', id: 'doc-payslip' },
      el('h3', null, '임 금 명 세 서'), el('div', { class: 'dsub' }, '근로기준법 §48 · ' + month + '분 · 일자별 적용 단가 반영'),
      el('table', null,
        el('tr', null, el('th', null, '사업주'), el('td', null, companyName), el('th', null, '근로자'), el('td', null, w.name)),
        el('tr', null, el('th', null, '소속·직종'), el('td', null, w.pay_type + (w.org && w.org !== w.pay_type ? ' · ' + w.org : '') + ' · ' + w.job), el('th', null, '지급일'), el('td', null, nextMonth(month) + '-10'))),
      el('div', { class: 'scroll' }, el('table', { class: 'pay', style: 'margin-top:8px' },
        el('thead', null, el('tr', null, ['일자', '적용 직종', '일당', '공수', '지급액', '공제', '실지급'].map((h, i) => el('th', { class: i >= 2 ? 'n' : null }, h)))),
        el('tbody', null, dayRows.map(x => el('tr', { style: x.today ? 'background:#FFF6E5' : null },
            el('td', null, x.date), el('td', null, x.job + (x.changed ? ' (변경)' : '')), el('td', { class: 'n' }, won(x.pw)), el('td', { class: 'n' }, fg(x.qty)), el('td', { class: 'n' }, won(x.base)), el('td', { class: 'n' }, won(x.ded.total)), el('td', { class: 'n' }, won(x.ded.net)))),
          el('tr', { class: 'tot' }, el('td', { colspan: '4' }, '합계'), el('td', { class: 'n' }, won(sum.base)), el('td', { class: 'n' }, won(sum.ded)), el('td', { class: 'n' }, won(sum.net)))))),
      el('p', null, '공제 내역: 일용근로소득세 ' + won(sum.tax) + ' · 지방소득세 ' + won(sum.local) + ' · 고용보험 ' + won(sum.employ) + '(0.9%). 일용근로소득세 = (일급 − 150,000원) × 6% × 45%(실효 2.7%), 1,000원 미만 소액부징수. 국민연금·건강보험은 월 8일·60시간 이상 출역 시 부과. 주휴수당은 일급에 미포함(1주 15시간 이상 개근 시 통상시급 × 8시간 별도 지급).'),
      w.pay_type === '사무소' ? el('p', null, '인력사무소 수수료 10% — 지급액(일당의 90%) 기준으로 명세서를 작성합니다.') : null);

    const actions = [];
    if (!served && !ro) actions.push(el('button', { type: 'button', class: 'btn pri sm', id: 'btn-serve-doc', onclick: async ev => {
      ev.target.disabled = true;
      const res = await serveWageConfirm(log.id, w.name, w.worker_id);
      if (!res.ok) { flash(res.message, 'bad'); ev.target.disabled = false; return; }
      flash('변경 확인서·임금명세서 교부 완료로 기록했습니다.');
      closeModal(); await reloadNow();
    } }, '교부 완료 처리'));
    actions.push(el('button', { type: 'button', class: 'btn sm', onclick: () => window.print() }, '인쇄 / PDF 미리보기'));
    actions.push(el('span', { class: 'ksub', style: 'align-self:center' }, '근로기준법 §17② 교부 의무(위반 시 500만 원 이하 벌금) · §48② 임금명세서 교부'));
    openModal(w.name + ' — 당일 단가 변경 확인서 · 임금명세서', el('div', { class: 'col', style: 'gap:12px', id: 'doc-preview' }, changeDoc, payslip), actions);
  }

  /* ================= 모달: 표준 근로계약서 ================= */
  function openContractPreview() {
    const w = roster[0];
    if (!w) { flash('명부에 근로자가 없습니다.', 'warn'); return; }
    const hourly = Math.round((Number(w.wage) || 0) / 8);
    const doc = el('div', { class: 'doc', id: 'doc-contract' },
      el('h3', null, '일용근로자 표준 근로계약서'), el('div', { class: 'dsub' }, '근로기준법 §17 · ' + month + '분 · ' + S.company.name),
      el('table', null,
        el('tr', null, el('th', null, '근로자'), el('td', null, w.name + ' (' + w.pay_type + ' · ' + w.job + ')'), el('th', null, '사업주'), el('td', null, S.company.name + (S.company.ceo_name ? ' 대표 ' + S.company.ceo_name : ''))),
        el('tr', null, el('th', null, '근로개시일'), el('td', null, month + '-01'), el('th', null, '계약기간'), el('td', null, month + '-01 ~ ' + month + '-' + pad(monthEnd(month)) + ' (일 단위 갱신)')),
        el('tr', null, el('th', null, '근무장소'), el('td', { colspan: '3' }, (site.name || '') + (site.addr ? ' (' + site.addr + ')' : ''))),
        el('tr', null, el('th', null, '소정근로시간'), el('td', null, '1일 8시간 (08:00~17:00, 휴게 1시간)'), el('th', null, '공수 기준'), el('td', null, '1.0 기본 · 야근 1.5 · 철야 2.0')),
        el('tr', null, el('th', null, '임금 (일급)'), el('td', { colspan: '3' }, el('b', null, w.job + ' ' + won(w.wage)), ' · 통상시급 ' + won(hourly) + ' (' + minW.year + '년 최저임금 ' + won(minW.hourly) + '원/시의 ' + fg(Math.round(hourly / minW.hourly * 100)) + '%) · 주휴수당 별도(1주 15시간 이상 개근 시 통상시급 × 8시간)')),
        el('tr', null, el('th', null, '제4조 (직종별 단가표)'), el('td', { colspan: '3' }, '현장 작업 배정에 따라 타 직종 업무를 수행한 날에는 사전 고지된 직종별 단가표에 따라 당일 일당을 적용한다. (별첨 직종별 단가표 · 당일 변경은 「당일 단가 변경 확인서」로 확인)')),
        el('tr', null, el('th', null, '가산·휴일·연차'), el('td', { colspan: '3' }, '연장 150% · 야간(22:00~06:00) 150% · 휴일 150%(8시간 초과 200%) · 주휴일 §55 · 연차 §60 · 상시 5인 미만 가산 제외')),
        el('tr', null, el('th', null, '임금 지급'), el('td', { colspan: '3' }, '매월 말일 지급 · 임금명세서(§48) 서면/전자 교부 · 4대보험·소득세는 법정 요율로 원천징수'))),
      el('p', null, '위 근로조건을 확인하고 서면 계약서 1부를 교부받았습니다. · 근로자 (서명) ' + w.name + ' · ' + month + '분 ' + roster.length + '명 중 서명 ' + signedRoster.length + '명 완료' + (unsigned.length ? ' (미서명 ' + unsigned.length + '명 — ' + names5(unsigned.map(x => x.name)) + ')' : '')));
    openModal('월별 근로계약서 (§17) 표준 양식', el('div', null, doc), [el('button', { type: 'button', class: 'btn sm', onclick: () => window.print() }, '계약서 인쇄 / PDF 미리보기'),
      el('span', { class: 'ksub', style: 'align-self:center' }, '실제 서명·교부는 [근로계약서 작성·서명 관리]에서 합니다')]);
  }

  /* ================= 모달: 사진대지 인쇄 ================= */
  function openSheetModal() {
    const grid = el('div', { class: 'psheet', style: 'grid-template-columns:repeat(2,1fr)' });
    for (const t of tiles.slice(0, 6)) {
      const img = el('img', { alt: t.caption, style: 'width:100%;height:150px;object-fit:cover;border-radius:8px;display:block;background:#EEF1F6' });
      getSignedUrl(t.bucket || 'site-photos', t.path).then(u => { img.src = u; }).catch(() => {});
      grid.append(el('div', { class: 'ptile' }, img, el('b', null, t.caption), el('span', null, dshort(t.date) + ' · ' + t.sub)));
    }
    const doc = el('div', { class: 'doc' }, el('h3', null, '현장 사진대지'), el('div', { class: 'dsub' }, site.name + ' · ' + month + ' · ' + S.company.name), grid);
    openModal('현장 사진대지 (자동) — 인쇄 / PDF', doc, [el('button', { type: 'button', class: 'btn pri sm', onclick: () => window.print() }, '인쇄 / PDF 저장')]);
  }

  /* ================= 모달: 제출용 묶음 미리보기 ================= */
  function openBundleModal() {
    const cover = el('div', { class: 'doc', id: 'bundle-result' },
      el('h3', null, '제출용 서류 묶음'), el('div', { class: 'dsub' }, site.name + ' · ' + month + '분 · 제출처 ' + (site.owner || '발주처') + ' · ' + today()),
      el('table', null, el('thead', null, el('tr', null, el('th', null, '번호'), el('th', null, '묶음'), el('th', { class: 'n' }, '쪽'))),
        el('tbody', null,
          el('tr', null, el('td', null, ''), el('td', null, '표지 · 목차'), el('td', { class: 'n' }, '2')),
          ...groups.map(g => el('tr', null, el('td', null, g.no), el('td', null, g.name + ' — ' + g.detail), el('td', { class: 'n' }, String(g.pages) + (g.warn ? ' · 누락 ' + g.warn : '')))),
          el('tr', { class: 'tot' }, el('td', { colspan: '2' }, '합계 ' + (missingN ? '(누락 ' + missingN + '건 포함)' : '(누락 0건)')), el('td', { class: 'n' }, String(totalPages))))),
      el('p', null, '수급인 ' + S.company.name + ' · 총 ' + totalPages + '쪽 · 표지·목차·색인 자동' + (missingN ? ' · 안전관리비 증빙 누락 ' + missingN + '건 → 정산 컷트 위험 ' + won(cutRisk) : '')));
    openModal('제출용 서류 묶음 미리보기', cover, [el('button', { type: 'button', class: 'btn pri sm', id: 'btn-bundle-print', onclick: () => window.print() }, '인쇄 / PDF 저장')]);
  }

  return wrap;
}
