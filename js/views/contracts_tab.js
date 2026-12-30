// 계약 탭 (v4.6 1차 이식) — 4개 하위 시트를 한 화면에서: ① 현장 · 원도급 등록 ② 노무 등록 · 근로계약
//   ③ 장비 등록 · 임대차계약 ④ 외주(협력업체) · 도급계약. 시트 전환은 상단 subnav(셸)가 S.sheet.contracts 를 바꾼다.
import { S } from '../state.js';
import { el, col } from '../util.js';
import { isHQ, isExec, allSites, mySites } from '../derive.js';
import { viewSites, viewWorkers, viewEquipment } from './masters.js';
import { contractsSection } from './contracts.js';
import { viewSubs } from './subcon.js';
import { rentCard } from './cost.js';
import { equipContractCard } from './equip_contract.js';

export function viewContractsTab() {
  const sheet = S.sheet.contracts || 'site';
  const wrap = col();
  wrap.append(el('div', null,
    el('h1', { text: '계약' }),
    el('div', { class: 'sub' }, '현장 · 원도급 등록, 노무 등록 · 근로계약, 장비 등록 · 임대차계약, 외주(협력업체) · 도급계약을 한 곳에서 관리합니다.')));

  if (sheet === 'labor') {
    wrap.append(viewWorkers());
    const cc = contractsSection();
    if (cc) wrap.append(cc);
  } else if (sheet === 'equip') {
    const sites = (isHQ() || isExec()) ? allSites() : mySites();
    wrap.append(viewEquipment());
    // 건설기계 임대차계약서 (작성·미리보기·인쇄/PDF) — 사업주·장비 정보 자동 채움 · 대표(exec)는 열람·인쇄만
    wrap.append(equipContractCard(sites));
    if (sites.length) wrap.append(rentCard(sites, sites.map(s => s.id)));
    else wrap.append(el('div', { class: 'card empty' }, '등록된 현장이 없어 월대 장비 임대차계약을 아직 등록할 수 없습니다. [계약 → 현장 · 원도급 등록]에서 현장을 먼저 등록해 주세요.'));
  } else if (sheet === 'sub') {
    wrap.append(viewSubs(null, true));
  } else {
    wrap.append(viewSites());
  }
  return wrap;
}
