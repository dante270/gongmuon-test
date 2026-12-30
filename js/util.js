// 공통 유틸 — DOM 생성·포맷·알림
export const $ = id => document.getElementById(id);

export function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else if (k === 'disabled' && v !== true) e.disabled = !!v;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const k of kids.flat(4)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  // <select> 는 옵션을 붙인 뒤에 값을 지정해야 선택이 반영된다.
  if (props && props.value != null && tag === 'select') e.value = props.value;
  return e;
}

export const col = (...k) => el('div', { class: 'col' }, ...k);
export const split2 = (...k) => el('div', { class: 'split' }, ...k);

export const pad = n => String(n).padStart(2, '0');
export const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => ymd(new Date());
export const pd = s => new Date(s + 'T00:00:00');
export const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dayDiff = (a, b) => Math.round((pd(b) - pd(a)) / 86400000);
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export function dlabel(s) { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return m + '월 ' + d + '일 (' + DOW[new Date(y, m - 1, d).getDay()] + ')'; }
export const dshort = s => (s ? String(s).slice(0, 10).replace(/-/g, '.') : '');
export const won = n => Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
// 부가세 10% — 원 미만 절사 (공급가 · VAT · 합계 3열 통일). 노무비·직영 일당은 비과세(VAT 0원)
export const vatOf = supply => Math.floor((Number(supply) || 0) * 0.1);
export const vatTxt = supply => 'VAT ' + num(vatOf(supply)) + ' · 합계 ' + num((Number(supply) || 0) + vatOf(supply));
export const num = n => Math.round(Number(n) || 0).toLocaleString('ko-KR');
export const fg = n => { const r = Math.round((Number(n) || 0) * 100) / 100; return Number.isInteger(r) ? r.toFixed(1) : String(r); };
export const unc = v => Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')) || 0;
export const monthEnd = m => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm, 0).getDate(); };
export const nextMonth = m => { const [y, mm] = m.split('-').map(Number); return mm === 12 ? (y + 1) + '-01' : y + '-' + pad(mm + 1); };
export const prevMonth = m => { const [y, mm] = m.split('-').map(Number); return mm === 1 ? (y - 1) + '-12' : y + '-' + pad(mm - 1); };
export const mfull = m => m.slice(0, 4) + '년 ' + Number(m.slice(5)) + '월';
// 일요일 제외 작업일 수 (a~b 포함)·월 전체 작업일 수 — 대표 요약의 월말 환산에만 사용
export function workDays(a, b) {
  if (!a || !b || b < a) return 0;
  let n = 0; const d = pd(a), e = pd(b);
  while (d <= e) { if (d.getDay() !== 0) n++; d.setDate(d.getDate() + 1); }
  return n;
}
export const mlabel = m => Number(m.slice(5)) + '월';
export function fmtTime(iso) { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
export function nowStamp() { const d = new Date(); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
export const sortBy = (arr, f) => arr.slice().sort((a, b) => (f(a) < f(b) ? -1 : f(a) > f(b) ? 1 : 0));

export function flash(msg, kind) {
  const c = $('conn');
  if (!c) return;
  c.hidden = false;
  c.className = 'note ' + (kind === 'bad' ? 'bad' : kind === 'warn' ? 'warn' : 'ok');
  c.dataset.k = 'flash';
  c.textContent = msg;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => { if (c.dataset.k === 'flash') { c.hidden = true; c.dataset.k = ''; } }, (kind === 'bad' || kind === 'warn') ? 8000 : 4500);
}

// 업체 이름 비교용 (서버의 vendor_key 와 같은 규칙): (주)·주식회사·띄어쓰기를 빼고 비교한다.
export const venKey = s => String(s || '').replace(/주식회사|\(주\)|㈜|\(유\)|\s/g, '').toLowerCase() || String(s || '').trim().toLowerCase();

export const chips = list => list.filter(x => x && x[1] != null && x[1] !== '').map(([k, t]) => el('span', { class: 'chip ' + (k || '') }, t));
export const td = (v, cls) => el('td', { class: cls || null }, v);
export function table(head, rows, foot, numCols) {
  const nc = new Set(numCols || []);
  return el('div', { class: 'scroll' }, el('table', null,
    el('thead', null, el('tr', null, head.map((h, i) => el('th', { scope: 'col', class: nc.has(i) ? 'n' : null }, h)))),
    el('tbody', null, rows),
    foot ? el('tfoot', null, foot) : null));
}
export const stat = (label, value) => el('div', { class: 'stat' }, el('span', null, label), el('b', null, value));

let modalCloseHandler = null;
export function setModalCloseHandler(fn) { modalCloseHandler = fn; }

export function openModal(title, body, actions) {
  const m = $('modal');
  m.replaceChildren(el('div', { class: 'mbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    el('div', { class: 'row between noprint' }, el('h2', { style: 'margin:0' }, title), el('button', { type: 'button', class: 'btn', id: 'modal-close', onclick: closeModal }, '닫기')),
    body,
    actions && actions.length ? el('div', { class: 'row noprint' }, actions) : null));
  m.hidden = false;
  const f = m.querySelector('button');
  if (f) f.focus();
}

export function closeModal() {
  const m = $('modal');
  if (!m || m.hidden) return;
  m.hidden = true;
  m.replaceChildren();
  if (modalCloseHandler) modalCloseHandler();
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

// 금액 입력칸: 숫자만 남기고 천 단위 쉼표 표시
export function moneyInput(props) {
  const i = el('input', Object.assign({ inputmode: 'numeric', autocomplete: 'off' }, props));
  if (props && props.value != null) i.value = typeof props.value === 'number' ? (props.value ? num(props.value) : '') : String(props.value);
  i.addEventListener('input', () => {
    const d = i.value.replace(/\D/g, '');
    i.value = d ? Number(d).toLocaleString('ko-KR') : '';
  });
  return i;
}

// 파일 이름을 Storage 경로에 안전하게 쓸 수 있게 정리 (한글은 경로에 쓸 수 없어 밑줄로 바꾼다. 원래 이름은 표에 따로 저장)
export function safeFileName(name) {
  const base = String(name || 'file').split(/[\\/]/).pop();
  const cleaned = base.replace(/[^\w.\-]+/g, '_').slice(-80);
  return cleaned || 'file';
}

// 엑셀(.xls) 내보내기 — 엑셀이 바로 여는 HTML 표 형식. 숫자 칸은 쉼표 없이 넣어 숫자로 읽히게 한다.
export function downloadExcel(filename, head, rows) {
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const th = head.map(h => '<th style="background:#EEF2FF;font-weight:bold;border:1px solid #B9C4D6">' + esc(h) + '</th>').join('');
  const tr = rows.map(r => '<tr>' + r.map(c => '<td' + (typeof c === 'number' ? ' style="text-align:right"' : '') + '>' + esc(c) + '</td>').join('') + '</tr>').join('');
  const html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>공무온_경리내보내기</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body><table border="1"><thead><tr>' + th + '</tr></thead><tbody>' + tr + '</tbody></table></body></html>';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8' }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  flash(filename + ' 파일을 내려받았습니다.');
}

export function downloadCsv(filename, rows) {
  const esc = v => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = '\uFEFF' + rows.map(r => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  flash(filename + ' 파일을 내려받았습니다.');
}
