// Supabase 클라이언트 (브라우저) — vendored supabase-js UMD 전역 `supabase` 사용
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=20261230-4';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

// Supabase Auth·PostgREST 오류를 사람이 읽기 쉬운 한국어로 바꾼다.
export function errorText(err, fallback = '요청을 처리하지 못했습니다.') {
  if (!err) return fallback;
  const raw = String(err.message || err.error_description || err.msg || err.error || err);
  const code = String(err.code || err.error || '');
  if (/Invalid login credentials/i.test(raw) || code === 'invalid_credentials') return '이메일 또는 비밀번호가 올바르지 않습니다.';
  if (/Email not confirmed/i.test(raw) || code === 'email_not_confirmed') return '이메일 인증이 아직 완료되지 않았습니다. 가입 때 받은 확인 메일의 링크를 누른 뒤 다시 로그인해 주세요.';
  if (/User already registered/i.test(raw) || code === 'user_already_exists') return '이미 가입된 이메일입니다. [로그인] 탭에서 로그인해 주세요.';
  if (/Password should be at least|weak_password/i.test(raw) || code === 'weak_password') return '비밀번호는 6자 이상으로 정해 주세요.';
  if (/not authorized/i.test(raw) && /email/i.test(raw) || code === 'email_address_not_authorized') return '이 이메일로는 아직 확인 메일을 보낼 수 없습니다. 공무온 담당자에게 계정 발급을 요청해 주세요.';
  if (/For security purposes|rate limit|over_.*rate_limit/i.test(raw)) return '요청이 잦아 잠시 제한되었습니다. 1분 뒤 다시 시도해 주세요.';
  if (/Unable to validate email address|invalid format|email_address_invalid/i.test(raw)) return '이메일 형식을 확인해 주세요.';
  if (/row-level security/i.test(raw)) return '권한이 없어 처리할 수 없습니다. (접근 권한 정책에 막힘) ' + raw;
  if (/JWT expired/i.test(raw)) return '로그인 시간이 만료되었습니다. 다시 로그인해 주세요.';
  if (/Failed to fetch|NetworkError|fetch failed/i.test(raw)) return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
  return raw || fallback;
}
