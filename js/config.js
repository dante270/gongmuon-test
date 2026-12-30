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

/* ===== v4.6 1차 이식 — 현장 정책 스위치 · 공무 5분류 ===== */
export const ORDER_KINDS = ['관급', '민간'];
export const SITE_PHASES = ['진행 중', '준공 완료'];
// 공무 대체 플랫폼 본질 — 현장·본사는 5가지 공무 분류만 사용한다 (경리 회계 계정과목 선택 UI 없음)
export const WORK_CATS = [['labor', '노무'], ['mat', '자재'], ['equip', '장비'], ['sub', '외주'], ['exp', '현장경비']];
// 경리 전달용 내보내기 머리글 — 단테 경리부가 회계 계정만 붙이기 편한 기본 양식
export const LEDGER_HEAD = ['날짜', '현장', '공무분류', '거래처/성명', '품목/내용', '공급가', 'VAT', '합계', '증빙구분', '지급상태', '미지급금', '비고'];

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
  sitePhotos: 'site-photos',                                    // {company_id}/{site_id}/{log_date}/... 일보 현장 사진 (v2.1)
};

/* ===== v2.1 (2026-12-30) — 일보 30초 컷 · 영수증→실행예산 · 기성 · 서류 ===== */
export const MIN_WAGE_TABLE = { 2026: 10320, 2027: 10700 };            // 시간급 (서버 min_wage_rates 와 같은 값)
export function minWageFor(month) {
  const r = ratesFor(month);
  return { year: r.year, hourly: r.hourly, daily8: r.hourly * 8, monthly: r.monthly, known: r.known };
}
export const WAGE_QTY = [0.5, 1.0, 1.5, 2.0];
export const WAGE_REASONS = ['직종 변경', '작업 배정 변경', '특별 작업', '잡일 지원'];
// 당일 직종·일당 프리셋 (소속 구분별) — 명부 기본은 따로 넣습니다
export const WAGE_PRESETS = {
  '직영': [['형틀목공', 190000], ['철근공', 180000], ['보통인부', 150000], ['신호수', 150000], ['특수작업', 220000]],
  '사무소': [['형틀목공', 200000], ['철근공', 190000], ['보통인부', 180000], ['특수작업', 230000]],
  '업체': [['타설공', 165000], ['보통인부', 160000], ['특수작업', 220000]],
};
export const BUDGET_CATS = [['labor', '노무비'], ['mat', '자재비'], ['equip', '장비비'], ['exp', '경비'], ['sub', '외주비']];
export const RECEIPT_DOC_TYPES = [['statement', '거래명세서'], ['receipt', '영수증'], ['contract', '계약서']];
export const RECEIPT_TARGETS = [['mat', '자재비'], ['sub', '외주비']];
export const RECEIPT_STATUS = { review: '확인 중', reflected: '실행예산 반영', approved: '본사 승인', rejected: '반려' };
