// 대표 '원가·기성' 탭 — 보기 전용 (exec). 실제 계약 금액 대비 실제 투입 금액·잔액·예상 손익·미지급금을 현장별로 본다.
//   원도급 기성·수금·청구서와 건축주 정산·반환금은 넣지 않는다 (v4.6 확정 기준).
import { el, col } from '../util.js?v=20261231-1';
import { ceoCostCard } from './cost.js?v=20261231-1';
import { ceoSubCard } from './subcon.js?v=20261231-1';

export function viewMoney() {
  return col(
    el('div', null,
      el('h1', { text: '원가·기성' }),
      el('div', { class: 'sub' }, '현장별 실제 투입 금액(노무·자재·장비·외주·현장경비)과 실제 계약 금액(최초 + 변경)의 차이, 예상 손익, 외주 계약과 미지급금을 봅니다. 보기 전용입니다.')),
    ceoCostCard(),
    ceoSubCard());
}
