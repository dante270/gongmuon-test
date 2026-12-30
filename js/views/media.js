// 비공개 Storage 파일 미리보기 (Signed URL) 헬퍼
import { getSignedUrl } from '../data.js?v=20261230-7';
import { el, openModal } from '../util.js?v=20261230-7';

export function openPhoto(url, caption) {
  openModal(caption || '첨부 사진', el('div', { class: 'col' },
    el('img', { src: url, alt: caption || '첨부 사진', style: 'width:100%;height:auto;border-radius:12px;background:#fff' }),
    el('div', { class: 'sub' }, '비공개 Storage 버킷의 Signed URL(1시간 유효)로 불러온 파일입니다. 버킷은 공개가 아니므로 서명 주소 없이는 접근할 수 없습니다.')));
}

// 비공개 버킷의 이미지를 Signed URL 로 받아와 썸네일로 보여준다.
export function signedImg(bucket, path, caption, size) {
  const px = size || 56;
  const img = el('img', {
    alt: caption || '첨부 사진',
    title: '눌러서 크게 보기',
    style: 'width:' + px + 'px;height:' + px + 'px;object-fit:cover;border-radius:8px;border:1px solid var(--line2);cursor:zoom-in;flex:none;background:var(--bg)',
  });
  const wrap = el('span', { style: 'display:inline-flex;align-items:center;gap:6px;flex:none' }, img);
  getSignedUrl(bucket, path).then(url => {
    img.src = url;
    img.dataset.signed = '1';
    img.addEventListener('click', () => openPhoto(url, caption || '첨부 사진'));
  }).catch(err => {
    img.alt = '불러오기 실패';
    img.title = '미리보기를 불러오지 못했습니다: ' + ((err && err.message) || err);
    wrap.append(el('span', { class: 'chip bad' }, '미리보기 실패'));
  });
  return wrap;
}

// 이미지가 아니면(PDF 등) 'PDF 보기' 링크(Signed URL, 새 창)로 보여준다.
export function signedFile(bucket, path, name, size) {
  const label = name || String(path || '').split('/').pop() || '파일';
  if (/\.pdf$/i.test(label) || /\.pdf$/i.test(String(path || ''))) {
    const a = el('a', { class: 'thumb-link', href: '#', target: '_blank', rel: 'noopener' }, 'PDF 보기 · ' + label);
    getSignedUrl(bucket, path).then(url => { a.href = url; }).catch(() => { a.textContent = 'PDF (불러오기 실패)'; });
    return a;
  }
  return signedImg(bucket, path, label, size || 48);
}
