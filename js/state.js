// 앱 전역 상태 (단일 인스턴스)
import { today } from './util.js';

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
});

export const S = {
  session: null,
  user: null,
  membership: null,
  company: null,
  data: emptyData(),
  ready: false,
  tab: 'check',
  // 화면별 입력 상태
  csite: '',                                                    // 확인 탭 현장 필터
  ceoM: '',                                                     // 대표 요약 · 월별 투입비 검색월
  input: { site: '', date: today(), draft: null, dirty: false, showW: false, showE: false },
  labor: { month: today().slice(0, 7), site: '', cs: '' },
  gongmu: { site: '' },
  report: { month: today().slice(0, 7), site: '' },
  masters: { sub: 'sites', workerSite: '', equipSite: '' },
  memo: {},                                                     // 확인 탭 수정 요청 사유
  signed: new Map(),                                            // Signed URL 캐시 (key -> {url, exp})
  realtime: 'connecting',                                       // connecting | SUBSCRIBED | CHANNEL_ERROR | ...
  pendingRefresh: false,
  reloading: false,
  stopRealtime: null,
};
