// 확인·마감 탭 — 본사(v=20261231-2 시제품 viewConfirm 구조 이식): sitebar + KPI 4칸 + ① 확인 대기 ② 안전관리비 증빙 누락 ③ 끝난 것(확정)
//   · 대표 요약(손실 방어 3) 박스 · 이달 근로계약서 노란 배너 제거 (시제품 v4.18 일치)
//   · 소장: 내 작성 현황 + 본사 수정 요청
import { S } from '../state.js?v=20261231-2';
import { setDailyLogStatus, setReceiptDocStatus, setReceiptStatus, updateRow } from '../data.js?v=20261231-2';
import { el, col, stat, table, td, chips, dlabel, dshort, today, won, num, fg, flash, fmtTime } from '../util.js?v=20261231-2';
import { isHQ, isExec, mySites, siteName, siteById, memberByUserId, logWorkersOf, logEquipmentOf, receiptsOfLog, logTotals, safeMissing, safeUsedAmount, safetyManaged } from '../derive.js?v=20261231-2';
import { LOG_STATUS, RECEIPT_STATUS } from '../config.js?v=20261231-2';
import { signedFile } from './media.js?v=20261231-2';
import { liveContracts } from './subcon.js?v=20261231-2';
import { render, goInput, reloadNow, setTab } from '../shell.js?v=20261231-2';
import { secHead, siteBarHTML, jumpChips } from './exec_common.js?v=20261231-2';

const N = v => Number(v) || 0;

export function viewCheck() {
  const ro = isExec();   // 대표 · 보기 전용 — 확인·확정·수정 요청·승인·반려 버튼을 숨긴다
  const hqView = isHQ() || ro;
  const wrap = col();
  const sites = mySites();
  if (!sites.length) return el('div', { class: 'card empty' }, '등록된 현장이 없습니다.');

  if (!hqView) {
    /* ---------- 소장: 내 작성 현황 ---------- */
    const vis = new Set(sites.map(s => s.id));
    const logs = S.data.dailyLogs.filter(l => vis.has(l.site_id)).slice().sort((a, b) => (a.log_date < b.log_date ? 1 : -1));
    const returned = logs.filter(l => l.status === 'returned');
    if (returned.length) {
      wrap.append(el('section', { class: 'card' }, el('h2', { text: '본사 수정 요청 (' + returned.length + '건)' }),
        returned.map(log => el('div', { class: 'w' },
          el('div', { class: 'who' },
            el('div', { class: 'nm' }, siteName(log.site_id) + ' · ' + dlabel(log.log_date)),
            el('div', { class: 'jb', style: 'color:var(--bad);font-weight:700' }, '수정 요청: ' + (log.return_memo || '내용을 확인해 주세요.'))),
          el('button', { type: 'button', class: 'btn pri sm', onclick: () => goInput(log.site_id, log.log_date) }, '일보에서 고치기')))));
    }
    wrap.append(el('section', { class: 'card flat' },
      el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '내 작성 현황'),
        el('div', { class: 'sub' }, '최근 일보입니다. 확정된 날은 수정할 수 없고, 수정 요청이 온 날만 고쳐 다시 올릴 수 있습니다.')),
      logs.length ? table(['날짜', '현장', '상태', '출역·공수', '작업 내용'],
        logs.slice(0, 20).map(log => {
          const t = logTotals(log.id);
          return el('tr', null, td(dlabel(log.log_date)), td(siteName(log.site_id)),
            td(el('span', { class: 'pill ' + log.status }, LOG_STATUS[log.status] || log.status)),
            td(t.headcount + '명 · ' + fg(t.gongsu) + '공수'), td(log.is_off ? '휴무' : (log.work ? el('span', { class: 'prewrap' }, log.work) : '—')));
        })) : el('div', { class: 'empty' }, '아직 작성한 일보가 없습니다. [일보] 탭에서 작성하세요.')));
    const docsAll = S.data.receiptDocs.filter(d => vis.has(d.site_id));
    if (docsAll.length) {
      wrap.append(el('section', { class: 'card flat' },
        el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '내가 올린 영수증·계약서 (' + docsAll.length + '건)')),
        table(['날짜', '문서', '금액', '상태'], docsAll.slice(0, 10).map(d => el('tr', null, td(dshort(d.doc_date)), td((d.title || d.doc_type) + ' · ' + (d.supplier || '')),
          td(num(d.total_amount), 'n'), td(el('span', { class: 'chip ' + (d.status === 'approved' ? 'ok' : d.status === 'rejected' ? 'bad' : 'warn') }, RECEIPT_STATUS[d.status] || d.status)))), null, [2])));
    }
    wrap.append(el('section', { class: 'card' },
      el('div', { class: 'row', style: 'gap:8px' },
        el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('bill') }, '기성·외주·추가공사'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('safety') }, '안전관리비'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('receipt') }, '경비·영수증'))));
    return wrap;
  }

  /* ===================== 본사(대표 본사 보기 포함) — 시제품 viewConfirm ===================== */
  if (!S.csite || !sites.some(s => s.id === S.csite)) S.csite = sites[0].id;
  const sid = S.csite;
  const site = siteById(sid) || {};
  const siteLabel = siteName(sid).replace(' (예시)', '');
  const sfManaged = safetyManaged(site);
  const thisMonth = today().slice(0, 7);

  const logs = S.data.dailyLogs.filter(l => l.site_id === sid).slice().sort((a, b) => (a.log_date < b.log_date ? 1 : -1));
  const pending = logs.filter(l => l.status === 'entered');
  const returned = logs.filter(l => l.status === 'returned');
  const confirmed = logs.filter(l => l.status === 'confirmed');
  const docsAll = S.data.receiptDocs.filter(d => d.site_id === sid);
  const docsWait = docsAll.filter(d => d.status === 'reflected');
  const overrides = S.data.logWorkers.filter(w => w.is_wage_override && N(w.work_qty) > 0 && logs.some(l => l.id === w.log_id));
  const wageWait = overrides.filter(w => !w.confirm_served_at);
  const claimsSent = [];
  for (const c of liveContracts()) if (c.k.site_id === sid) for (const x of c.claims) if (x.status === '상신') claimsSent.push({ c, x });
  const alerts = S.data.safetyItems.filter(x => x.site_id === sid && safeMissing(x).length && sfManaged);
  const pendingN = pending.length + docsWait.length + wageWait.length + claimsSent.length;

  const confM = confirmed.filter(l => String(l.log_date).startsWith(thisMonth));
  const laborM = confM.reduce((s, l) => s + N(logTotals(l.id).labor), 0);

  const head = el('div', null,
    el('h1', null, '확인·마감'),
    el('div', { class: 'sub' }, '본사 경리의 일일 마감 — 소장이 올린 ', el('b', null, '일보·경비 확인'), ' · ', el('b', null, '안전관리비 증빙'), ' 누락 관리 · ', el('b', null, '외주 기성 요청'), ' 검토·승인. 확인 대기는 카드로, 끝난 것은 아래 한 줄로 접힙니다.'),
    el('div', { class: 'ksub', style: 'margin-top:2px' }, siteLabel + ' · ' + dlabel(today()) + ' 기준'));

  const bar = siteBarHTML(sites, sid, id => { S.csite = id; render(); });
  const stats = el('div', { class: 'stats k4', id: 'chk-kpis' },
    el('div', { class: 'stat' + (pendingN ? ' hi' : '') }, el('span', null, '확인 대기'), el('b', { id: 'chk-pending' }, pendingN, el('small', null, '건'))),
    el('div', { class: 'stat' }, el('span', null, '이번 달 확정 일보'), el('b', null, confM.length, el('small', null, '일')), el('em', null, siteLabel)),
    el('div', { class: 'stat' }, el('span', null, '이번 달 노무비 (확정)'), el('b', { id: 'chk-labor' }, num(laborM), el('small', null, '원')), el('em', null, siteLabel)),
    el('div', { class: 'stat' + (alerts.length ? ' hi' : '') }, el('span', null, '안전관리비 증빙 누락'), el('b', { id: 'chk-alerts' }, alerts.length, el('small', null, '건')), sfManaged ? null : el('em', null, '민간 · 미적용')));
  const chips = jumpChips([['conf-pending', '확인 대기', 1], ['conf-alerts', '안전관리비 증빙 누락', 2], ['conf-done', '끝난 것·확정', 3]]);

  /* 1 확인 대기 카드 목록 */
  const pendCards = [];
  for (const log of pending) pendCards.push(logCard(log, true));
  for (const d of docsWait) pendCards.push(docCard(d));
  for (const { c, x } of claimsSent) pendCards.push(claimCard(c, x));
  for (const w of wageWait) {
    const l = logs.find(z => z.id === w.log_id) || {};
    pendCards.push(el('section', { class: 'pend hot', 'data-wage-wait': w.id },
      el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, '당일 단가 변경 확인서 · ' + (w.name || '근로자')), el('span', { class: 'chip warn' }, '확인 대기'), el('span', { class: 'ksub' }, siteLabel + ' · ' + dlabel(l.log_date || '') + ' · ' + (w.job || '') + ' ' + won(w.wage))),
      el('div', { class: 'pend-nums' }, el('span', null, '명부 기본 ', el('b', null, (w.base_job || '—') + ' ' + num(w.base_wage) + '원')), el('span', null, '오늘 적용 ', el('b', null, (w.job || '') + ' ' + num(w.wage) + '원')), el('span', null, '공수 ', el('b', null, fg(w.work_qty))), w.wage_reason ? el('span', null, '사유 ', el('b', null, w.wage_reason)) : null),
      el('div', { class: 'ksub' }, '현장일보 확정 시 교부 확인 처리로 이어집니다.')));
  }
  const pendHTML = pendCards.length ? pendCards : [el('div', { class: 'empty', id: 'pend-empty' }, siteLabel + ' 확인할 항목이 없습니다 — 새 일보·경비·기성 상신이 올라오면 여기에 카드로 쌓입니다.')];

  /* 2 안전관리비 증빙 누락 */
  const alertCards = alerts.map(x => {
    const miss = safeMissing(x);
    return el('section', { class: 'pend', 'data-alert': x.id },
      el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, '안전관리비 증빙 누락 ' + miss.length + '건 · ' + (x.name || x.cat || '')), el('span', { class: 'chip bad' }, '정산 컷트 위험 ' + won(x.amount)), el('span', { class: 'ksub' }, siteLabel + ' · ' + dlabel(x.spent_date || '') + ' · ' + (x.vendor || ''))),
      el('div', { class: 'ksub' }, '누락: ' + miss.join(' · ')),
      ro ? null : el('div', { class: 'pend-actions' }, el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('safety') }, '증빙 보완 바로가기')));
  });
  const alertBody = sfManaged
    ? (alertCards.length ? alertCards : [el('div', { class: 'note ok' }, siteLabel + ' 안전관리비 증빙 누락이 없습니다.')])
    : [el('div', { class: 'note', id: 'conf-safety-off' }, el('b', null, '민간 현장 · 안전관리비 정산 관리 미적용(선택)'), ' — 안전관리비 누락 경고를 띄우지 않습니다. 필요하면 안전관리비 탭에서 [정산 관리 켜기]로 켤 수 있습니다.')];

  /* 3 끝난 것 — 확정 완료 */
  const doneRows = [];
  for (const log of confirmed.slice(0, 12)) {
    const t = logTotals(log.id);
    doneRows.push(el('details', { class: 'rowline', 'data-done': 'log:' + log.id },
      el('summary', null, el('span', { class: 'chip ok' }, '확정'), el('span', { class: 'rl-date' }, dlabel(log.log_date)), el('span', { class: 'rl-main' }, siteLabel),
        el('span', { class: 'rl-num' }, t.headcount + '명 · ' + fg(t.gongsu) + '공수 · 노무비 ', el('b', null, num(t.labor) + '원'), ' · 장비 ', el('b', null, num(t.equip) + '원')), el('span', { class: 'rl-chev' })),
      el('div', { class: 'rl-body' }, el('div', { class: 'ksub' }, log.is_off ? '휴무일' : (log.work ? String(log.work).replace(/\n/g, ' / ') : '작업 내용 없음')))));
  }
  for (const log of returned) {
    const t = logTotals(log.id);
    doneRows.push(el('details', { class: 'rowline', 'data-done': 'ret:' + log.id },
      el('summary', null, el('span', { class: 'chip bad' }, '수정 요청'), el('span', { class: 'rl-date' }, dlabel(log.log_date)), el('span', { class: 'rl-main' }, siteLabel),
        el('span', { class: 'rl-num' }, t.headcount + '명 · ' + fg(t.gongsu) + '공수 · 노무비 ', el('b', null, num(t.labor) + '원')), el('span', { class: 'rl-chev' })),
      el('div', { class: 'rl-body' }, el('div', { class: 'note bad' }, '본사 수정 요청 — ' + (log.return_memo || '')))));
  }
  for (const d of docsAll.filter(x => x.status === 'approved' || x.status === 'rejected').slice(0, 8)) {
    const rej = d.status === 'rejected';
    doneRows.push(el('details', { class: 'rowline', 'data-done': 'doc:' + d.id },
      el('summary', null, el('span', { class: 'chip ' + (rej ? 'bad' : 'ok') }, rej ? '수정 요청' : '정산 승인'), el('span', { class: 'rl-date' }, dlabel(d.doc_date || '')), el('span', { class: 'rl-main' }, (d.title || d.doc_type) + ' · ' + (d.supplier || '')),
        el('span', { class: 'rl-num' }, siteLabel + ' · ', el('b', null, num(d.total_amount) + '원')), el('span', { class: 'rl-chev' })),
      el('div', { class: 'rl-body' }, el('div', { class: 'ksub' }, '공급가액 ' + num(d.total_amount) + '원 · VAT ' + num(d.vat || 0) + '원' + (d.reject_memo ? ' · 반려 사유: ' + d.reject_memo : '')))));
  }
  const doneHTML = doneRows.length ? doneRows : [el('div', { class: 'ksub' }, siteLabel + ' 아직 확정된 기록이 없습니다.')];

  wrap.append(head, bar, stats, chips,
    el('div', { class: 'secheadbar', id: 'conf-pending' },
      secHead(1, '확인 대기 ' + pendingN + '건 · ' + siteLabel, '카드마다 숫자만 보고 [승인·확정] / [수정 요청·반려]', el('span', { class: 'ksub' }, '일보 · 경비 · 거래명세서 · 외주 기성 상신 · ' + siteLabel))),
    el('div', { class: 'pendlist', id: 'pend-list', style: 'margin-top:10px' }, pendHTML),
    el('div', { class: 'secheadbar', id: 'conf-alerts', style: 'margin-top:6px' },
      secHead(2, '안전관리비 증빙 누락 ' + alerts.length + '건 · ' + siteLabel, sfManaged ? '1) 구매목록 및 영수증에서 누락 증빙만 골라 바로 보완합니다' : '민간 현장 · 안전관리비 정산 관리 미적용(선택) — 누락 경고 없음',
        el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('safety') }, '안전관리비 탭에서 보기'))),
    el('div', { id: 'conf-alerts-body', style: 'margin-top:10px;display:flex;flex-direction:column;gap:8px' }, alertBody),
    el('div', { class: 'secheadbar', id: 'conf-done', style: 'margin-top:6px' },
      secHead(3, '끝난 것 — 확정 완료 ' + (confirmed.length + docsAll.filter(x => x.status === 'approved' || x.status === 'rejected').length + returned.length) + '건 · ' + siteLabel, '한 줄 요약 · 눌러서 펼치기 (이미 처리된 항목에는 버튼 없음)', el('span', { class: 'ksub' }, siteLabel + ' · 최근순'))),
    el('div', { id: 'done-list', style: 'margin-top:10px' }, doneHTML));

  return wrap;
}

/* ===================== 외주 기성 상신 카드 ===================== */
function claimCard(c, x) {
  const ro = isExec();
  const conf = x.review_amount != null ? N(x.review_amount) : N(x.req_amount);
  return el('section', { class: 'pend hot', 'data-claim-id': c.id + '-' + x.no },
    el('div', { class: 'pend-top' }, el('span', { class: 'pend-title' }, '외주 기성 ' + x.no + '회차 · ' + c.v.name), el('span', { class: 'chip warn' }, '② 현장 검토 완료 · 본사 상신'),
      el('span', { class: 'ksub' }, c.k.trade + ' · ' + dlabel(x.reviewed_on || x.claimed_on || '') + (x.review_name ? ' · ' + x.review_name : ''))),
    el('div', { class: 'pend-nums' }, el('span', null, '업체 청구 ', el('b', null, num(x.req_amount) + '원')), el('span', null, '소장 검토 ', el('b', null, num(conf) + '원')),
      el('span', null, '계약금액 ', el('b', null, num(c.amt) + '원')), el('span', null, '기지급 ', el('b', null, num(c.paid) + '원'))),
    (x.review_memo ? el('div', { class: 'ksub' }, '검토 메모: ' + x.review_memo) : null),
    ro ? el('div', { class: 'ksub' }, '대표 · 보기 전용 — 승인·반려는 본사 [기성·외주·추가공사]에서 합니다.') : el('div', { class: 'pend-actions' },
      el('button', { type: 'button', class: 'btn sm', onclick: async ev => {
        if (!window.confirm(x.no + '회 기성 청구를 반려할까요? 현장소장이 다시 검토·상신할 수 있습니다.')) return;
        ev.target.disabled = true;
        const r = await updateRow('sub_claims', x.id, { status: '반려', conf_amount: 0, confirmed_on: null });
        if (!r.ok) { ev.target.disabled = false; flash(r.message, 'bad'); return; }
        flash(x.no + '회 청구를 반려했습니다.'); await reloadNow();
      } }, '반려'),
      el('button', { type: 'button', class: 'btn pri sm', onclick: async ev => {
        if (!window.confirm(x.no + '회 기성 ' + won(conf) + '을 확정할까요?')) return;
        ev.target.disabled = true;
        const r = await updateRow('sub_claims', x.id, { status: '확정', conf_amount: conf, confirmed_on: today() });
        if (!r.ok) { ev.target.disabled = false; flash(r.message, 'bad'); return; }
        flash(x.no + '회 기성 ' + won(conf) + '을 확정했습니다.'); await reloadNow();
      } }, '승인 (확정)')));
}

/* ===================== 일보 카드 (2단 승인: 확정 / 수정 요청) ===================== */

function logCard(log, reviewable) {
  const ws = logWorkersOf(log.id);
  const es = logEquipmentOf(log.id);
  const rs = receiptsOfLog(log.id);
  const t = logTotals(log.id);
  const submitter = memberByUserId(log.submitted_by);
  const card = el('section', { class: 'card', 'data-log-id': log.id });

  card.append(
    el('div', { class: 'row between' },
      el('div', null, el('b', { style: 'font-size:16.5px' }, siteName(log.site_id) + ' · ' + dlabel(log.log_date)), ' ',
        el('span', { class: 'pill ' + log.status }, LOG_STATUS[log.status] || log.status),
        el('span', { class: 'sub' }, ' · 입력 ' + (submitter ? submitter.name : '현장'))),
      el('b', null, t.headcount + '명 · ' + fg(t.gongsu) + '공수 · 노무비 ' + won(t.labor) + (t.equip ? ' · 장비 ' + won(t.equip) : ''))),
    el('div', { class: 'sub', style: 'margin-top:6px' }, log.is_off ? '휴무일' : (ws.length ? ws.map(w => w.name + (N(w.work_qty) !== 1 ? '(' + fg(w.work_qty) + ')' : '')).join(', ') : '출역 인원 없음')));
  if (log.work || log.note || log.weather) {
    card.append(el('div', { style: 'margin-top:6px;font-size:14.5px' },
      log.work ? el('span', { class: 'prewrap', 'data-work-pre': log.id }, '작업: ' + log.work) : null,
      (log.weather || log.note) ? el('span', { class: 'prewrap' }, (log.work ? ' ' : '') + (log.weather ? '(' + log.weather + ')' : '') + (log.note ? (log.work || log.weather ? ' · ' : '') + '특이사항: ' + log.note : '')) : null));
  }

  if (ws.length) {
    card.append(el('div', { style: 'margin-top:8px' }, table(
      ['성명', '직종 (오늘)', '명부 기본', '소속', '구분', '공수', '일당', '금액'],
      ws.map(w => el('tr', null,
        td(el('span', null, w.name, ' ', w.is_wage_override ? el('span', { class: 'chip warn' }, '단가 변경') : null,
          w.is_wage_override && w.wage_reason ? el('div', { class: 'ksub' }, '사유: ' + w.wage_reason) : null)),
        td(w.job || '—'), td(w.base_job || '—'), td(w.org || '—'), td(w.pay_type),
        td(fg(w.work_qty), 'n'), td(num(w.wage), 'n'), td(num(N(w.work_qty) * N(w.wage)), 'n'))),
      null, [5, 6, 7])));
    if (ws.some(w => w.min_wage_ok === false)) card.append(el('div', { class: 'note bad', style: 'margin-top:6px' }, '최저임금 미달 라인이 있습니다 — 저장 전에 확인하세요.'));
  }
  if (es.length) {
    card.append(el('div', { style: 'margin-top:8px' }, table(
      ['장비', '업체', '기본단가', '오늘 금액', '구분'],
      es.map(e => el('tr', null, td(e.name), td(e.vendor || '—'), td(e.monthly ? '월대' : num(e.base_amount), 'n'),
        td(e.monthly ? '월대' : won(e.amount), 'n'), td(e.is_exception ? el('span', { class: 'chip warn' }, '예외 ' + (N(e.amount) - N(e.base_amount) > 0 ? '+' : '−') + num(Math.abs(N(e.amount) - N(e.base_amount)))) : el('span', { class: 'chip ok' }, '기본 단가')))))));
  }

  if (rs.length) {
    const box = el('div', { style: 'margin-top:12px' });
    box.append(el('div', { class: 'sub', style: 'font-weight:800' },
      '현장 경비 ' + rs.length + '건 · ' + won(rs.reduce((s, r) => s + N(r.amount), 0))
      + (rs.filter(r => r.status === 'pending').length ? ' · 확인 대기 ' + rs.filter(r => r.status === 'pending').length + '건' : '')));
    rs.forEach(r => {
      const st = r.status === 'ok' ? 'ok' : r.status === 'rej' ? 'bad' : 'warn';
      const label = r.status === 'ok' ? '경비 확정' : r.status === 'rej' ? '경비 반려' : '확인 대기';
      const memoInput = isHQ() && !isExec() && r.status === 'pending' ? el('input', { placeholder: '반려 사유', style: 'width:150px;min-height:36px', 'aria-label': (r.cat || '경비') + ' 반려 사유' }) : null;
      box.append(el('div', { class: 'w', style: 'padding:8px 0', 'data-receipt-id': r.id },
        el('div', { class: 'who' },
          el('div', { class: 'nm' }, r.cat + ' · ' + won(r.amount) + ' ', el('span', { class: 'chip ' + st }, label)),
          el('div', { class: 'jb' }, [r.pay, r.memo, r.spent_date ? dlabel(r.spent_date) : '', r.status === 'rej' && r.hq_memo ? '반려 사유: ' + r.hq_memo : ''].filter(Boolean).join(' · '))),
        el('div', { class: 'row', style: 'gap:8px;align-items:center' },
          r.receipt_path ? signedFile('receipts', r.receipt_path, r.receipt_name || '영수증', 56) : el('span', { class: 'chip warn' }, '영수증 없음'),
          isHQ() && !isExec() && r.status === 'pending' ? el('button', { type: 'button', class: 'btn sm pri', onclick: async ev => {
            ev.target.disabled = true;
            const res = await setReceiptStatus(r, 'ok', '');
            if (!res.ok) flash(res.message, 'bad'); else flash('경비 영수증을 확정했습니다.');
            await reloadNow();
          } }, '확인') : null,
          memoInput,
          isHQ() && !isExec() && r.status === 'pending' ? el('button', { type: 'button', class: 'btn sm bad', onclick: async () => {
            const memo = memoInput && memoInput.value.trim();
            if (!memo) { flash('반려 사유를 적어 주세요.', 'warn'); if (memoInput) memoInput.focus(); return; }
            const res = await setReceiptStatus(r, 'rej', memo);
            if (!res.ok) flash(res.message, 'bad'); else flash('경비를 반려했습니다. 소장이 사유를 보고 고칩니다.', 'warn');
            await reloadNow();
          } }, '반려') : null)));
    });
    card.append(box);
  }

  if (log.return_memo) card.append(el('div', { style: 'margin-top:8px;font-size:14px;color:var(--bad);font-weight:700' }, '수정 요청 사유: ' + log.return_memo));
  if (log.history && log.history.length) {
    card.append(el('ul', { class: 'hist' }, log.history.slice(-4).map(h => el('li', null, h.at + ' ' + h.who + ' ' + h.act))));
  }

  if (isHQ() && !isExec()) {
    if (reviewable) {
      const memo = el('input', { placeholder: '수정 요청 사유 (예: 김○○ 공수 확인)', value: S.memo[log.id] || '', oninput: e => { S.memo[log.id] = e.target.value; } });
      card.append(el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { type: 'button', class: 'btn pri', 'data-act': 'confirm-log', onclick: async ev => {
          ev.target.disabled = true;
          const res = await setDailyLogStatus(log, 'confirmed', '');
          if (!res.ok) flash(res.message, 'bad'); else flash('일보를 확정했습니다. 이제 소장은 이 날을 수정할 수 없습니다.');
          delete S.memo[log.id];
          await reloadNow();
        } }, '확정'),
        el('div', { style: 'flex:1 1 220px' }, memo),
        el('button', { type: 'button', class: 'btn', 'data-act': 'return-log', onclick: async () => {
          const m = (S.memo[log.id] || '').trim();
          if (!m) { flash('수정 요청 사유를 적어 주세요.', 'warn'); memo.focus(); return; }
          const res = await setDailyLogStatus(log, 'returned', m);
          if (!res.ok) flash(res.message, 'bad'); else flash('소장에게 수정을 요청했습니다.', 'warn');
          delete S.memo[log.id];
          await reloadNow();
        } }, '수정 요청')));
    } else if (log.status === 'confirmed') {
      card.append(el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { type: 'button', class: 'btn sm', onclick: async () => {
          const res = await setDailyLogStatus(log, 'entered', '');
          if (!res.ok) flash(res.message, 'bad'); else flash('확정을 해제했습니다. 다시 확인 대기로 돌아갑니다.', 'warn');
          await reloadNow();
        } }, '확정 해제 (다시 검토)')));
    }
  } else if (!isExec() && log.status === 'returned') {
    card.append(el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { type: 'button', class: 'btn pri', onclick: () => goInput(log.site_id, log.log_date) }, '일보에서 고치기')));
  }
  return card;
}

/* ===================== 영수증 문서 카드 (승인 / 반려) ===================== */
function docCard(d) {
  const items = Array.isArray(d.items) ? d.items : [];
  const card = el('section', { class: 'card', 'data-doc-id': d.id });
  card.append(el('div', { class: 'row between' },
    el('div', null, el('b', null, (d.title || d.doc_type) + ' · ' + (d.supplier || '공급처 없음')), ' ',
      el('span', { class: 'pill ' + (d.status === 'approved' ? 'confirmed' : d.status === 'rejected' ? 'returned' : 'entered') }, RECEIPT_STATUS[d.status] || d.status), ' ',
      d.over_count ? el('span', { class: 'chip bad' }, '실행예산 단가 초과 ' + d.over_count + '건 · +' + won(d.over_amount)) : null,
      d.reject_memo ? el('span', { class: 'chip bad' }, '반려: ' + d.reject_memo) : null),
    el('b', null, won(d.total_amount) + (d.vat ? ' · VAT ' + num(d.vat) : ''))));
  card.append(el('div', { class: 'ksub', style: 'margin-top:3px' }, [d.doc_date ? dlabel(d.doc_date) : '', d.doc_no, d.target_cat === 'sub' ? '외주비' : '자재비', '반영 ' + String(d.reflected_at || '').slice(0, 16).replace('T', ' ')].filter(Boolean).join(' · ')));
  if (items.length) card.append(el('div', { style: 'margin-top:6px' }, table(['품목', '규격', '수량 × 단가', '금액', '실행예산 단가'],
    items.map(it => el('tr', null, td(it.name), td(it.spec || '—'), td(num(it.qty) + ' × ' + num(it.price), 'n'), td(num(it.amount), 'n'),
      td(it.budget == null ? '—' : (it.over ? el('span', { class: 'chip bad' }, '초과 +' + num(it.price - it.budget) + ' · 예산 ' + num(it.budget)) : el('span', { class: 'chip ok' }, '예산 ' + num(it.budget))), 'n'))), null, [2, 3])));
  if (d.status === 'reflected' && !isExec()) {
    const memo = el('input', { placeholder: '반려 사유', style: 'width:160px;min-height:36px', 'aria-label': '문서 반려 사유' });
    card.append(el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { type: 'button', class: 'btn pri', 'data-act': 'approve-doc', onclick: async ev => {
        ev.target.disabled = true;
        const res = await setReceiptDocStatus(d, 'approved', '');
        if (!res.ok) flash(res.message, 'bad'); else flash('영수증 문서를 승인했습니다.');
        await reloadNow();
      } }, '승인'),
      el('div', { style: 'flex:1 1 200px' }, memo),
      el('button', { type: 'button', class: 'btn', 'data-act': 'reject-doc', onclick: async () => {
        const m = memo.value.trim();
        if (!m) { flash('반려 사유를 적어 주세요.', 'warn'); memo.focus(); return; }
        const res = await setReceiptDocStatus(d, 'rejected', m);
        if (!res.ok) flash(res.message, 'bad'); else flash('문서를 반려했습니다. 소장이 영수증 탭에서 고칩니다.', 'warn');
        await reloadNow();
      } }, '반려')));
  }
  return card;
}
