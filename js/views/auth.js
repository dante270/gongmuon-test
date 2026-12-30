// 로그인 · 회원가입 · 비밀번호 재설정 · 첫 회사 만들기 화면
import { sb, errorText } from '../client.js?v=20261230-4';
import { createCompany } from '../data.js?v=20261230-4';
import { el, $ } from '../util.js?v=20261230-4';

// SVG는 el()(HTML 네임스페이스)로 만들면 그려지지 않으므로 마크업으로 넣습니다.
const LOGO_SVG = '<svg width="46" height="46" viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" rx="22" fill="#0B1220"/><rect x="10" y="30" width="76" height="38" rx="19" fill="#2E5BFF"/><circle cx="64" cy="49" r="14" fill="#fff"/><path d="M57.5 49.5l4.5 4.5 8.5-9.5" fill="none" stroke="#2E5BFF" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function brandSvg() {
  const ic = el('span', { class: 'auth-logo' }); ic.innerHTML = LOGO_SVG;
  return el('span', { style: 'display:inline-flex;align-items:center;gap:10px' }, ic,
    el('span', null, '공무온 ', el('small', null, 'GONGMUON')));
}

// 넓은 화면 로그인 왼쪽 소개 영역 (도면 모눈 + 골조·타워크레인 선화)
const SIDE_DRAW = '<svg class="draw" viewBox="0 0 460 220" fill="none" stroke="#A9BCFF" stroke-opacity=".5" stroke-width="1.2" aria-hidden="true"><path d="M0 210.5H460" stroke-opacity=".7"/><path d="M40 210V50M100 210V50M160 210V50M220 210V50" stroke-width="1.6"/><path d="M34 170H226M34 130H226M34 90H226" stroke-width="1.8"/><path d="M37 50V40M43 50V40M97 50V40M103 50V40M157 50V40M163 50V40M217 50V40M223 50V40" stroke-opacity=".35"/><rect x="48" y="178" width="44" height="22"/><rect x="108" y="178" width="44" height="22"/><rect x="168" y="178" width="44" height="22"/><rect x="48" y="138" width="44" height="22"/><rect x="108" y="138" width="44" height="22"/><rect x="168" y="138" width="44" height="22"/><rect x="48" y="98" width="44" height="22"/><rect x="108" y="98" width="44" height="22"/><rect x="168" y="98" width="44" height="22"/><rect x="262" y="130" width="86" height="80"/><path d="M262 170H348"/><path d="M380 210V32M392 210V32" stroke-width="1.4"/><path d="M380 210L392 198M380 198L392 186M380 186L392 174M380 174L392 162M380 162L392 150M380 150L392 138M380 138L392 126M380 126L392 114M380 114L392 102M380 102L392 90M380 90L392 78M380 78L392 66M380 66L392 54M380 54L392 42M380 42L392 30" stroke-opacity=".35"/><path d="M150 24H456M150 32H456M150 24V32" stroke-width="1.3"/><path d="M150 32L156 24L162 32M162 32L168 24L174 32M174 32L180 24L186 32M186 32L192 24L198 32M198 32L204 24L210 32M210 32L216 24L222 32M222 32L228 24L234 32M234 32L240 24L246 32M246 32L252 24L258 32M258 32L264 24L270 32M270 32L276 24L282 32M282 32L288 24L294 32M294 32L300 24L306 32M306 32L312 24L318 32M318 32L324 24L330 32M330 32L336 24L342 32M342 32L348 24L354 32M354 32L360 24L366 32M366 32L372 24L378 32M378 32L384 24L390 32M390 32L396 24L402 32M402 32L408 24L414 32M414 32L420 24L426 32M426 32L432 24L438 32M438 32L444 24L450 32M450 32L456 24L462 32" stroke-opacity=".35"/><path d="M378 24L386 4L394 24M386 4L156 24M386 4L450 24" stroke-opacity=".55"/><rect x="420" y="32" width="30" height="16" fill="#A9BCFF" fill-opacity=".18"/><path d="M247 32V96M253 32V96M250 96v6a4 4 0 1 1-4 4"/><path d="M250 104L214 110M250 104L286 110" stroke-opacity=".5"/><rect x="214" y="110" width="72" height="6"/></svg>';
function authSide() {
  const draw = el('div', { class: 'auth-draw' }); draw.innerHTML = SIDE_DRAW;
  return el('aside', { class: 'auth-side', 'aria-label': '공무온 소개' },
    el('div', { class: 'auth-side-top' },
      el('span', { class: 'auth-eb' }, '건설 현장 공무 업무'),
      el('h2', null, '현장 출역부터', el('br'), '노무비 정산까지, ', el('em', null, '한곳에서.')),
      el('ul', { class: 'auth-pts' },
        el('li', null, '현장소장은 휴대폰으로 출역·작업일보 입력'),
        el('li', null, '본사는 확인·확정 한 번으로 노무비 자동 집계'),
        el('li', null, '근로계약서 휴대폰 서명 · 신고 자료 내려받기'))),
    draw);
}

// 로그인 화면·첫 회사 만들기·비밀번호 재설정 화면 공통 약관/안내 링크 (새 탭)
function authFoot() {
  return el('nav', { class: 'auth-foot', 'aria-label': '약관 및 안내' },
    el('div', { class: 'auth-foot-links' },
      el('a', { href: 'https://gongmu-on.co.kr/terms.html', target: '_blank', rel: 'noopener' }, '이용약관'),
      el('a', { href: 'https://gongmu-on.co.kr/privacy.html', target: '_blank', rel: 'noopener' }, '개인정보처리방침'),
      el('a', { href: 'https://gongmu-on.co.kr/guide.html', target: '_blank', rel: 'noopener' }, '이용안내')),
    el('div', { class: 'auth-contact' },
      el('span', null, '공무온 문의'),
      el('a', { href: 'mailto:bonne.soft@gmail.com' }, 'bonne.soft@gmail.com')));
}

export function renderAuth(onSignedIn, initialMsg, initialKind) {
  const root = $('auth-root');
  let mode = 'login';
  const msg = el('div', { class: 'auth-note', role: 'status', style: 'min-height:20px' });
  const email = el('input', { id: 'auth-email', type: 'email', autocomplete: 'email', placeholder: 'name@company.co.kr', required: true });
  const pw = el('input', { id: 'auth-password', type: 'password', autocomplete: 'current-password', placeholder: '6자 이상', required: true });
  const pw2 = el('input', { id: 'auth-password2', type: 'password', autocomplete: 'new-password', placeholder: '비밀번호 한 번 더' });
  const pw2Wrap = el('label', { class: 'f', id: 'auth-pw2-wrap', hidden: true }, '비밀번호 확인', pw2);
  const submit = el('button', { type: 'submit', class: 'btn pri', id: 'auth-submit' }, '로그인');
  const tabLogin = el('button', { type: 'button', 'aria-pressed': 'true', onclick: () => setMode('login') }, '로그인');
  const tabSignup = el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => setMode('signup') }, '회원가입');
  const authTabs = el('div', { class: 'auth-tabs', role: 'group', 'aria-label': '로그인 또는 회원가입' }, tabLogin, tabSignup);
  const forgot = el('button', { type: 'button', class: 'auth-forgot', id: 'auth-forgot', onclick: () => openReset() }, '비밀번호를 잊으셨나요?');

  /* ---- 비밀번호 재설정(찾기) 패널 ---- */
  const rEmail = el('input', { id: 'reset-email', type: 'email', autocomplete: 'email', placeholder: '가입한 이메일' });
  const rMsg = el('div', { class: 'auth-note', id: 'reset-msg', role: 'status', style: 'min-height:20px' });
  const rSend = el('button', { type: 'button', class: 'btn pri', id: 'reset-submit' }, '재설정 메일 보내기');
  const rBack = el('button', { type: 'button', class: 'btn', id: 'reset-back' }, '로그인으로 돌아가기');
  const resetPane = el('div', { class: 'auth-reset', id: 'auth-reset', hidden: true },
    el('h2', null, '비밀번호 재설정'),
    el('div', { class: 'auth-note' }, '가입한 이메일로 비밀번호를 새로 정할 수 있는 링크를 보내 드립니다. 메일이 보이지 않으면 스팸함을 확인하거나 잠시 뒤 다시 시도해 주세요.'),
    el('label', { class: 'f' }, '가입 이메일', rEmail),
    rMsg,
    el('div', { class: 'row' }, rBack, rSend));
  const setRMsg = (text, kind) => { rMsg.textContent = text || ''; rMsg.style.color = kind === 'bad' ? 'var(--bad)' : kind === 'ok' ? 'var(--ok)' : 'var(--sub)'; };

  function openReset() {
    rEmail.value = email.value.trim();
    setRMsg('');
    authTabs.hidden = true; form.hidden = true; resetPane.hidden = false;
    rEmail.focus();
  }
  function closeReset() {
    resetPane.hidden = true; authTabs.hidden = false; form.hidden = false;
    setMsg(''); email.focus();
  }
  rBack.addEventListener('click', closeReset);
  rSend.addEventListener('click', async () => {
    const em = rEmail.value.trim();
    if (!em) { setRMsg('가입한 이메일을 입력해 주세요.', 'bad'); rEmail.focus(); return; }
    rSend.disabled = true; rSend.textContent = '보내는 중…';
    try {
      const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
      if (error) { setRMsg(errorText(error), 'bad'); return; }
      setRMsg('재설정 메일을 보냈습니다(가입된 이메일인 경우). 메일함의 링크를 누르면 새 비밀번호를 정할 수 있습니다.', 'ok');
    } catch (e) {
      setRMsg(errorText(e), 'bad');
    } finally {
      rSend.disabled = false; rSend.textContent = '재설정 메일 보내기';
    }
  });

  function setMsg(text, kind) {
    msg.textContent = text || '';
    msg.style.color = kind === 'bad' ? 'var(--bad)' : kind === 'ok' ? 'var(--ok)' : 'var(--sub)';
  }
  function setMode(m) {
    mode = m;
    tabLogin.setAttribute('aria-pressed', String(m === 'login'));
    tabSignup.setAttribute('aria-pressed', String(m === 'signup'));
    pw2Wrap.hidden = m !== 'signup';
    pw2.required = m === 'signup';
    forgot.hidden = m !== 'login';
    pw.autocomplete = m === 'signup' ? 'new-password' : 'current-password';
    submit.textContent = m === 'signup' ? '가입하고 시작하기' : '로그인';
    setMsg('');
  }

  const form = el('form', { class: 'col', style: 'gap:12px', onsubmit: async ev => {
    ev.preventDefault();
    const em = email.value.trim();
    const p = pw.value;
    if (!em || !p) { setMsg('이메일과 비밀번호를 입력해 주세요.', 'bad'); return; }
    if (mode === 'signup') {
      if (p.length < 6) { setMsg('비밀번호는 6자 이상으로 정해 주세요.', 'bad'); return; }
      if (p !== pw2.value) { setMsg('비밀번호 확인이 서로 다릅니다.', 'bad'); return; }
    }
    submit.disabled = true;
    const label = submit.textContent;
    submit.textContent = mode === 'signup' ? '가입 중…' : '로그인 중…';
    try {
      if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email: em, password: p, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) { setMsg(errorText(error), 'bad'); return; }
        if (data.session) { onSignedIn(data.session); return; }
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMsg('이미 가입된 이메일입니다. [로그인] 탭에서 로그인해 주세요.', 'bad');
          return;
        }
        setMode('login');
        email.value = em;
        pw.value = '';
        setMsg('가입 확인 메일을 보냈습니다. 메일함의 확인 링크를 누른 뒤 [로그인] 탭으로 들어와 주세요.', 'ok');
        return;
      }
      const { data, error } = await sb.auth.signInWithPassword({ email: em, password: p });
      if (error) { setMsg(errorText(error), 'bad'); return; }
      if (data.session) onSignedIn(data.session);
    } catch (e) {
      setMsg(errorText(e), 'bad');
    } finally {
      submit.disabled = false;
      submit.textContent = (mode === 'signup' ? '가입하고 시작하기' : '로그인') || label;
    }
  } },
    el('label', { class: 'f' }, '이메일', email),
    el('label', { class: 'f' }, '비밀번호', pw),
    forgot,
    pw2Wrap, msg, submit);

  root.replaceChildren(el('div', { class: 'auth-wrap' },
    el('div', { class: 'auth-shell' },
      authSide(),
      el('div', { class: 'auth-card' },
        el('div', { class: 'auth-brand' }, brandSvg()),
        el('div', { class: 'sub', style: 'margin-top:-6px' }, '건설 현장 출역·작업일보·노무비·안전관리비를 한곳에서 관리하는 공무온 업무 화면입니다.'),
        authTabs,
        form,
        resetPane,
        el('div', { class: 'auth-note' }, '가입한 이메일은 확인 메일을 누른 뒤 로그인할 수 있습니다. 첫 로그인 뒤 회사가 없으면 회사명을 입력해 Starter 요금제(현장 2개까지)로 시작합니다.'))),
    authFoot()));
  root.hidden = false;
  if (initialMsg) setMsg(initialMsg, initialKind || 'bad');
  email.focus();
}

// 비밀번호 재설정 메일의 링크로 들어왔을 때 — 새 비밀번호 설정 화면
export function renderRecovery(session, onDone) {
  const root = $('auth-root');
  const pw = el('input', { id: 'rc-pw', type: 'password', autocomplete: 'new-password', placeholder: '새 비밀번호 (6자 이상)' });
  const pw2 = el('input', { id: 'rc-pw2', type: 'password', autocomplete: 'new-password', placeholder: '새 비밀번호 한 번 더' });
  const msg = el('div', { class: 'auth-note', role: 'status', style: 'min-height:20px' });
  const btn = el('button', { type: 'submit', class: 'btn pri', id: 'rc-submit' }, '새 비밀번호 저장');
  const setMsg = (t, k) => { msg.textContent = t || ''; msg.style.color = k === 'bad' ? 'var(--bad)' : k === 'ok' ? 'var(--ok)' : 'var(--sub)'; };
  const form = el('form', { class: 'col', style: 'gap:12px', onsubmit: async ev => {
    ev.preventDefault();
    const a = pw.value, b = pw2.value;
    if (a.length < 6) { setMsg('비밀번호는 6자 이상으로 정해 주세요.', 'bad'); return; }
    if (a !== b) { setMsg('비밀번호 확인이 서로 다릅니다.', 'bad'); return; }
    btn.disabled = true; btn.textContent = '저장 중…';
    try {
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) { setMsg(errorText(error), 'bad'); return; }
      setMsg('비밀번호를 바꿨습니다. 앱으로 들어갑니다.', 'ok');
      const { data } = await sb.auth.getSession();
      const sess = (data && data.session) || session;
      if (sess) onDone(sess);
      else setMsg('비밀번호는 바뀌었습니다. [로그인] 화면에서 새 비밀번호로 로그인해 주세요.', 'ok');
    } catch (e) {
      setMsg(errorText(e), 'bad');
    } finally {
      btn.disabled = false; btn.textContent = '새 비밀번호 저장';
    }
  } },
    el('label', { class: 'f' }, '새 비밀번호', pw),
    el('label', { class: 'f' }, '새 비밀번호 확인', pw2),
    msg, btn);

  root.replaceChildren(el('div', { class: 'auth-wrap' },
    el('div', { class: 'auth-card' },
      el('div', { class: 'auth-brand' }, brandSvg()),
      el('div', null,
        el('h1', { style: 'font-size:21px;margin:0' }, '새 비밀번호를 정해 주세요'),
        el('div', { class: 'sub', style: 'margin-top:4px' }, '비밀번호 재설정 링크로 들어왔습니다. 새 비밀번호(6자 이상)를 입력하면 바로 바뀝니다.')),
      form,
      el('div', { class: 'auth-note' }, '계정: ' + ((session && session.user && session.user.email) || window.__gongmuonUserEmail || ''))),
    authFoot()));
  root.hidden = false;
  pw.focus();
}

let joining = false; // 초대를 기다리는 중이면 다시 확인할 때 같은 화면을 보여 준다
export function renderOnboarding(onReady, onLogout, prefillName) {
  const root = $('auth-root');
  const f = {
    name: el('input', { id: 'ob-name', placeholder: '예: 주식회사 OO건설', required: true }),
    ceo_name: el('input', { id: 'ob-ceo', placeholder: '대표자명 (선택)' }),
    biz_no: el('input', { id: 'ob-biz', placeholder: '예: 489-38-01184 (선택)' }),
    phone: el('input', { id: 'ob-phone', placeholder: '010-0000-0000 (선택)', inputmode: 'tel' }),
    address: el('input', { id: 'ob-addr', placeholder: '회사 주소 (선택)' }),
    member_name: el('input', { id: 'ob-member', placeholder: '담당자 이름 (대표자명과 같으면 비워둬도 됩니다)', value: prefillName || '' }),
  };
  const msg = el('div', { class: 'auth-note', role: 'status', style: 'min-height:20px' });
  const btn = el('button', { type: 'submit', class: 'btn pri', id: 'ob-submit' }, '회사 만들고 시작하기');

  const form = el('form', { class: 'col', style: 'gap:12px', onsubmit: async ev => {
    ev.preventDefault();
    const name = f.name.value.trim();
    if (!name) { msg.textContent = '회사명을 입력해 주세요.'; msg.style.color = 'var(--bad)'; f.name.focus(); return; }
    btn.disabled = true; btn.textContent = '회사 만드는 중…';
    const res = await createCompany({
      name, biz_no: f.biz_no.value.trim(), ceo_name: f.ceo_name.value.trim(), phone: f.phone.value.trim(),
      address: f.address.value.trim(), member_name: f.member_name.value.trim(), member_phone: f.phone.value.trim(),
    });
    btn.disabled = false; btn.textContent = '회사 만들고 시작하기';
    if (!res.ok) { msg.textContent = res.message; msg.style.color = 'var(--bad)'; return; }
    await onReady();
  } },
    el('div', { class: 'grid2' },
      el('label', { class: 'f', style: 'grid-column:1/-1' }, '회사명 *', f.name),
      el('label', { class: 'f' }, '대표자명', f.ceo_name),
      el('label', { class: 'f' }, '사업자등록번호', f.biz_no),
      el('label', { class: 'f' }, '회사 연락처', f.phone),
      el('label', { class: 'f' }, '담당자 이름', f.member_name)),
    el('label', { class: 'f' }, '회사 주소', f.address),
    msg, btn);

  // 처음 들어온 분: 초대받은 직원인지, 회사를 새로 등록하는 분인지 먼저 고른다
  const card = el('div', { class: 'auth-card wide' });
  const head = (t, s) => el('div', null, el('h1', { style: 'font-size:21px;margin:0' }, t), el('div', { class: 'sub', style: 'margin-top:4px' }, s));
  const show = (...nodes) => card.replaceChildren(el('div', { class: 'auth-brand' }, brandSvg()), ...nodes.filter(Boolean),
    el('div', { class: 'row between' },
      el('span', { class: 'auth-note', id: 'ob-who' }, '로그인 계정: ' + (window.__gongmuonUserEmail || '')),
      el('button', { type: 'button', class: 'btn sm', onclick: () => { joining = false; onLogout(); } }, '다른 계정으로 로그아웃')));
  const back = () => el('button', { type: 'button', class: 'btn sm', style: 'align-self:flex-start', onclick: choose }, '← 뒤로');

  function choose() {
    show(head('처음 오셨네요. 어떻게 시작할까요?', '아직 소속된 회사가 없는 계정입니다.'),
      el('button', { type: 'button', class: 'btn pri', id: 'ob-join', style: 'min-height:52px', onclick: () => wait('') }, '초대받은 직원입니다 (소장·대표)'),
      el('button', { type: 'button', class: 'btn', id: 'ob-new', style: 'min-height:52px', onclick: make }, '회사를 새로 등록합니다 (본사)'));
  }
  function wait(note) {
    const again = el('button', { type: 'button', class: 'btn pri', id: 'ob-again', onclick: async () => {
      again.disabled = true; again.textContent = '확인 중…';
      await onReady(); // 추가되었으면 앱으로 들어가고, 아니면 이 화면이 다시 그려진다
    } }, '추가됐는지 확인');
    joining = true;
    show(head('본사 담당자에게 아래 이메일을 알려 주세요', '본사가 [계약 → 현장 · 원도급 등록]의 구성원 추가에 이 이메일을 넣으면 바로 들어갈 수 있습니다.'),
      el('div', { class: 'note', id: 'ob-email', style: 'font-weight:700;font-size:17px;overflow-wrap:anywhere' }, window.__gongmuonUserEmail || ''),
      note ? el('div', { class: 'auth-note', role: 'status', style: 'color:var(--bad)' }, note) : null, again, back());
  }
  function make() {
    joining = false;
    show(head('회사를 등록해 주세요', '회사명을 입력하면 Starter 요금제(등록 현장 2개까지)와 본사 관리자 권한이 만들어집니다. 소장·대표·직원이라면 뒤로 가서 첫 번째를 골라 주세요.'), form, back());
    f.name.focus();
  }

  root.replaceChildren(el('div', { class: 'auth-wrap' }, card, authFoot()));
  root.hidden = false;
  if (joining) wait('아직 추가되지 않았습니다. 본사 담당자가 추가한 뒤 다시 눌러 주세요.'); else choose();
}
// 로그인 화면으로 돌아가기 (로그아웃 시)
export function hideAuth() {
  const root = $('auth-root');
  root.hidden = true;
  root.replaceChildren();
}
