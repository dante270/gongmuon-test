// 공무온 SaaS (2단계) 설정 — 공개(클라이언트용) 값만 둡니다.
// anon 키는 브라우저에 넣어도 되는 공개 키이며, 데이터 보호는 RLS가 담당합니다.
// service_role 키·Management API 토큰·DB 비밀번호는 절대 이 폴더(클라이언트)에 넣지 않습니다.
export const SUPABASE_URL = 'https://gqueufwaduiuszcwqxbk.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdxdWV1ZndhZHVpdXN6Y3dxeGJrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1NTk0OTcsImV4cCI6MjExMzEzNTQ5N30.bKyIxnh7ilnOys8yErthHsPrq_yF0DMLXLXDpwfvqh4';

export const PLAN_LABEL = { starter: 'Starter', standard: 'Standard', pro: 'Pro' };

export const LOG_STATUS = { entered: '확인 대기', returned: '수정 요청', confirmed: '확정' };

export const EXP_CATS = ['식대·간식', '소모품·자재', '유류·운반', '기타'];
export const EXP_PAYS = ['현장카드', '현금·개인선지급'];

// 안전관리비 법정 사용항목 7개 — 개인보호구만 증빙 5종(ppe), 그 외는 4종(facility)
export const SAFE_CATS = ['안전시설비', '개인보호구', '안전관리자 인건비', '안전진단·기술지도', '교육·행사', '건강장해예방', '기타'];
export const SAFE_DOCS_GENERAL = [
  ['tax', '세금계산서·카드영수증'],
  ['bill', '거래명세서'],
  ['photo', '구매사진 (물품 납품)'],
  ['site', '현장·설치 사진 (설치 전후·현장 배치)'],
];
export const SAFE_DOCS_PPE = [
  ['tax', '세금계산서·카드영수증'],
  ['bill', '거래명세서'],
  ['photo', '구매사진 (반입·검수)'],
  ['ledger', '지급대장 (근로자 날인/서명)'],
  ['wear', '착용사진 (현장 착용)'],
];
export const safeDocsFor = cat => (cat === '개인보호구' ? SAFE_DOCS_PPE : SAFE_DOCS_GENERAL);

export const WORKER_PAY_TYPES = ['직영', '사무소', '업체'];
export const SITE_STATUS = ['준비', '진행', '휴면', '준공'];

// 공정률 1단계 — 공종·비중 기본 틀(건축 신축). 본사가 현장별로 고칠 수 있고 합계는 100%여야 합니다.
export const WBS_TPL = [['가설·토공', 5], ['기초', 10], ['골조', 35], ['마감', 30], ['설비·전기', 15], ['외부·부대', 5]];

// 일용근로자 근로계약서 (근로기준법 §17·§48·§55·§56·§60) — 2026-12-22 법적 보완
export const CONTRACT_TERMS_VERSION = '2026-12-28';
// 연도별 최저임금(시간급·월 209시간 환산)과 근로자 부담 보험요율(%) — 해마다 12월에 다음 해 줄을 추가합니다.
//  2026: 고용노동부 고시 제2025-47호 · 2027: 고용노동부 2026-08-05 고시
export const LABOR_RATES = {
  2026: { hourly: 10320, monthly: 2156880, pension: '4.75', health: '3.595', employ: '0.9' },
  2027: { hourly: 10700, monthly: 2236300, pension: '5.0', health: '3.595', employ: '0.9' },
};
// 계약하는 달('YYYY-MM')이 속한 해의 값. 등록되지 않은 해는 가장 가까운 해의 값을 쓰고 known=false 로 알린다.
export function ratesFor(month) {
  const y = Number(String(month || '').slice(0, 4)) || new Date().getFullYear();
  const years = Object.keys(LABOR_RATES).map(Number);
  const use = LABOR_RATES[y] ? y : years.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
  return { year: use, known: use === y, ...LABOR_RATES[use] };
}
// 이전 화면 파일이 브라우저에 남아 있는 동안의 호환용 (contracts.js 교체 뒤에는 쓰지 않음)
export const MIN_WAGE = { year: 2026, ...LABOR_RATES[2026] };
// 이용약관·개인정보처리방침 버전 — 내용을 바꿔 다시 동의를 받아야 할 때만 올립니다.
export const TERMS_VERSION = '2026-12-28';
// 회사 공수 기준 (출역·작업일보의 야근 1.5 · 철야 2.0과 같은 기준)
export const WORK_MULT = { overtime: 1.5, night: 2.0 };

// Storage 버킷(모두 비공개) — 경로 규칙: {company_id}/{site_id}/..., worker-docs만 {company_id}/{worker_id}/...
export const BUCKET = {
  receipts: 'receipts',
  safety: 'safety-docs',
  extra: 'extra-works',
  signatures: 'signatures',
  workerDocs: 'worker-docs',
  subs: 'sub-contracts',                                        // {company_id}/{site_id}/{contract_id}/... 본사·대표만
};
