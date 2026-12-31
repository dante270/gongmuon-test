// 계약 탭 — 계약 관리(본사·대표): ① 원도급 계약 ② 근로계약 ③ 장비계약 ④ 외주 도급계약
//   현장소장: 「노무·장비 계약」 탭에서 ② 근로계약 ③ 장비계약만. 시트 전환은 상단 subnav(셸)가 S.sheet.contracts 를 바꾼다.
//   (2026-12-30 사용자 확정: 명칭 고정 — 「근로계약」 / 「장비계약」)
import { S } from '../state.js?v=20261231-2';
import { el, col } from '../util.js?v=20261231-2';
import { isHQ, isExec, allSites, mySites } from '../derive.js?v=20261231-2';
import { viewSites, viewWorkers, viewEquipment } from './masters.js?v=20261231-2';
import { viewSubs } from './subcon.js?v=20261231-2';
import { rentCard } from './cost.js?v=20261231-2';

export function viewContractsTab() {
  // 현장소장(manager)은 배정 현장 기준으로 [근로계약]과 [장비계약]만 연다.
  // 원도급 계약(현장·소장 초대/배정·구성원)과 외주 도급계약은 본사(hq) 전용.
  const full = isHQ() || (isExec() && (S.execMode || 'exec') === 'hq');
  let sheet = S.sheet.contracts || (full ? 'site' : 'labor');
  if (!full && sheet !== 'labor' && sheet !== 'equip') sheet = 'labor';
  const wrap = col();

  if (sheet === 'labor') {
    // 상단 진입 카드(현장+월 → [🔍 근로자 불러오기] · [+ 신규 등록·계약]) + 하단 이 현장 근로계약 목록
    wrap.append(viewWorkers());
  } else if (sheet === 'equip') {
    const sites = (isHQ() || isExec()) ? allSites() : mySites();
    // 상단 진입 카드(현장 → [🔍 장비 불러오기] · [+ 신규 장비 등록·계약]) + 하단 이 현장 장비계약 목록
    // (계약서 작성은 불러오기·신규·행 [작성]의 모달에서 — 늘 떠 있는 작성 카드 없음)
    wrap.append(viewEquipment());
    if (sites.length) wrap.append(rentCard(sites, sites.map(s => s.id)));
    else wrap.append(el('div', { class: 'card empty' }, '등록된 현장이 없어 월대 장비 임대차계약을 아직 등록할 수 없습니다. 본사가 현장을 먼저 등록하고 소장을 배정해야 합니다.'));
  } else if (sheet === 'sub') {
    wrap.append(viewSubs(null, true));
  } else {
    wrap.append(viewSites());
  }
  return wrap;
}
