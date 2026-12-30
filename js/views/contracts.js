// 일용근로자 근로계약서 — 근로기준법 §17(근로조건 명시·서면 교부)·§48(임금명세서)·§55(주휴일)·§56(연장·야간·휴일 가산)·§60(연차유급휴가)
// 2026-12-22 법적 보완: 주휴·연차 명시 / 일당 임금 구성·계산방법 분리(통상시급·기본급·주휴수당·최저임금 자동판정) /
//                     서명 후 사본 인쇄·PDF 저장 + 교부 일시 기록 / 4대보험·세금 공제 안내 / 사업주·근로자 필수 기재란
import { S } from '../state.js?v=20261230-5';
import { el, dshort, won, num, unc, moneyInput, flash, fmtTime, openModal, closeModal, mfull, mlabel, monthEnd, today, deliveryButtons } from '../util.js?v=20261230-5';
import { mySites, siteById, siteName, logWorkersOf, roleLabel, isExec } from '../derive.js?v=20261230-5';
import { ratesFor, WORK_MULT, CONTRACT_TERMS_VERSION, BUCKET } from '../config.js?v=20261230-5';
import { getSignedUrl, saveLaborContract, setContractDelivery } from '../data.js?v=20261230-5';
import { render, reloadNow } from '../shell.js?v=20261230-5';

/* ===================== 전달 문구 (카톡·문자 — 민감정보 제외) ===================== */
// 사업주 5개 정보: 상호 · 대표자 · 사업자등록번호 · 연락처 · 사업장 주소
function employerText(e) {
  const co = S.company || {};
  const name = (e && e.name) || co.name || '';
  const ceo = (e && e.ceo_name) || co.ceo_name || '';
  const biz = (e && e.biz_no) || co.biz_no || '';
  const phone = (e && e.phone) || co.phone || '';
  const addr = (e && e.address) || co.address || '';
  return [name, ceo ? '대표 ' + ceo : '', biz ? '사업자등록번호 ' + biz : '', phone ? '연락처 ' + phone : '', addr].filter(Boolean).join(' · ');
}
// 근로자·현장·기간·직종·일급·지급일 + 사업주 정보만 담는다 (생년월일·주소·계좌·주민번호 등 민감정보는 넣지 않는다)
function laborContractMessage(o) {
  return [
    '[단테종합건설] 일용근로자 근로계약서 안내',
    '· 근로자: ' + (o.name || ''),
    '· 직종: ' + (o.job || '—'),
    '· 현장: ' + (o.site || '—'),
    '· 계약 기간: ' + (o.period || '—'),
    '· 일급: ' + won(Number(o.wage) || 0) + ' (' + (o.hours || 8) + '시간 기준)',
    '· 임금 지급: ' + (o.payday || '월 정산'),
    '· 사업주: ' + (o.employer || employerText(null)),
    '계약서 원본은 현장에서 확인·서명해 주세요. 문의는 사업주 연락처로 주세요.',
  ].join('\n');
}

/* ===================== 안내 문구 (근로기준법) ===================== */

export const CONTRACT_OT_TEXT = '연장·야간·휴일근로 가산(근로기준법 §56): 연장근로(1일 8시간 초과) 통상시급의 150% 이상 · 야간근로(22:00~06:00) 150% 이상 · 휴일근로 8시간 이내 150% 이상, 8시간 초과 200% 이상. 연장과 야간이 겹치면 가산이 중첩되어 통상시급의 200% 이상(휴일 8시간 초과 + 야간은 250% 이상)을 지급합니다. 회사 공수 기준: 기본 1.0공수 08:00~17:00(휴게 1시간) · 야근 1.5공수(연장) · 철야 2.0공수(연장+야간 중첩). 공수 금액이 법정 가산액보다 적으면 법정 가산액을 지급합니다. ※ 상시 5인 미만 사업장은 §56의 가산 의무가 적용되지 않습니다.';

export const CONTRACT_HOLI_LINES = [
  '주휴일(근로기준법 §55): 1주 소정근로시간이 15시간 이상이고 1주 소정근로일을 개근하면 1주에 1회 유급휴일을 부여합니다(주휴수당 = 통상시급 × 8시간). 4주를 평균한 1주 소정근로시간이 15시간 미만이면 적용되지 않습니다(§18③).',
  '연차유급휴가(근로기준법 §60): 1년간 80% 이상 출근한 근로자는 15일, 계속 근로기간이 1년 미만인 근로자는 1개월 개근 시 1일의 유급휴가를 부여합니다. 이 계약은 출근한 날 1일 단위의 일용계약이므로 1개월 미만 계속 근로한 경우에는 연차유급휴가가 발생하지 않으며, 1개월 이상 계속 근로하면 법정 기준에 따라 부여합니다.',
];

export const CONTRACT_PAYSLIP_TEXT = '임금을 지급할 때마다 임금의 구성항목·계산방법, 공제 내역, 임금 지급일, 임금 총액을 적은 임금명세서를 서면 또는 전자문서로 교부합니다(근로기준법 §48② · 위반 시 500만 원 이하 과태료).';

export function contractDeductLines(daily, rate) {
  const w = Math.round(Number(daily) || 0);
  const tax = w > 150000 ? Math.round((w - 150000) * 0.027) : 0;
  const local = w > 150000 ? Math.round(tax * 0.1) : 0;
  const ex = w > 150000
    ? ' (예: 일급 ' + won(w) + ' → 소득세 ' + num(tax) + '원, 지방소득세 ' + num(local) + '원)'
    : (w > 0 ? ' (일급 150,000원 이하는 소득세 0원)' : '');
  return [
    '소득세·지방소득세(소득세법): 일용근로소득은 (일급 − 150,000원) × 6% × 45%(실효 2.7%)를 원천징수하고, 지방소득세는 소득세의 10%입니다. 1일 원천징수 소득세가 1,000원 미만이면 소액부징수로 0원입니다.' + ex,
    '4대보험: 산재보험은 사업주 전액 부담(근로자 공제 없음). 고용보험은 일용근로자도 적용되어 실업급여 보험료의 1/2인 ' + rate.employ + '%를 근로자가 부담합니다. 국민연금(근로자 ' + rate.pension + '%)·건강보험(근로자 ' + rate.health + '%)은 1개월 이상 계속 근로하며 월 8일(국민연금) 또는 월 60시간(건강보험) 등 적용 요건을 충족할 때 직장가입자로 근로자 부담분이 발생합니다. ※ 요율은 ' + rate.year + '년 기준이며 법령·고시에 따라 달라질 수 있습니다.',
    '공제한 금액과 내역은 임금 지급 시 임금명세서에 적어 교부합니다.',
  ];
}

/* ===================== 임금 구성·계산 ===================== */

// 일급(일당) → 통상시급·기본급·주휴수당·최저임금 판정
//  · 별도(일용 기본): 통상시급 = 일급 ÷ 1일 소정근로시간, 기본급 = 일급, 주휴수당은 일급에 미포함(별도 지급)
//  · 포함: 주 5일 근무 기준 주 소정근로(5h) + 주휴(h) = 6h → 통상시급 = 5·일급 ÷ 6h = 일급 ÷ 1.2h,
//          기본급 = 통상시급 × h, 주휴수당 = 일급 − 기본급
export function calcWage(daily, opts) {
  const w = Math.max(0, Math.round(Number(daily) || 0));
  const h = Math.max(1, Math.min(24, Number(opts && opts.hours) || 8));
  const included = !!(opts && opts.weeklyIncluded);
  const rate = ratesFor(opts && opts.month);
  const mh = rate.hourly;
  if (!w) return { rate, w, h, included, hourly: 0, base: 0, weekly: 0, weeklySeparate: 0, pct: 0, ok: false, minDaily: 0 };
  let hourly, base, weekly;
  if (included) {
    hourly = Math.round(w / (h * 1.2));
    base = hourly * h;
    weekly = Math.max(0, w - base);
  } else {
    hourly = Math.round(w / h);
    base = w;
    weekly = 0;
  }
  return {
    rate, w, h, included, hourly, base, weekly,
    weeklySeparate: included ? 0 : hourly * h,
    pct: Math.round(hourly / mh * 1000) / 10,
    ok: hourly >= mh,
    minDaily: included ? Math.ceil(mh * h * 1.2) : mh * h,
  };
}

function breakdownLines(c) {
  if (!c.w) return [el('div', { class: 'fine' }, '일당을 입력하면 통상시급·기본급·주휴수당·최저임금 대비가 자동 계산됩니다.')];
  const lines = [];
  lines.push(el('div', null, el('b', null, '① 통상시급 ' + num(c.hourly) + '원/시간'), ' = 일급 ' + num(c.w) + '원 ÷ ' + (c.included ? (Math.round(c.h * 12) / 10) + '시간(소정근로 ' + c.h + '시간 + 주휴 ' + (Math.round(c.h * 2) / 10) + '시간)' : c.h + '시간')));
  lines.push(el('div', null, el('b', null, '② 기본급 ' + num(c.base) + '원'), ' = 통상시급 × ' + c.h + '시간 × 1일'));
  if (c.included) {
    lines.push(el('div', null, el('b', null, '③ 주휴수당 ' + num(c.weekly) + '원'), ' (일급에 포함) = 일급 ' + num(c.w) + '원 − 기본급 ' + num(c.base) + '원 (주 5일·1일 ' + c.h + '시간 근무 기준)'));
  } else {
    lines.push(el('div', null, el('b', null, '③ 주휴수당: 일급에 미포함(0원)'), ' — 1주 15시간 이상 개근하고 주휴일까지 근로관계가 유지되면 1일분 ' + num(c.weeklySeparate) + '원을 별도 지급(§55)'));
  }
  lines.push(el('div', null, el('b', null, '④ 연장·야간 가산'), ' = 야근 1.5공수(연장 150%) · 철야 2.0공수(연장+야간 중첩 200%) 기준'));
  lines.push(el('div', null,
    el('span', { class: 'chip ' + (c.ok ? 'ok' : 'bad'), id: 'lc-minwage-chip' }, c.ok ? ('최저임금 이상 · ' + c.pct + '%') : ('최저임금 미달 · ' + c.pct + '%')),
    ' ' + c.rate.year + '년 최저임금 ' + num(c.rate.hourly) + '원/시간 대비 ' + (c.ok ? '충족 (' + c.pct + '%)' : '미달 — 최소 일급 ' + num(c.minDaily) + '원')));
  return lines;
}

function fillBox(box, lines) { box.replaceChildren(...lines); }

/* ===================== 서명 패드 ===================== */

function sigPad(id, label) {
  const c = el('canvas', { id, width: '600', height: '160', class: 'pad', 'aria-label': label + ' 서명란' });
  const ctx = c.getContext('2d');
  let on = false, has = false;
  const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.addEventListener('pointerdown', e => {
    on = true; has = true;
    try { c.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    const [x, y] = pos(e);
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#111';
    ctx.beginPath(); ctx.moveTo(x, y);
  });
  c.addEventListener('pointermove', e => { if (!on) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); });
  const end = () => { on = false; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  const clearBtn = el('button', { type: 'button', class: 'btn sm noprint', id: id + '-clear', style: 'margin-top:6px;background:#fff;color:#111', onclick: () => { ctx.clearRect(0, 0, c.width, c.height); has = false; } }, '지우기');
  const box = el('div', null, el('div', { style: 'font-weight:700;font-size:13px;margin-bottom:4px;color:#344054' }, label), c, clearBtn);
  return { box, has: () => has, data: () => c.toDataURL('image/png'), canvas: c };
}

const drow = (k, v) => el('tr', null, el('th', { scope: 'row' }, k), el('td', null, v));
const txtBlock = lines => el('div', { class: 'tdtext' }, lines.map(t => el('div', null, t)));

/* ===================== 서명 전: 작성 모달 ===================== */

export function openContractModal(worker, month, siteId, existing) {
  if (existing) return openSignedContract(existing);
  const ro = isExec();
  const w = worker;
  const allSites = mySites();
  const defSite = siteId || w.site_id || (allSites[0] && allSites[0].id) || '';
  const sites = allSites.filter(s => s.status !== '준공' || s.id === defSite);
  // 지난 계약서 스냅샷(있으면)을 기본값으로 — 사업주 주소·근로자 생년월일/주소는 명부에 없을 수 있어 마지막 계약서 값을 이어 쓴다.
  const prev = (S.data.laborContracts || [])
    .filter(c => c.worker_id === w.id)
    .sort((a, b) => String(b.signed_at || b.created_at || '').localeCompare(String(a.signed_at || a.created_at || '')))[0] || null;
  const pe = (prev && prev.employer) || {};
  const pw = (prev && prev.worker_info) || {};
  const co = S.company || {};

  /* --- 사업주(필수 기재) --- */
  const empName = el('input', { id: 'lc-emp-name', class: 'lc-sm', value: co.name || pe.name || '', placeholder: '상호', autocomplete: 'off' });
  const empCeo = el('input', { id: 'lc-emp-ceo', class: 'lc-sm', value: co.ceo_name || pe.ceo_name || '', placeholder: '대표자 성명', autocomplete: 'off' });
  const empBiz = el('input', { id: 'lc-emp-biz', class: 'lc-sm', value: co.biz_no || pe.biz_no || '', placeholder: '사업자등록번호', autocomplete: 'off' });
  const empPhone = el('input', { id: 'lc-emp-phone', class: 'lc-sm', value: co.phone || pe.phone || '', placeholder: '대표 연락처', autocomplete: 'off', inputmode: 'tel' });
  const empAddr = el('input', { id: 'lc-emp-addr', class: 'lc-sm', value: co.address || pe.address || '', placeholder: '사업장 주소', autocomplete: 'off' });

  /* --- 근로자(필수 기재) --- */
  const wkBirth = el('input', { id: 'lc-wk-birth', class: 'lc-sm', type: 'date', value: w.birth || pw.birth || '' });
  const wkPhone = el('input', { id: 'lc-wk-phone', class: 'lc-sm', value: w.phone || pw.phone || '', placeholder: '연락처', autocomplete: 'off', inputmode: 'tel' });
  const wkAddr = el('input', { id: 'lc-wk-addr', class: 'lc-sm', value: w.addr || pw.addr || '', placeholder: '주소', autocomplete: 'off' });

  /* --- 근무 장소 · 임금 --- */
  const siteSel = el('select', { id: 'lc-site', class: 'lc-sm' },
    sites.map(s => el('option', { value: s.id, selected: s.id === defSite }, s.name)));
  const wageInp = moneyInput({ id: 'lc-wage', class: 'lc-sm', value: (Number(w.wage) || 0) ? num(w.wage) : '', placeholder: '일당 (예: 170,000)' });
  const hoursInp = el('input', { id: 'lc-hours', class: 'lc-sm', type: 'number', step: '0.5', min: '1', max: '12', value: '8', 'aria-label': '1일 소정근로시간' });
  const weeklySel = el('select', { id: 'lc-weekly', class: 'lc-sm' },
    el('option', { value: 'sep', selected: true }, '별도 지급 (일급에 미포함)'),
    el('option', { value: 'inc' }, '일급에 포함 (주 5일 40시간 기준)'));
  const paydayInp = el('input', { id: 'lc-payday', class: 'lc-sm', value: '매월 10일 (전월분)' });
  const hoursText = '08:00~17:00 (휴게 12:00~13:00 1시간) · 기본 1.0공수 = 8시간 · 야간근로 시간대 22:00~06:00';

  const bdBox = el('div', { class: 'bd', id: 'lc-breakdown' });
  const dedBox = el('div', { class: 'bd', id: 'lc-deduct' });
  const calcNow = () => calcWage(unc(wageInp.value), { hours: Number(hoursInp.value) || 8, weeklyIncluded: weeklySel.value === 'inc', month });
  const refreshCalc = () => {
    const c = calcNow();
    fillBox(bdBox, breakdownLines(c));
    fillBox(dedBox, contractDeductLines(c.w, c.rate).map(t => el('div', null, t)));
  };
  wageInp.addEventListener('input', refreshCalc);
  wageInp.addEventListener('change', refreshCalc);
  hoursInp.addEventListener('input', refreshCalc);
  hoursInp.addEventListener('change', refreshCalc);
  weeklySel.addEventListener('change', refreshCalc);
  refreshCalc();

  /* --- 서명 · 동의 --- */
  const sp = sigPad('lc-sign', '근로자 ' + w.name + ' 서명');
  const agree = el('input', { type: 'checkbox', id: 'lc-agree' });
  const ident = el('input', { type: 'checkbox', id: 'lc-ident' });

  const reqMark = () => el('span', { class: 'req' }, '*');
  const fld = (label, node, req) => el('label', { style: 'display:flex;flex-direction:column;gap:2px' }, el('span', null, label, req ? reqMark() : null), node);

  const doc = el('div', { class: 'doc', id: 'lc-doc' },
    el('h3', null, '일용근로자 근로계약서'),
    el('div', { class: 'dsub' }, mfull(month) + '분 · 근로기준법 제17조에 따른 근로조건 명시'),
    el('table', null, el('tbody', null,
      drow('사업주', el('div', null,
        el('div', { class: 'lc-grid' }, fld('상호', empName, true), fld('대표자', empCeo, true), fld('사업자등록번호', empBiz, true), fld('연락처', empPhone, false)),
        el('div', { style: 'margin-top:6px' }, fld('사업장 주소', empAddr, true)))),
      drow('근로자', el('div', null,
        el('div', null, el('b', null, w.name), ' (' + (w.job || '직종') + ' · 소속 ' + (w.org || w.pay_type || '—') + ')'),
        el('div', { class: 'lc-grid', style: 'margin-top:6px' }, fld('생년월일', wkBirth, true), fld('연락처', wkPhone, true)),
        el('div', { style: 'margin-top:6px' }, fld('주소', wkAddr, true)))),
      drow('근무 장소', siteSel),
      drow('계약 기간', el('div', { class: 'tdtext' },
        el('div', null, dshort(month + '-01') + ' ~ ' + dshort(month + '-' + monthEnd(month)) + ' 중 출근한 날 1일 단위'),
        el('div', { class: 'fine' }, '1일 단위 근로계약 — 출근한 날에 한해 근로관계가 성립하고 그날로 종료됩니다.'))),
      drow('임금 (일급)', el('div', null,
        el('div', { class: 'lc-grid' }, fld('일당(일급)', wageInp, true), fld('1일 소정근로시간 (시간)', hoursInp, false), fld('주휴수당', weeklySel, true)),
        el('div', { class: 'fine', style: 'margin-top:4px' }, '※ 일급은 위 임금 구성·계산방법에 따라 계산됩니다.'))),
      drow('임금 구성·계산방법', bdBox),
      drow('연장·야간·휴일 가산', txtBlock([CONTRACT_OT_TEXT])),
      drow('주휴일·연차유급휴가', txtBlock(CONTRACT_HOLI_LINES)),
      drow('근로시간·휴게', txtBlock([hoursText])),
      drow('임금 지급', el('div', null,
        el('div', { class: 'lc-grid' }, fld('지급일', paydayInp, true)),
        el('div', { class: 'fine', style: 'margin-top:4px' }, '근로자 본인 명의의 계좌로 입금합니다' + (w.bank || w.acct ? ' (' + [w.bank, w.acct].filter(Boolean).join(' ') + ')' : ' (계좌는 근로자 명부에서 확인)') + '.'))),
      drow('공제·4대보험·세금', dedBox),
      drow('임금명세서 교부', txtBlock([CONTRACT_PAYSLIP_TEXT])),
      drow('사본 교부', txtBlock(['이 계약서는 서면 또는 「전자문서 및 전자거래 기본법」에 따른 전자문서로 작성하며, 서명을 저장한 뒤 근로자에게 사본 1부를 교부합니다(근로기준법 §17②). 교부 방식과 일시는 이 화면에서 기록합니다.'])),
      drow('서명', el('div', null, sp.box,
        el('div', { class: 'fine', style: 'margin-top:4px' }, '근로자 본인이 확인하고 서명합니다. (작성자 ' + ((S.membership && S.membership.name) || '현장') + ' · ' + roleLabel() + ')')))
    )));

  const body = el('div', { class: 'col' },
    el('div', { class: 'note warn noprint' }, '근로기준법 §17에 따른 필수 항목(임금 구성·계산방법, 소정근로시간, 주휴일, 연차유급휴가)을 모두 넣은 계약서입니다. ',
      el('b', null, '*'), ' 는 필수 기재 사항이며, 최저임금 미달이면 저장할 수 없습니다.'),
    el('div', { class: 'sub noprint' }, '근로계약서는 현장별·월별로 작성합니다. 여러 현장에 출역하면 현장마다 따로 받습니다.'),
    doc,
    el('div', { class: 'lc-checks noprint' },
      el('label', { class: 'ck' }, ident, el('span', null, '서명자가 위 근로자 본인임을 확인했습니다. (대면 서명)')),
      el('label', { class: 'ck' }, agree, el('span', null, '근로자가 위 근로조건을 확인했고, 근로계약서 사본(서면·전자문서)을 교부받는 데 동의합니다. (근로기준법 §17②)'))),
    el('div', { class: 'sub noprint', style: 'font-size:12px' }, '서명을 저장하면 근로자 서명 이미지가 비공개 Storage(signatures)에 보관되고, 이어서 사본 인쇄·PDF 저장과 교부 일시 기록을 할 수 있습니다.'));

  const reqInputs = [empName, empCeo, empBiz, empAddr, wkBirth, wkPhone, wkAddr, siteSel, wageInp, paydayInp];
  reqInputs.forEach(i => i.addEventListener('input', () => i.classList.remove('miss')));

  const saveBtn = el('button', { type: 'button', class: 'btn pri', id: 'lc-save', onclick: async () => {
    reqInputs.forEach(i => i.classList.remove('miss'));
    const miss = [];
    const need = (inp, label) => { if (!String(inp.value || '').trim()) { miss.push(label); inp.classList.add('miss'); } };
    need(empName, '사업주 상호'); need(empCeo, '사업주 대표자'); need(empBiz, '사업자등록번호'); need(empAddr, '사업장 주소');
    need(wkBirth, '근로자 생년월일'); need(wkPhone, '근로자 연락처'); need(wkAddr, '근로자 주소'); need(siteSel, '근무 장소');
    need(wageInp, '일당'); need(paydayInp, '임금 지급일');
    if (miss.length) { flash('필수 기재 사항이 비어 있습니다: ' + miss.join(', '), 'warn'); const f = doc.querySelector('.miss'); if (f) { try { f.scrollIntoView({ block: 'center' }); if (f.focus) f.focus(); } catch (e) { /* */ } } return; }
    const c = calcNow();
    if (!c.rate.known) { flash(month.slice(0, 4) + '년 최저임금이 아직 등록되지 않아 계약서를 저장할 수 없습니다. 공무온에 문의해 주세요.', 'bad'); return; }
    if (!c.ok) { flash('최저임금(' + num(c.rate.hourly) + '원/시간, ' + c.rate.year + '년)에 미달하는 계약은 저장할 수 없습니다. 일당을 올려 주세요.', 'bad'); wageInp.classList.add('miss'); return; }
    if (!sp.has()) { flash('근로자 서명란에 서명을 받아 주세요.', 'warn'); return; }
    if (!ident.checked) { flash('서명자가 위 근로자 본인임을 확인해 주세요.', 'warn'); return; }
    if (!agree.checked) { flash('근로자가 근로조건 확인 및 사본 교부에 동의했는지 체크해 주세요.', 'warn'); return; }
    saveBtn.disabled = true; saveBtn.textContent = '저장 중…';
    const siteId2 = siteSel.value;
    const daily = c.w;
    const now = new Date().toISOString();
    const payload = {
      company_id: S.company.id,
      site_id: siteId2,
      worker_id: w.id,
      worker_name: w.name,
      job: w.job || null,
      contract_month: month,
      wage: daily,
      weekly_pay: c.included ? c.weekly : null,
      hours: hoursText,
      payday: paydayInp.value.trim(),
      method: '대면 서명 (' + ((S.membership && S.membership.name) || roleLabel()) + ' 휴대폰)',
      delivery: null,
      delivery_at: null,
      signed_at: now,
      employer: { name: empName.value.trim(), ceo_name: empCeo.value.trim(), biz_no: empBiz.value.trim(), address: empAddr.value.trim(), phone: empPhone.value.trim() || null },
      worker_info: { name: w.name, job: w.job || null, org: w.org || null, pay_type: w.pay_type || null, birth: wkBirth.value || null, phone: wkPhone.value.trim(), addr: wkAddr.value.trim(), bank: w.bank || null, acct: w.acct || null, holder: w.holder || null },
      wage_breakdown: { daily_wage: daily, daily_hours: c.h, weekly_included: c.included, hourly_ordinary: c.hourly, base_pay: c.base, weekly_allowance: c.weekly, weekly_separate: c.weeklySeparate, weekly_separate_daily: c.included ? 0 : c.hourly * c.h, overtime_mult: WORK_MULT.overtime, night_mult: WORK_MULT.night, min_wage_hourly: c.rate.hourly, min_wage_pct: c.pct },
      min_wage_hourly: c.rate.hourly,
      min_wage_ok: c.ok,
      terms_version: CONTRACT_TERMS_VERSION,
    };
    const res = await saveLaborContract(payload, sp.data());
    if (!res.ok) { saveBtn.disabled = false; saveBtn.textContent = '서명 저장'; flash(res.message, 'bad'); return; }
    await reloadNow();
    closeModal();
    flash('근로자 서명을 저장했습니다. 사본을 근로자에게 교부한 뒤 [사본 교부 완료 기록]을 눌러 일시를 기록하세요.');
    const saved = (S.data.laborContracts || []).find(x => x.id === res.id);
    if (saved) setTimeout(() => openSignedContract(saved), 80);
  } }, '서명 저장');

  const draftMsg = () => laborContractMessage({
    name: w.name, job: w.job, site: siteName(siteSel.value),
    period: dshort(month + '-01') + ' ~ ' + dshort(month + '-' + monthEnd(month)) + ' 중 출근한 날 1일 단위',
    wage: unc(wageInp.value), hours: Number(hoursInp.value) || 8, payday: paydayInp.value.trim(),
    employer: [empName.value.trim(), empCeo.value.trim() ? '대표 ' + empCeo.value.trim() : '', empBiz.value.trim() ? '사업자등록번호 ' + empBiz.value.trim() : '', empPhone.value.trim() ? '연락처 ' + empPhone.value.trim() : '', empAddr.value.trim()].filter(Boolean).join(' · '),
  });
  openModal(w.name + ' · ' + mlabel(month) + ' 근로계약서 작성' + (siteById(defSite) ? ' · ' + siteName(defSite) : ''), body,
    [...(ro ? [] : deliveryButtons({ getText: draftMsg, phone: () => wkPhone.value, title: () => w.name + ' 근로계약서', prefix: 'lcdlv' })), saveBtn]);
}

/* ===================== 서명 후: 완료본 · 사본 교부 ===================== */

function sigImgEl(contract) {
  const box = el('div');
  if (contract.signature_path) {
    const img = el('img', { class: 'sigimg', alt: contract.worker_name + ' 서명' });
    box.append(img);
    getSignedUrl(BUCKET.signatures, contract.signature_path).then(u => { if (u) img.src = u; }).catch(() => { /* */ });
  } else {
    box.append(el('div', { class: 'fine' }, '(서명 이미지 없음)'));
  }
  return box;
}

export function openSignedContract(c) {
  const ro = isExec();   // 대표 · 보기 전용 — 인쇄·PDF 저장은 허용, 교부 일시 기록은 숨김
  const emp = c.employer || {};
  const wk = c.worker_info || {};
  const bd = c.wage_breakdown || {};
  const rate = ratesFor(c.contract_month);
  if (Number(c.min_wage_hourly)) rate.hourly = Number(c.min_wage_hourly); // 서명 당시 기준
  const calc = {
    rate,
    w: Number(bd.daily_wage != null ? bd.daily_wage : c.wage) || 0,
    h: Number(bd.daily_hours) || 8,
    included: !!bd.weekly_included,
    hourly: bd.hourly_ordinary != null ? Number(bd.hourly_ordinary) : Math.round((Number(c.wage) || 0) / 8),
    base: bd.base_pay != null ? Number(bd.base_pay) : Number(c.wage) || 0,
    weekly: Number(bd.weekly_allowance) || 0,
    weeklySeparate: bd.weekly_separate != null ? Number(bd.weekly_separate) : Math.round((Number(c.wage) || 0) / 8) * 8,
    pct: bd.min_wage_pct != null ? Number(bd.min_wage_pct) : Math.round((Math.round((Number(c.wage) || 0) / 8) / rate.hourly) * 1000) / 10,
    ok: c.min_wage_ok !== false,
    minDaily: 0,
  };
  const co = S.company || {};
  const delivered = !!c.delivery_at;
  const dText = c.delivery ? c.delivery + (c.delivery_at ? ' · ' + fmtTime(c.delivery_at) : '') : '미기록';

  const doc = el('div', { class: 'doc', id: 'lc-doc' },
    el('h3', null, '일용근로자 근로계약서'),
    el('div', { class: 'dsub' }, mfull(c.contract_month) + '분 · ' + siteName(c.site_id) + ' · 근로기준법 제17조에 따른 근로조건 명시'),
    el('table', null, el('tbody', null,
      drow('사업주', [emp.name || co.name, emp.ceo_name ? '대표 ' + emp.ceo_name : null, emp.biz_no ? '사업자등록번호 ' + emp.biz_no : null, emp.address, emp.phone ? '연락처 ' + emp.phone : null].filter(Boolean).join(' · ') || '—'),
      drow('근로자', [c.worker_name + (c.job ? ' (' + c.job + ')' : ''), wk.org || wk.pay_type ? '소속 ' + (wk.org || wk.pay_type) : null, wk.birth ? '생년월일 ' + wk.birth : null, wk.phone ? '연락처 ' + wk.phone : null, wk.addr ? '주소 ' + wk.addr : null].filter(Boolean).join(' · ')),
      drow('근무 장소', siteName(c.site_id)),
      drow('계약 기간', dshort(c.contract_month + '-01') + ' ~ ' + dshort(c.contract_month + '-' + monthEnd(c.contract_month)) + ' 중 출근한 날 1일 단위 (출근한 날에 한해 근로관계 성립·종료)'),
      drow('임금 (일급)', won(calc.w) + ' (' + calc.h + '시간 기준)'),
      drow('임금 구성·계산방법', el('div', { class: 'bd' }, breakdownLines(calc))),
      drow('연장·야간·휴일 가산', txtBlock([CONTRACT_OT_TEXT])),
      drow('주휴일·연차유급휴가', txtBlock(CONTRACT_HOLI_LINES)),
      drow('근로시간·휴게', txtBlock([c.hours || '08:00~17:00 (휴게 1시간)'])),
      drow('임금 지급', txtBlock([(c.payday || '—') + ' · 근로자 본인 명의의 계좌 입금' + (wk.bank || wk.acct ? ' (' + [wk.bank, wk.acct].filter(Boolean).join(' ') + ')' : '')])),
      drow('공제·4대보험·세금', el('div', { class: 'bd' }, contractDeductLines(calc.w, calc.rate).map(t => el('div', null, t)))),
      drow('임금명세서 교부', txtBlock([CONTRACT_PAYSLIP_TEXT])),
      drow('사본 교부', el('div', null,
        el('span', { class: 'chip ' + (delivered ? 'ok' : 'warn'), id: 'lc-delivery-chip' }, delivered ? '교부 완료 · ' + fmtTime(c.delivery_at) : '교부 미기록'),
        el('div', { class: 'fine', style: 'margin-top:4px' }, dText))),
      drow('서명', el('div', null, sigImgEl(c),
        el('div', { class: 'fine', style: 'margin-top:4px' }, (c.signed_at ? fmtTime(c.signed_at) + ' · ' : '') + (c.method || '서명'))))
    )));

  const note = el('div', { class: 'note noprint ' + (delivered ? 'ok' : 'warn'), id: 'lc-note' },
    delivered
      ? '근로자 서명이 저장되었고 사본 교부가 기록되었습니다 (' + fmtTime(c.delivery_at) + ' · ' + (c.delivery || '') + '). 필요하면 [사본 인쇄]·[PDF로 저장]으로 다시 확인할 수 있습니다.'
      : ro ? '근로자 서명은 저장되었고 아직 사본 교부 일시가 기록되지 않았습니다. (대표 · 보기 전용 — 교부 기록은 본사·현장소장이 합니다.)'
        : '근로자 서명은 저장되었습니다. 아직 사본 교부 일시가 기록되지 않았습니다. [사본 인쇄] 또는 [PDF로 저장]으로 사본을 근로자에게 교부한 뒤 [사본 교부 완료 기록]을 눌러 주세요 (근로기준법 §17② 교부 의무 · 위반 시 500만 원 이하 벌금).');

  const doPrint = kind => {
    const old = document.title;
    document.title = '근로계약서_' + c.worker_name + '_' + c.contract_month;
    try { window.print(); } catch (e) { flash('이 화면에서는 인쇄가 막혀 있습니다.', 'warn'); }
    setTimeout(() => { document.title = old; }, 800);
    if (kind === 'pdf') flash("인쇄 창의 대상을 'PDF로 저장'으로 고르면 PDF 사본이 만들어집니다. 교부 후 [사본 교부 완료 기록]을 눌러 주세요.");
  };
  const methods = ['서면(인쇄) 교부', '전자문서(PDF) 교부'];
  if (c.delivery && !methods.includes(c.delivery)) methods.unshift(c.delivery);
  const methodSel = el('select', { id: 'lc-delivery-method', 'aria-label': '사본 교부 방식' },
    methods.map(v => el('option', { value: v, selected: v === (c.delivery || methods[0]) }, v)));
  const deliverBtn = el('button', { type: 'button', class: 'btn pri', id: 'lc-deliver', onclick: async ev => {
    ev.target.disabled = true;
    const res = await setContractDelivery(c, methodSel.value);
    if (!res.ok) { ev.target.disabled = false; flash(res.message, 'bad'); return; }
    flash('근로자 사본 교부를 기록했습니다 (' + methodSel.value + ' · ' + fmtTime(new Date().toISOString()) + ').');
    await reloadNow();
    const upd = (S.data.laborContracts || []).find(x => x.id === c.id);
    closeModal();
    if (upd) setTimeout(() => openSignedContract(upd), 60);
  } }, delivered ? '교부 일시 다시 기록' : '사본 교부 완료 기록');

  const body = el('div', { class: 'col' }, note, doc,
    el('div', { class: 'sub noprint', style: 'font-size:12px' }, '사본 인쇄·PDF 저장은 이 계약서만 인쇄되도록 화면을 정리합니다. 근로자에게 교부한 뒤 교부 방식과 일시를 기록해 두면 교부 의무(§17②) 이행을 증빙할 수 있습니다.'));

  const signedMsg = () => laborContractMessage({
    name: c.worker_name, job: c.job, site: siteName(c.site_id),
    period: dshort(c.contract_month + '-01') + ' ~ ' + dshort(c.contract_month + '-' + monthEnd(c.contract_month)) + ' 중 출근한 날 1일 단위',
    wage: calc.w, hours: calc.h, payday: c.payday, employer: employerText(emp),
  });
  openModal(c.worker_name + ' · ' + mlabel(c.contract_month) + ' 근로계약서 · ' + siteName(c.site_id) + (ro ? ' (보기 전용)' : ''),
    body,
    [...(ro ? [] : deliveryButtons({ getText: signedMsg, phone: () => wk.phone || '', title: () => c.worker_name + ' 근로계약서', prefix: 'lcdlv' })),
      el('button', { type: 'button', class: 'btn', id: 'lc-print', onclick: () => doPrint('print') }, '사본 인쇄'),
      el('button', { type: 'button', class: 'btn', id: 'lc-pdf', onclick: () => doPrint('pdf') }, 'PDF로 저장'),
      ...(ro ? [] : [methodSel, deliverBtn])]);
}

/* ===================== 노무비·장비 집계 탭의 월별 계약서 목록 ===================== */

export function contractsSection() {
  const sites = mySites();
  if (!sites.length) return null;
  if (!S.labor.cs || !sites.some(s => s.id === S.labor.cs)) S.labor.cs = S.labor.site || sites[0].id;
  const cs = S.labor.cs;
  const month = S.labor.month || today().slice(0, 7);
  const list = (S.data.laborContracts || []).filter(c => c.contract_month === month && c.site_id === cs);
  const byWorker = new Map(list.map(c => [c.worker_id, c]));
  // 대상: 이 현장에 이 달 출역한 근로자 + 서명 계약이 있는 근로자 + 활성 근로자(업체 제외)
  const workedIds = new Set();
  for (const l of S.data.dailyLogs) {
    if (l.site_id !== cs || !String(l.log_date).startsWith(month) || l.is_off) continue;
    for (const w of logWorkersOf(l.id)) if (w.worker_id) workedIds.add(w.worker_id);
  }
  const workers = (S.data.workers || []).filter(w => {
    if (byWorker.has(w.id)) return true;
    if (w.pay_type === '업체') return false;
    return w.active !== false || workedIds.has(w.id);
  });

  const signed = list.length;
  const delivered = list.filter(c => c.delivery_at).length;

  const card = el('section', { class: 'card flat', id: 'lc-card' },
    el('div', { class: 'hd' },
      el('div', { class: 'lc-hd' },
        el('div', null,
          el('h2', { style: 'margin:0' }, mlabel(month) + ' 근로계약서 (근로기준법 §17)'),
          el('div', { class: 'sub' }, '현장별·월별로 작성합니다. 서명 저장 뒤 사본을 인쇄·PDF로 교부하고 교부 일시를 기록하세요. 임금 구성(통상시급·기본급·주휴수당)과 최저임금(' + ratesFor(month).year + '년 ' + num(ratesFor(month).hourly) + '원/시간) 대비 여부는 자동 계산됩니다.')),
        el('label', { class: 'f' }, '계약서 현장',
          el('select', { id: 'lc-site-select', onchange: e => { S.labor.cs = e.target.value; render(); } },
            sites.map(s => el('option', { value: s.id, selected: s.id === cs }, s.name))))),
      el('div', { class: 'lc-sum' },
        el('span', { class: 'chip ' + (signed ? 'ok' : 'warn') }, '서명 ' + signed + '건'),
        el('span', { class: 'chip ' + (delivered === signed && signed > 0 ? 'ok' : 'warn') }, '사본 교부 ' + delivered + '건'),
        el('span', { class: 'sub', style: 'font-size:12px' }, '대상 근로자 ' + workers.length + '명 · 서명 후 교부 일시를 기록해야 교부 의무(§17②)를 증빙할 수 있습니다.'))),
    workers.length
      ? el('div', { class: 'scroll' }, el('table', { id: 'lc-table' },
        el('thead', null, el('tr', null,
          el('th', { scope: 'col' }, '근로자'), el('th', { scope: 'col' }, '직종 · 소속'), el('th', { scope: 'col', class: 'n' }, '일당'),
          el('th', { scope: 'col' }, '서명'), el('th', { scope: 'col' }, '사본 교부'), el('th', { scope: 'col' }, ''))),
        el('tbody', null, workers.map(w => {
          const c = byWorker.get(w.id);
          return el('tr', { 'data-lc-worker': w.id },
            el('td', null, el('b', null, w.name)),
            el('td', null, [w.job || '—', w.org || w.pay_type || ''].filter(Boolean).join(' · ')),
            el('td', { class: 'n' }, num(c ? c.wage : w.wage)),
            el('td', null, c ? el('span', { class: 'pill ok' }, '서명 완료') : el('span', { class: 'pill miss' }, '미작성')),
            el('td', null, !c ? el('span', { class: 'chip' }, '—')
              : c.delivery_at ? el('span', { class: 'chip ok' }, '교부 완료 ' + fmtTime(c.delivery_at))
                : el('span', { class: 'chip warn' }, '교부 미기록')),
            el('td', null, c
              ? el('button', { type: 'button', class: 'btn sm pri', id: 'lc-view-' + (w.id || w.name), 'data-lc-act': 'open', onclick: () => openSignedContract(c) }, '계약서 보기')
              : isExec() ? el('span', { class: 'chip' }, '미작성')
                : el('button', { type: 'button', class: 'btn sm pri', 'data-lc-act': 'new', onclick: () => openContractModal(w, month, cs, null) }, '작성')));
        }))))
      : el('div', { class: 'empty' }, '이 달 근로계약서 대상 근로자가 없습니다. [근로자 계약]에서 근로자를 등록하세요.'));

  return card;
}
