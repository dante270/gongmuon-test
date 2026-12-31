// v=20261231-4 — 시제품(app.html v4.18) 전자 서명·날인 패드 · 배포(카톡·문자·공유·PNG) 공통 모듈
//   근로계약서(사업주(갑)·근로자(을)) · 건설기계 임대차계약서(임차인(갑)·임대인(을))에서 함께 쓴다.
import { el, flash } from '../util.js?v=20261231-8';

export const fmtNow = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
};

/* ---------- Canvas 서명 패드 (포인터 이벤트: 마우스 + 터치) ---------- */
export function padInk(cv) {
  try {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 16) return true;
  } catch (e) { return true; }
  return false;
}
export function sigDataURL(cv) {
  try {
    const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 16) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    if (maxX < 0) return null;
    const pad = Math.round(Math.min(w, h) * 0.05);
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
    const cw = maxX - minX + 1, ch = maxY - minY + 1, sc = Math.min(1, 360 / cw);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(cw * sc)); out.height = Math.max(1, Math.round(ch * sc));
    out.getContext('2d').drawImage(cv, minX, minY, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  } catch (e) { return null; }
}

/* 서명 패드 하나 — 반환: { wrap, canvas, dirty(), ink(), dataURL(), clear(), load(url) } */
export function makePad({ id, label, sub, hasSaved }) {
  const cv = el('canvas', { class: 'sigpad', id, 'aria-label': label + ' 서명 패드' });
  let dirty = false, note;
  const setNote = t => { if (note) note.textContent = t; };
  note = el('span', { class: 'ksub', id: id + '-note' }, hasSaved ? '저장된 서명 불러옴 · 다시 그리면 덮어씁니다' : '손가락 또는 마우스로 서명');
  const clearBtn = el('button', { type: 'button', class: 'btn sm', id: 'btn-' + id + '-clear', onclick: () => { clear(); setNote('지움 — 다시 서명하세요'); } }, '지우기');
  const wrap = el('div', { class: 'sigpad-wrap' },
    el('div', { class: 'sigpad-l' }, el('b', null, label), el('span', null, sub || '')),
    cv, el('div', { class: 'sigpad-btns' }, clearBtn, note));
  let ctx = null, dpr = 1, W = 0, H = 0, bound = false;
  function setup() {
    if (ctx) return true;
    const r = cv.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
    W = r.width; H = r.height;
    ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0B1220';
    return true;
  }
  /* 리스너는 만들 때 바로 붙인다 (처음 포인터down 때 setup 으로 캔버스 크기를 잡는다) */
  (function bind() {
    let drawing = false, last = null;
    const pos = e => { const rr = cv.getBoundingClientRect(); return { x: e.clientX - rr.left, y: e.clientY - rr.top }; };
    cv.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); try { if (cv.setPointerCapture) cv.setPointerCapture(e.pointerId); } catch (err) { /* */ }
      if (!setup()) return;
      dirty = true; drawing = true; last = pos(e); cv.classList.add('has-ink');
      ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(last.x + 0.01, last.y + 0.01); ctx.stroke();
      setNote('서명 중…');
    });
    cv.addEventListener('pointermove', e => {
      if (!drawing || !ctx) return; e.preventDefault();
      const p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p;
    });
    const end = e => { if (!drawing) return; drawing = false; try { if (cv.releasePointerCapture) cv.releasePointerCapture(e.pointerId); } catch (err) { /* */ } setNote(padInk(cv) ? '서명 입력됨 — [서명·날인 저장]을 누르세요' : '손가락 또는 마우스로 서명'); };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    bound = true;
  })();
  function clear() { if (!ctx && !setup()) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore(); dirty = true; cv.classList.remove('has-ink'); }
  function load(url) {
    if (!url) return;
    const img = new Image();
    img.onload = () => {
      if (!setup()) return;
      const ir = Math.min(W / img.width, H / img.height, 1), dw = img.width * ir, dh = img.height * ir;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh); cv.classList.add('has-ink');
    };
    img.src = url;
  }
  return { wrap, canvas: cv, isDirty: () => dirty, ink: () => padInk(cv), dataURL: () => sigDataURL(cv), clear, load, setup };
}

/* 서명 이미지 표시 상자 (계약서 서명란) */
export function sigViewBox(imgUrl, at, label) {
  if (!imgUrl) return null;
  return el('div', { class: 'sigview' }, el('img', { src: imgUrl, alt: label + ' 서명 이미지' }), at ? el('span', { class: 'sigview-at' }, '서명·날인 ' + at) : null);
}

/* ---------- 배포 문구 복사 · 문자 · 공유 ---------- */
export function copyTextSafe(txt) {
  return new Promise(resolve => {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => resolve(true), () => resolve(false));
    else resolve(false);
  });
}
export function copyFallbackBox(container, txt) {
  let box = container.querySelector('.distfallback');
  if (!box) { box = el('div', { class: 'distfallback' }); container.append(box); }
  const ta = el('textarea', { id: 'distCopyText', class: 'dist-ta', rows: '8', readonly: true, 'aria-label': '배포 문구' });
  ta.value = txt; box.replaceChildren(ta);
  try { ta.focus(); ta.select(); ta.setSelectionRange(0, txt.length); } catch (e) { /* */ }
}

export function distSection({ idPrefix, getText, getPhone, getTitle, getFileName, docId, onRecord, onToast, headingSub, noteText }) {
  // 시제품 배포 안내 문구 — 근로계약서/장비임대차계약서가 서로 다른 문구를 쓴다 (기본: 근로계약서)
  const hSub = headingSub || '배포 문구에는 회사명·현장명·성명·직종·계약기간·소정근로시간·일당·서명 상태만 담습니다. 생년월일·주민번호·상세주소·계좌번호는 넣지 않습니다.';
  const pNote = noteText || '※ 원본 이미지에는 생년월일·주소가 포함됩니다. 수신자 확인 후 전달하세요.';
  const toast = (m, k) => { if (onToast) onToast(m, k); else flash(m, k); };
  const sec = el('div', { class: 'distsec noprint', id: idPrefix + 'Sec' });
  const status = el('div', { class: 'diststat', id: idPrefix + 'Status' }, el('span', { class: 'ksub', id: idPrefix + 'Hist' }, '아직 배포한 기록이 없습니다 — 버튼을 누르면 일시와 방식이 여기에 남습니다.'));
  const record = async method => {
    const at = fmtNow();
    if (onRecord) { try { await onRecord({ at, method }); } catch (e) { /* */ } }
    status.replaceChildren(el('span', { class: 'chip ok', id: idPrefix + 'Chip' }, '배포 기록'), el('span', { class: 'ksub' }, '최근: ' + method + ' · ' + at));
  };
  const copy = async (okMsg) => {
    const txt = getText(), ok = await copyTextSafe(txt);
    if (!ok) { copyFallbackBox(sec, txt); toast('복사가 막혀 문구를 선택해 두었습니다 — 길게 눌러 복사하세요.', 'bad'); return; }
    await record('문구 복사'); toast(okMsg || '복사됨 — 카카오톡·문자 앱에 붙여 넣으세요.', 'ok');
  };
  const tel = () => String(getPhone() || '').replace(/[^\d+]/g, '');
  const smsHref = () => 'sms:' + tel() + (tel() ? '?body=' + encodeURIComponent(getText()) : '');
  const smsBtn = el('a', { class: 'btn sm', id: 'btn-' + idPrefix + '-sms', href: smsHref(), onclick: () => { if (!tel()) { toast('연락처가 없어 문자 앱을 열 수 없습니다.', 'bad'); return; } record('문자 앱 열기'); } }, '문자 보내기');
  const btnImgShare = el('button', { type: 'button', class: 'btn pri sm', id: 'btn-' + idPrefix + '-img-share', onclick: async () => {
    const doc = docId ? document.getElementById(docId) : null; if (!doc) return;
    btnImgShare.disabled = true;
    try {
      const file = await pngFileOf(doc, getFileName());
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: getTitle(), text: getText() }); await record('이미지 공유'); toast('이미지를 공유했습니다.', 'ok'); }
        catch (e) { if (e && e.name === 'AbortError') toast('공유를 취소했습니다.', 'bad'); else { downloadBlob(file, getFileName()); await record('이미지 저장(PNG)'); toast('공유를 열지 못해 PNG로 저장했습니다.', 'warn'); } }
      } else if (navigator.share) {
        try { await navigator.share({ title: getTitle(), text: getText() }); await record('공유 시트'); toast('공유했습니다.', 'ok'); }
        catch (e) { if (e && e.name !== 'AbortError') { downloadBlob(file, getFileName()); await record('이미지 저장(PNG)'); } }
      } else { downloadBlob(file, getFileName()); await record('이미지 저장(PNG)'); toast('이 기기는 이미지 직접 공유를 지원하지 않아 PNG로 저장했습니다.', 'ok'); }
    } catch (e) { toast('계약서 이미지를 만들지 못했습니다.', 'bad'); }
    btnImgShare.disabled = false;
  } }, '이미지로 공유(카톡·문자)');
  const btnImgSave = el('button', { type: 'button', class: 'btn sm', id: 'btn-' + idPrefix + '-img-save', onclick: async () => {
    const doc = docId ? document.getElementById(docId) : null; if (!doc) return;
    btnImgSave.disabled = true;
    try { const file = await pngFileOf(doc, getFileName()); downloadBlob(file, getFileName()); await record('이미지 저장(PNG)'); toast('계약서 이미지를 PNG로 저장했습니다.', 'ok'); }
    catch (e) { toast('계약서 이미지를 만들지 못했습니다.', 'bad'); }
    btnImgSave.disabled = false;
  } }, '계약서 이미지 저장(PNG)');
  sec.append(
    el('div', { class: 'distsec-h' }, el('b', null, '배포 (카카오톡 · 문자 · 공유)'), el('span', null, hSub)),
    el('div', { class: 'distbtns', id: idPrefix + 'Area' },
      btnImgShare, btnImgSave,
      el('button', { type: 'button', class: 'btn sm', id: 'btn-' + idPrefix + '-copy', onclick: () => copy() }, '카톡·문자 문구 복사'),
      smsBtn,
      el('button', { type: 'button', class: 'btn sm', id: 'btn-' + idPrefix + '-share', onclick: async () => {
        const txt = getText(), title = getTitle();
        if (navigator.share) {
          try { await navigator.share({ title, text: txt }); await record('공유 시트'); toast('공유 완료 — 실제 전달 여부는 공유한 앱에서 확인하세요.', 'ok'); }
          catch (e) { if (e && e.name === 'AbortError') toast('공유를 취소했습니다.', 'bad'); else copy('공유 시트를 열지 못해 배포 문구를 복사했습니다.'); }
        } else copy('이 브라우저는 공유 시트를 지원하지 않아 배포 문구를 복사했습니다 — 카카오톡·문자 앱에 붙여 넣으세요.');
      } }, '공유하기')),
    el('div', { class: 'distnote', id: idPrefix + 'PrivacyNote' }, pNote),
    status);
  return sec;
}

/* ---------- 계약서 문서 → PNG (html2canvas 있으면 고해상도, 없으면 자체 Canvas 폴백) ---------- */
let H2C_PROMISE = null;
function loadH2C() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas);
  if (H2C_PROMISE) return H2C_PROMISE;
  H2C_PROMISE = new Promise(resolve => {
    let done = false;
    const fin = fn => { if (!done) { done = true; resolve(fn); } };
    const timer = setTimeout(() => fin(null), 2500);
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'; sc.async = true;
    sc.onload = () => { clearTimeout(timer); fin(window.html2canvas || null); };
    sc.onerror = () => { clearTimeout(timer); if (sc.parentNode) sc.parentNode.removeChild(sc); fin(null); };
    document.head.appendChild(sc);
  });
  return H2C_PROMISE;
}
function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text == null ? '' : text).split(/\r?\n/)) {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
    }
    out.push(line);
  }
  return out;
}
function fallbackCanvas(doc) {
  const W = 900, pad = 44; const lines = String(doc.innerText || '').split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const cv = document.createElement('canvas'); const ctx = cv.getContext('2d');
  ctx.font = '16px sans-serif';
  const wrapped = []; for (const l of lines) wrapped.push(...wrapLines(ctx, l, W - pad * 2).map(t => (t === l ? t : '  ' + t)));
  const lineH = 26; cv.width = W; cv.height = Math.max(600, pad * 2 + wrapped.length * lineH + 60);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#0B1220'; ctx.font = '15px sans-serif'; ctx.textBaseline = 'top';
  let y = pad;
  for (const t of wrapped) { ctx.fillText(t, pad, y); y += lineH; }
  return cv;
}
export async function pngFileOf(doc, fileName) {
  let canvas = null;
  const h2c = await loadH2C();
  if (h2c) { try { canvas = await h2c(doc, { scale: 2, backgroundColor: '#ffffff', useCORS: true }); } catch (e) { canvas = null; } }
  if (!canvas) canvas = fallbackCanvas(doc);
  const blob = await new Promise(res => canvas.toBlob(b => res(b), 'image/png'));
  const safe = String(fileName || '계약서').replace(/[\\/:*?"<>|]+/g, '_');
  try { return new File([blob], safe + '.png', { type: 'image/png' }); }
  catch (e) { blob.name = safe + '.png'; return blob; }
}
export function downloadBlob(blob, fileName) {
  const safe = String(fileName || '계약서').replace(/[\\/:*?"<>|]+/g, '_');
  const url = URL.createObjectURL(blob); const a = el('a', { href: url, download: safe + '.png' }); document.body.append(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
}
