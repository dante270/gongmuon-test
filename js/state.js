// 앱 전역 상태 (단일 인스턴스)
import { today } from './util.js?v=20261231-3';

export const emptyData = () => ({
  sites: [],
  members: [],
  siteManagers: [],
  workers: [],
  equipment: [],
  dailyLogs: [],
  logWorkers: [],
  logEquipment: [],
  receipts: [],
  safetyItems: [],
  laborContracts: [],
  laborExemptions: [],                                         // v=20261230-6 — 과거분 예외(미작성 경고 제외): (근로자 × 현장 × 월) 별도 표 · labor_contracts.status='legacy_exempt' 행도 하위호환으로 인식
  vendors: [], subs: [], subChanges: [], subClaims: [], subPays: [], subFiles: [],  // 거래처·외주 계약 (본사·대표)
  subSum: [],                                                   // 소장용: 업체별 계약금액·지급액만
  materials: [], extraWorks: [], rentals: [], costPays: [], costDues: [],           // 현장 원가 (본사·대표. 소장은 담당 현장 rentals 만)
  refunds: [],                                                  // 소장용: 본사가 돌려준 선지급 경비
  budgets: [], budgetItems: [], receiptDocs: [], sitePhotos: [], // v2.1 — 실행예산·단가표·영수증 문서·현장 사진
  board: null,                                                  // v=20261231-3 — 현장소장 전용 RPC(my_bill_board) 보드: 외주 계약·기성·지급·추가공사·실행예산·도급금액
});

// 공무·정산 > 협력업체(외주) 화면의 입력 상태
export const emptySub = () => ({ site: '', open: false, form: {}, file: null, ven: {}, venOpen: false, q: '' });

// 공무·정산 > 현장 원가 화면의 입력 상태
export const emptyCost = () => ({ site: '', P: '', det: 'lab', open: {}, mat: {}, matEdit: '', rent: {}, rentEdit: '', chg: {}, chgEdit: '', carrySite: '' });

// v4.6 — 탭별 하위 시트(계약·서류·기성·외주·추가공사) 선택 상태
export const emptySheets = () => ({ contracts: 'site', docs: 'docs', bill: 'budget' });
// 경리 전달용 내보내기 필터 (현장별 / 전체 기간)
export const emptyLedger = () => ({ site: '', from: '', to: '' });
// 현장일보 회사 DB 검색어
export const emptyDbSearch = () => ({ w: '', e: '' });

// v2.1 — 일보 초안 / 영수증 입력 / 기성 / 서류 상태
export const emptyDaily = () => ({ site: '', date: today(), draft: null, draftFor: '', dirty: false, modal: null, editing: false });
export const emptyReceipt = () => ({ site: '', form: null, editing: null, scan: null });
export const emptyBill = () => ({ site: '', draft: false, budgetEdit: false, item: {} });
export const emptyDocs = () => ({ site: '', month: today().slice(0, 7), preview: null, contractOpen: false, bundleReady: false, sheetOpen: false });

export const S = {
  session: null,
  user: null,
  membership: null,
  company: null,
  data: emptyData(),
  ready: false,
  tab: 'daily',
  execMode: 'exec',                                             // 대표(exec) 보기 모드: 'exec' 대표 | 'hq' 본사 | 'manager' 현장소장 (모두 보기 전용)
  eqc: null,                                                    // 건설기계 임대차계약서 작성 폼 (계약 관리 → 장비계약)
  equipExtra: {},                                               // v=20261230-7 — 장비계약: [🔍 장비 불러오기]로 회사 DB에서 불러온 장비(현장별)
  // 화면별 입력 상태
  csite: '',                                                    // 확인 탭 현장 필터
  ceoM: '',                                                     // 대표 요약 · 월별 투입비 검색월
  money: { site: '' },                                          // v=20261231-3 — 대표 원가·기성 화면에서 고른 현장
  lastJump: '',                                                 // v=20261231-3 — 탭 드롭다운 점프 메뉴로 마지막에 이동한 섹션 id
  daily: emptyDaily(),
  receipt: emptyReceipt(),
  bill: emptyBill(),
  docs: emptyDocs(),
  sheet: emptySheets(),
  ledger: emptyLedger(),
  dbSearch: emptyDbSearch(),
  // v=20261230-7 — 근로계약 화면: 선택 현장 관련 인원만 표시, extra=회사 DB에서 검색·불러온 인원(현장×월별)
  labor: { month: today().slice(0, 7), site: '', cs: '', extra: {} },
  gongmu: { site: '', tab: 'safe' },
  sub: emptySub(),
  cost: emptyCost(),
  report: { month: today().slice(0, 7), site: '' },
  masters: { sub: 'sites', workerSite: '', equipSite: '', equipListSite: '', siteId: '' },
  memo: {},                                                     // 확인 탭 수정 요청 사유
  signed: new Map(),                                            // Signed URL 캐시 (key -> {url, exp})
  realtime: 'connecting',                                       // connecting | SUBSCRIBED | CHANNEL_ERROR | ...
  pendingRefresh: false,
  reloading: false,
  stopRealtime: null,
};
