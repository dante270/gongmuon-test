// 계약 탭 — 계약 관리(본사·대표): ① 원도급 계약 ② 근로계약 ③ 장비계약 ④ 외주 도급계약
//   현장소장: 「노무·장비 계약」 탭에서 ② 근로계약 ③ 장비계약만. 시트 전환은 상단 subnav(셸)가 S.sheet.contracts 를 바꾼다.
//   (2026-12-30 사용자 확정: 명칭 고정 — 「근로계약」 / 「장비계약」)
import { S } from '../state.js?v=20261230-6';
import { el, col } from '../util.js?v=20261230-6';
import { isHQ, isExec, allSites, mySites } from '../derive.js?v=20261230-6';
import { viewSites, viewWorkers, viewEquipment } from './masters.js?v=20261230-6';
import { contractsSection } from './contracts.js?v=20261230-6';
import { viewSubs } from './subcon.js?v=20261230-6';
import { rentCard } from './cost.js?v=20261230-6';
import { equipContractCard } from './equip_contract.js?v=20261230-6';

export function viewContractsTab() {
  // 현장소장(manager)은 배정 현장 기준으로 [근로계약]과 [장비계약]만 연다.
  // 원도급 계약(현장·소장 초대/배정·구성원)과 외주 도급계약은 본사(hq) 전용.
  const full = isHQ() || (isExec() && (S.execMode || 'exec') === 'hq');
  let sheet = S.sheet.contracts || (full ? 'site' : 'labor');
  if (!full && sheet !== 'labor' && sheet !== 'equip') sheet = 'labor';
  const wrap = col();
  wrap.append(el('div', null,
    el('h1', { text: full ? '계약 관리' : '노무·장비 계약' }),
    el('div', { class: 'sub' }, full
      ? '원도급 계약(현장·원도급 등록), 근로계약(노무자 등록·근로계약서), 장비계약(장비 등록·건설기계 임대차계약서), 외주 도급계약을 한 곳에서 관리합니다.'
      : '배정된 현장 기준으로 근로계약(노무자 등록·근로계약서 작성·수정·서명)과 장비계약(장비 등록·건설기계 임대차계약서 작성·수정·인쇄/PDF·문자/카톡 전달)을 관리합니다. 원도급 계약과 외주 도급계약은 본사가 관리합니다.')));

  // 담당 구분 안내 — 노무·장비 등록/계약서는 현장소장 기본 업무, 본사는 미비·지연분 보완·검수
  if (sheet === 'labor' || sheet === 'equip') {
    if (isHQ() && !isExec()) wrap.append(el('div', { class: 'note ok', id: 'rr-banner' },
      el('span', { class: 'chip warn', style: 'margin-right:6px' }, '기본 담당: 현장소장'),
      sheet === 'labor'
        ? '근로계약 — 노무자 등록·근로계약서 작성·서명·전달은 배정된 현장소장의 기본 업무입니다. 본사는 누락·지연분 보완과 검수(최저임금·사본 교부 확인 등)를 맡습니다.'
        : '장비계약 — 장비 등록·건설기계 임대차계약서 작성·수정·인쇄/PDF·전달은 배정된 현장소장의 기본 업무입니다. 본사는 누락·지연분 보완과 검수(단가·등록번호·계약 조건 확인 등)를 맡습니다.'));
    else if (!isHQ() && !isExec()) wrap.append(el('div', { class: 'note', id: 'rr-banner' },
      el('span', { class: 'chip warn', style: 'margin-right:6px' }, '기본 담당: 현장소장'),
      sheet === 'labor'
        ? '근로계약 — 내 배정 현장 기준으로 노무자 등록·근로계약서 작성·서명·전달(문자/카톡)을 합니다. 본사가 보완·검수합니다.'
        : '장비계약 — 내 배정 현장 기준으로 장비 등록·건설기계 임대차계약서 작성·수정·인쇄/PDF·전달(문자/카톡)을 합니다. 본사가 보완·검수합니다.'));
  }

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
    else wrap.append(el('div', { class: 'card empty' }, '등록된 현장이 없어 월대 장비 임대차계약을 아직 등록할 수 없습니다. 본사가 현장을 먼저 등록하고 소장을 배정해야 합니다.'));
  } else if (sheet === 'sub') {
    wrap.append(viewSubs(null, true));
  } else {
    wrap.append(viewSites());
  }
  return wrap;
}
