// 건설기계 임대차계약서 (v4.6 2차 · 2026-12-30) — 계약 관리 → 장비계약
//   · 사업주(임차인) 5개 정보(S.company): 상호 · 대표자 · 사업자등록번호 · 연락처 · 주소 자동 채움
//   · 장비(임대인): 장비명·규격·등록번호·업체명·사업자번호·대표·연락처·운전형태(drive)·운전원·일대/월대 단가 자동 채움
//   · 현장·임대 기간·일대/월대·임대료·지급 조건·유류비/운반비 부담 주체 입력 → 깔끔한 문서 카드 → [인쇄 / PDF 저장]
//   · DB 스키마 변경 없음 — 인쇄·PDF 용 문서. (본사가 원하면 월대는 기존 equipment_rentals 에 안전하게 저장)
//   · 대표(exec, 보기 전용)는 입력 잠금 + 열람·인쇄만 허용 (작성·저장 버튼 숨김)
import { S } from '../state.js?v=20261230-6';
import { el, col, dshort, dlabel, today, won, num, moneyInput, flash, openModal, closeModal, dlabel as dl, deliveryButtons } from '../util.js?v=20261230-6';
import { isHQ, isExec, allSites, mySites, siteById, siteName } from '../derive.js?v=20261230-6';
import { live } from '../cost.js?v=20261230-6';
import { insertRow } from '../data.js?v=20261230-6';
import { render, reloadNow } from '../shell.js?v=20261230-6';

const BASIS = ['일대', '월대'];
const BURDEN = ['임차인', '임대인'];

export function emptyEqc() {
  return { eq: '', site: '', start: '', end: '', basis: '', rate: '', fuel: '임차인', freight: '임차인', payday: '작업 종료 후 10일 이내 (월대는 매월 말일)', memo: '', date: '' };
}

// 장비명 — kind 와 spec 이 같은 말을 되풀이하지 않게 합친다 ('굴착기' + '굴착기' → '굴착기', '굴착기' + '017W 굴착기' → '017W 굴착기')
function eqLabel(kind, spec) {
  const k = String(kind || '').trim(), s = String(spec || '').trim();
  if (!k && !s) return '장비';
  if (!k) return s;
  if (!s || s === k) return k;
  const kl = k.toLowerCase().replace(/\s+/g, ''), sl = s.toLowerCase().replace(/\s+/g, '');
  if (sl.includes(kl)) return s;
  if (kl.includes(sl)) return k;
  return k + ' ' + s;
}
const eqName = q => eqLabel(q.kind, q.spec);
const rateOf = (q, basis) => (basis === '월대' ? Number(q.month_rate) || 0 : Number(q.day_rate) || 0);

// 장비 하나에 대한 기본값 — 기존 월대 임대차(equipment_rentals)가 있으면 그 값으로 맞춘다.
function defaultsFor(q, sites, base) {
  const F = Object.assign(emptyEqc(), base || {}, { eq: q.id });
  const siteOk = id => sites.some(s => s.id === id);
  const rental = (S.data.rentals || []).filter(r => live(r) && r.equipment_id === q.id)
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0] || null;
  if (base && base.eq === q.id && base._touched) return F;   // 사용자가 이미 손댄 폼은 유지
  if (rental) {
    return Object.assign(F, { site: siteOk(rental.site_id) ? rental.site_id : F.site, start: rental.start_date || today(), end: rental.end_date || '',
      basis: '월대', rate: num(rental.monthly_rate || q.month_rate || 0) });
  }
  const basis = q.monthly ? '월대' : '일대';
  return Object.assign(F, {
    site: siteOk(q.site_id) ? q.site_id : (siteOk(F.site) ? F.site : (sites[0] ? sites[0].id : '')),
    start: F.start || today(), end: F.end || '', basis, rate: num(rateOf(q, basis)),
  });
}

/* ===================== 장비 탭 안의 작성 카드 ===================== */

export function equipContractCard(sites) {
  const ro = isExec();
  const eqs = (S.data.equipment || []).filter(q => q.active !== false);
  const wrap = el('section', { class: 'card', id: 'eqc-card' },
    el('h2', { style: 'margin:0' }, '건설기계 임대차계약서 작성 · 미리보기 · 인쇄/PDF'),
    el('div', { class: 'sub', style: 'margin:4px 0 8px' }, '장비를 고르면 임대인(장비업체) 정보와 사업주(임차인) 5개 정보(상호·대표자·사업자등록번호·연락처·주소)가 자동으로 채워집니다. 현장·임대 기간·일대/월대·유류비·운반비 부담 주체를 확인하고 계약서를 인쇄하거나 PDF로 저장하세요.'));
  if (!eqs.length) {
    wrap.append(el('div', { class: 'empty' }, '등록된 장비가 없습니다. [장비 등록]에서 장비를 먼저 등록해 주세요.'));
    return wrap;
  }
  const base = (S.eqc && S.eqc.eq && eqs.some(q => q.id === S.eqc.eq)) ? S.eqc : emptyEqc();
  const cur = eqs.find(q => q.id === base.eq) || eqs[0];
  const F = defaultsFor(cur, sites, base);
  S.eqc = F;
  const touch = () => { F._touched = true; };
  const co = S.company || {};
  const site = siteById(F.site) || {};

  const eqSel = el('select', { id: 'eqc-eq', disabled: ro || null, 'aria-label': '임대차계약서 장비 선택', onchange: e => {
    const q = eqs.find(x => x.id === e.target.value) || eqs[0];
    const prev = F; S.eqc = Object.assign(defaultsFor(q, sites, {}), { fuel: prev.fuel, freight: prev.freight, payday: prev.payday, memo: prev.memo, date: prev.date });
    render();
  } }, eqs.map(q => el('option', { value: q.id, selected: q.id === F.eq }, eqName(q) + ' · ' + (q.reg_no || '번호없음') + ' · ' + (q.vendor || '업체미입력'))));
  const siteSel = el('select', { id: 'eqc-site', disabled: ro || null, 'aria-label': '사용 현장', onchange: e => { touch(); F.site = e.target.value; render(); } },
    sites.map(s => el('option', { value: s.id, selected: s.id === F.site }, s.name)));
  const basisSel = el('select', { id: 'eqc-basis', disabled: ro || null, 'aria-label': '임대 구분', onchange: e => { touch(); F.basis = e.target.value; F.rate = num(rateOf(cur, F.basis)); render(); } },
    BASIS.map(b => el('option', { value: b, selected: b === F.basis }, b)));
  const rateInp = moneyInput({ id: 'eqc-rate', value: F.rate, placeholder: F.basis === '월대' ? '예: 2,800,000 (월)' : '예: 600,000 (일)', disabled: ro || null, 'aria-label': '임대료', oninput: e => { touch(); F.rate = e.target.value; } });
  const startInp = el('input', { id: 'eqc-start', type: 'date', value: F.start || today(), disabled: ro || null, onchange: e => { touch(); F.start = e.target.value; render(); } });
  const endInp = el('input', { id: 'eqc-end', type: 'date', value: F.end || '', disabled: ro || null, onchange: e => { touch(); F.end = e.target.value; } });
  const fuelSel = el('select', { id: 'eqc-fuel', disabled: ro || null, 'aria-label': '유류비 부담', onchange: e => { touch(); F.fuel = e.target.value; } }, BURDEN.map(b => el('option', { value: b, selected: b === F.fuel }, b)));
  const freightSel = el('select', { id: 'eqc-freight', disabled: ro || null, 'aria-label': '운반비 부담', onchange: e => { touch(); F.freight = e.target.value; } }, BURDEN.map(b => el('option', { value: b, selected: b === F.freight }, b)));
  const paydayInp = el('input', { id: 'eqc-payday', value: F.payday, disabled: ro || null, 'aria-label': '지급 조건', oninput: e => { touch(); F.payday = e.target.value; } });
  const memoInp = el('input', { id: 'eqc-memo', placeholder: '예: 유류 별도 · 현장 내 운반 포함', value: F.memo || '', disabled: ro || null, 'aria-label': '비고', oninput: e => { touch(); F.memo = e.target.value; } });
  const dateInp = el('input', { id: 'eqc-date', type: 'date', value: F.date || today(), disabled: ro || null, onchange: e => { touch(); F.date = e.target.value; } });

  // v=20261230-6 — 회사 DB 장비 기본데이터(종류·규격·차량번호·업체·운전원·연락처·단가) 검색 → 불러오기 → 작성 폼 자동 채움
  function openEquipSearch() {
    const res = el('div', { class: 'dbres', id: 'eqc-res' });
    const nrm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
    const dig = s => String(s || '').replace(/\D/g, '');
    const inp = el('input', { id: 'eqc-q', type: 'search', placeholder: '장비 종류·규격 · 업체명 · 차량번호 · 운전원 · 전화번호', 'aria-label': '회사 DB 장비 검색', oninput: e => draw(e.target.value) });
    const LIMIT = 20;
    const match = (q, x) => { const hay = nrm([x.kind, x.spec, x.reg_no, x.vendor, x.op_name, x.op_phone, x.drive, x.biz_no].join(' ')); if (hay.includes(q)) return true; const qd = dig(q); return qd.length >= 2 && (dig(x.op_phone).includes(qd) || dig(x.reg_no).includes(qd)); };
    function draw(raw) {
      const q = nrm(raw);
      if (!q) { res.replaceChildren(el('div', { class: 'ksub' }, '장비 종류·규격·업체명·차량번호·운전원(연락처)으로 검색하면 회사 DB 장비가 나옵니다 — [불러오기]를 누르면 업체·운전원·단가가 계약서 작성 폼에 자동으로 채워집니다.')); return; }
      const all = eqs.filter(x => match(q, x));
      if (!all.length) { res.replaceChildren(el('div', { class: 'ksub', id: 'eqc-res-empty' }, '검색어와 맞는 장비가 회사 DB에 없습니다.')); return; }
      res.replaceChildren(el('div', { class: 'ksub', id: 'eqc-res-count' }, '검색 결과 ' + all.length + '대' + (all.length > LIMIT ? ' 중 상위 ' + LIMIT + '대 표시 — 검색어를 좁혀 보세요.' : '')),
        ...all.slice(0, LIMIT).map(x => {
          const basis = x.monthly ? '월대' : '일대';
          const meta = [x.vendor || '업체 미입력', x.reg_no || '번호 없음', x.drive || '', x.op_name ? '운전원 ' + x.op_name + (x.op_phone ? ' ' + x.op_phone : '') : '', basis + ' ' + num(rateOf(x, basis))].filter(Boolean).join(' · ');
          return el('div', { class: 'dbrow', 'data-eqc-eq': x.id },
            el('div', { class: 'dbmain' }, el('b', null, eqName(x)), ' ', el('span', { class: 'ksub dbmeta' }, meta)),
            x.id === cur.id ? el('span', { class: 'chip ok' }, '지금 선택됨') : null,
            el('button', { type: 'button', class: 'btn sm pri', id: 'eqc-load-' + x.id, 'data-eqc-load': x.id, onclick: () => load(x) }, '불러오기'));
        }));
    }
    function load(q) {
      const prev = F;
      S.eqc = Object.assign(defaultsFor(q, sites, {}), { fuel: prev.fuel, freight: prev.freight, payday: prev.payday, memo: prev.memo, date: prev.date });
      closeModal();
      render();
      flash(eqName(q) + ' 기본정보를 불러왔습니다 — 업체·운전원·단가가 자동으로 채워졌습니다. 현장·기간·바뀐 단가만 확인하세요.');
    }
    openModal('🔍 장비 검색·불러오기 (회사 DB)', el('div', { class: 'col', style: 'gap:8px' },
      el('div', { class: 'sub' }, '회사 DB에 저장된 장비 기본정보(종류·규격·차량번호·업체·운전원·연락처·단가)를 검색해 건설기계 임대차계약서 작성 폼에 자동으로 채웁니다. 현장·임대 기간·바뀐 단가만 고치세요.'),
      el('label', { class: 'f' }, '검색어', inp), res),
      [el('button', { type: 'button', class: 'btn', id: 'eqc-q-close', onclick: closeModal }, '닫기')]);
    draw('');
    setTimeout(() => inp.focus(), 30);
  }

  const auto = el('div', { class: 'eqc-auto', id: 'eqc-auto' },
    el('div', null, el('b', null, '임차인 (사업주) — 자동 입력'), el('span', { class: 'ksub' }, ' ' + [co.name, co.ceo_name ? '대표 ' + co.ceo_name : '', co.biz_no ? '사업자등록번호 ' + co.biz_no : '', co.phone ? '연락처 ' + co.phone : '', co.address].filter(Boolean).join(' · '))),
    el('div', null, el('b', null, '임대인 (장비업체) — 자동 입력'), el('span', { class: 'ksub' }, ' ' + [cur.vendor || '업체 미입력', cur.biz_no ? '사업자등록번호 ' + cur.biz_no : '', cur.ceo ? '대표 ' + cur.ceo : '', cur.vphone ? '연락처 ' + cur.vphone : ''].filter(Boolean).join(' · '))),
    el('div', null, el('b', null, '건설기계'), el('span', { class: 'ksub' }, ' ' + [eqName(cur), cur.reg_no ? '등록번호 ' + cur.reg_no : '', cur.drive ? '운전형태 ' + cur.drive : '', cur.op_name ? '운전원 ' + cur.op_name : ''].filter(Boolean).join(' · '))));

  wrap.append(el('div', { class: 'row', style: 'margin:0 0 4px;gap:8px;align-items:center' },
      el('span', { class: 'ksub', id: 'eqc-load-hint', style: 'flex:1 1 240px;min-width:0' }, '검색·불러오기: 장비 종류·차량번호·업체·운전원으로 찾아 [불러오기] 한 번이면 차량번호·업체·운전원·단가가 작성 폼에 자동으로 들어옵니다. 현장·기간·바뀐 단가만 고치세요.'),
      el('button', { type: 'button', class: 'btn sm pri', id: 'eqc-search', onclick: openEquipSearch }, '🔍 장비 검색·불러오기')),
    auto,
    el('div', { class: 'row' },
      el('label', { class: 'f', style: 'flex:2 1 260px' }, '장비 (임대인)', eqSel),
      el('label', { class: 'f', style: 'flex:2 1 220px' }, '사용 현장', siteSel),
      el('label', { class: 'f' }, '임대 구분', basisSel)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '임대 시작일', startInp),
      el('label', { class: 'f' }, '임대 종료일 (미정이면 비움)', endInp),
      el('label', { class: 'f' }, F.basis === '월대' ? '월 임대료 (원, 공급가)' : '일 임대료 (원, 공급가)', rateInp)),
    el('div', { class: 'row' },
      el('label', { class: 'f' }, '유류비 부담', fuelSel),
      el('label', { class: 'f' }, '운반비 부담', freightSel),
      el('label', { class: 'f', style: 'flex:2 1 220px' }, '지급 조건', paydayInp)),
    el('div', { class: 'row', style: 'align-items:end' },
      el('label', { class: 'f', style: 'flex:2 1 220px' }, '비고', memoInp),
      el('label', { class: 'f', style: 'flex:0 1 180px' }, '계약일', dateInp),
      el('button', { type: 'button', class: 'btn pri', id: 'eqc-open', onclick: () => openEquipContractModal(cur.id) }, ro ? '계약서 보기 (열람 · 인쇄/PDF)' : '계약서 보기 · 인쇄/PDF')),
    ro ? el('div', { class: 'ksub', id: 'eqc-ro-note' }, '대표 · 보기 전용 — 장비·현장·기간·조건 입력은 잠겨 있고, 계약서 열람과 인쇄/PDF 저장만 할 수 있습니다.') : null,
    el('div', { class: 'ksub', style: 'margin-top:6px' }, '계약서는 인쇄·PDF 저장용 문서입니다. 월대 임대차를 원가 장비비에 반영하려면 [월대 장비]에서 [월대 장비 저장]으로 등록하거나, 계약서 창의 [월대 임대차 저장]을 쓰세요.'));
  return wrap;
}

/* ===================== 계약서 문서 모달 ===================== */

const drow = (k, v) => el('tr', null, el('th', { scope: 'row' }, k), el('td', null, v));
const txtBlock = lines => el('div', { class: 'tdtext' }, lines.map(t => el('div', null, t)));

export function openEquipContractModal(eqId) {
  const ro = isExec();
  const eqs = (S.data.equipment || []).filter(q => q.active !== false);
  if (!eqs.length) { flash('먼저 [장비 등록]에서 장비를 등록해 주세요.', 'warn'); return; }
  const sites = isHQ() || isExec() ? allSites() : mySites();
  const cur = eqs.find(q => q.id === eqId) || eqs.find(q => q.id === (S.eqc && S.eqc.eq)) || eqs[0];
  // 폼(S.eqc)에 이 장비 값이 있으면 그 값을, 아니면(행에서 바로 열면) 이 장비 기본값을 쓴다.
  let F;
  if (S.eqc && S.eqc.eq === cur.id) {
    F = Object.assign(emptyEqc(), S.eqc);
    if (!sites.some(s => s.id === F.site)) F.site = sites[0] ? sites[0].id : '';
  } else {
    F = defaultsFor(cur, sites, {});
    const keep = S.eqc || {};
    F = Object.assign(F, { fuel: keep.fuel || '임차인', freight: keep.freight || '임차인', payday: keep.payday || '작업 종료 후 10일 이내 (월대는 매월 말일)', memo: keep.memo || '', date: keep.date || today() });
  }
  const co = S.company || {};
  const site = siteById(F.site) || {};
  const basis = BASIS.includes(F.basis) ? F.basis : (cur.monthly ? '월대' : '일대');
  const rate = Number(String(F.rate || '').replace(/[^\d.-]/g, '')) || 0;
  const s0 = F.start || today(), e0 = F.end || '';
  let days = '';
  if (s0 && e0) { const d = Math.round((new Date(e0 + 'T00:00:00') - new Date(s0 + 'T00:00:00')) / 86400000) + 1; days = d > 0 ? ' (' + d + '일)' : ''; }
  const lessor = [cur.vendor || '업체 미입력', cur.biz_no ? '사업자등록번호 ' + cur.biz_no : '', cur.ceo ? '대표 ' + cur.ceo : '', cur.vphone ? '연락처 ' + cur.vphone : ''].filter(Boolean).join(' · ');
  const lessee = [co.name || '—', co.ceo_name ? '대표 ' + co.ceo_name : '', co.biz_no ? '사업자등록번호 ' + co.biz_no : '', co.phone ? '연락처 ' + co.phone : ''].filter(Boolean).join(' · ');
  const op = cur.op_name ? ' · 운전원 ' + cur.op_name + (cur.op_phone ? ' (' + cur.op_phone + ')' : '') : '';
  const clauses = [
    '제1조 (목적) 임대인은 별기 건설기계를 임차인에게 임대하고, 임차인은 이 계약에서 정한 임대료를 지급한다.',
    '제2조 (사용·관리) 임차인은 건설기계를 선량한 관리자의 주의로 사용하여야 하며, 임대인의 사전 서면 동의 없이 제3자에게 전대·양도·담보 제공할 수 없다.',
    '제3조 (임대료·정산) 임대료는 위 임대 구분(' + basis + ')과 단가에 따르며, 현장 작업일보(장비 투입 기록)에 따라 정산한다. 임대료는 공급가액 기준(부가세 별도)이다.',
    '제4조 (유류비·운반비) 유류비는 ' + (F.fuel || '임차인') + '이(가) 부담하고, 운반비(현장 반입·반출)는 ' + (F.freight || '임차인') + '이(가) 부담한다.',
    '제5조 (운전원·안전·보험) 운전형태가 고용 기사인 경우 임대인은 자격을 갖춘 운전원을 배치하며, 정기점검·안전검사와 대인·대물 보험은 임대인이 부담한다. 운전형태가 사업주 직접 운전인 경우 임차인이 사업주(또는 소속 운전원)로 운전한다.',
    '제6조 (해지·반환) 계약 기간 중 해지하려면 상대방에게 7일 전 서면으로 통지한다. 임대 기간 종료 후 임차인은 건설기계를 임대인에게 반환한다.',
    '제7조 (분쟁) 이 계약에 따른 분쟁은 대한민국 법률을 적용하며, 임차인 사업장 소재지 관할 법원을 제1심 법원으로 한다.',
  ];

  const doc = el('div', { class: 'doc', id: 'eq-doc' },
    el('h3', null, '건설기계 임대차계약서'),
    el('div', { class: 'dsub' }, '계약일 ' + dlabel(F.date || today()) + ' · ' + (site.name || '현장 미선택') + ' · ' + (co.name || '')),
    el('table', null, el('tbody', null,
      drow('임대인 (장비업체)', lessor),
      drow('임차인 (사업주)', el('div', null, el('div', null, lessee), co.address ? el('div', { class: 'fine' }, '주소 ' + co.address) : null)),
      drow('건설기계', [eqName(cur), cur.reg_no ? '등록번호 ' + cur.reg_no : '', cur.drive ? '운전형태 ' + cur.drive : ''].filter(Boolean).join(' · ')),
      drow('운전원', cur.op_name ? cur.op_name + (cur.op_phone ? ' (' + cur.op_phone + ')' : '') : '—'),
      drow('사용 현장', (site.name || '—') + (site.addr ? ' (' + site.addr + ')' : '')),
      drow('임대 기간', dshort(s0) + ' ~ ' + (e0 ? dshort(e0) : '기간 미정 (해지 통지 시까지)') + days),
      drow('임대 구분 · 임대료', basis + ' · ' + won(rate) + (basis === '월대' ? ' / 월 (부가세 별도)' : ' / 일 (부가세 별도)')),
      drow('지급 조건', F.payday || '—'),
      drow('유류비 부담', F.fuel || '—'),
      drow('운반비 부담', F.freight || '—'),
      drow('비고', F.memo || '—'),
      drow('계약 조항', txtBlock(clauses)),
      drow('서명·날인', el('div', { class: 'tdtext' },
        el('div', null, '임대인 ' + (cur.vendor || '') + ' (서명 또는 인)　　/　　임차인 ' + (co.name || '') + (co.ceo_name ? ' 대표 ' + co.ceo_name : '') + ' (서명 또는 인)'),
        el('div', { class: 'fine' }, '작성일 ' + (F.date || today()) + ' · 공무온(GONGMUON) 생성 문서')))
    )));

  const doPrint = () => {
    const old = document.title;
    document.title = '건설기계임대차계약서_' + (cur.kind || '장비') + '_' + (F.date || today());
    try { window.print(); } catch (e) { flash('이 화면에서는 인쇄가 막혀 있습니다.', 'warn'); }
    setTimeout(() => { document.title = old; }, 800);
  };

  // 전달 문구 — 장비·업체·현장·기간·임대료·지급조건 + 사업주(임차인) 5개 정보만 담는다 (계좌·주민번호 등 민감정보 제외)
  const eqMsg = () => [
    '[단테종합건설] 건설기계 임대차계약서 안내',
    '· 장비: ' + eqName(cur) + (cur.reg_no ? ' (등록번호 ' + cur.reg_no + ')' : ''),
    '· 업체: ' + [cur.vendor || '업체 미입력', cur.ceo ? '대표 ' + cur.ceo : '', cur.biz_no ? '사업자등록번호 ' + cur.biz_no : '', cur.vphone ? '연락처 ' + cur.vphone : ''].filter(Boolean).join(' · '),
    '· 현장: ' + (site.name || '—'),
    '· 임대 기간: ' + dshort(s0) + ' ~ ' + (e0 ? dshort(e0) : '기간 미정 (해지 통지 시까지)') + days,
    '· 임대료: ' + basis + ' ' + won(rate) + (basis === '월대' ? ' / 월' : ' / 일') + ' (공급가액, 부가세 별도)',
    '· 지급 조건: ' + (F.payday || '—') + ' · 유류비 ' + (F.fuel || '임차인') + ' 부담 · 운반비 ' + (F.freight || '임차인') + ' 부담',
    '· 임차인(사업주): ' + [co.name, co.ceo_name ? '대표 ' + co.ceo_name : '', co.biz_no ? '사업자등록번호 ' + co.biz_no : '', co.phone ? '연락처 ' + co.phone : '', co.address].filter(Boolean).join(' · '),
    '계약서 원본(인쇄·PDF)은 현장에서 확인·서명해 주세요. 문의는 위 연락처로 주세요.',
  ].join('\n');
  const acts = [
    ...(ro ? [] : deliveryButtons({ getText: eqMsg, phone: () => cur.vphone || cur.op_phone || '', title: () => eqName(cur) + ' 건설기계 임대차계약서', prefix: 'eqdlv' })),
    el('button', { type: 'button', class: 'btn pri sm', id: 'eq-doc-print', onclick: doPrint }, '인쇄 / PDF 저장')];
  // 월대 임대차 저장 — 대표(보기 전용)만 막고, 본사·현장소장(배정 현장 기준)은 저장할 수 있다
  if (!ro && basis === '월대' && rate > 0) {
    acts.push(el('button', { type: 'button', class: 'btn dark sm', id: 'eq-doc-save', onclick: async ev => {
      ev.target.disabled = true;
      const dup = (S.data.rentals || []).some(r => live(r) && r.equipment_id === cur.id && r.start_date === s0);
      if (dup) { flash('같은 장비·같은 시작일의 월대 임대차가 이미 등록되어 있습니다.', 'warn'); ev.target.disabled = false; return; }
      const res = await insertRow('equipment_rentals', {
        company_id: S.company.id, site_id: F.site, equipment_id: cur.id, name: eqName(cur), vendor: cur.vendor || null,
        monthly_rate: Math.round(rate), start_date: s0, end_date: e0 || null,
      });
      if (!res.ok) { flash(res.message, 'bad'); ev.target.disabled = false; return; }
      flash('월대 임대차를 저장했습니다 — 현장 원가 장비비에 반영됩니다.');
      closeModal();
      await reloadNow();
    } }, '월대 임대차 저장'));
  }
  acts.push(el('span', { class: 'ksub', style: 'align-self:center' }, ro ? '대표 · 보기 전용 — 열람·인쇄만 가능합니다' : '브라우저 인쇄 창의 대상을 PDF로 저장으로 고르면 PDF 계약서가 만들어집니다'));
  openModal('건설기계 임대차계약서 · ' + eqName(cur) + (ro ? ' (보기 전용)' : ''), el('div', { class: 'col', style: 'gap:10px', id: 'eqc-preview' }, doc), acts);
}
