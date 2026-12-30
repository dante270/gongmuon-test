// 확인 탭 (v2.1) — 본사: 대표 요약(손실 방어 지표) + 2단 승인(일보 확정 · 영수증 문서 승인 · 당일 단가 변경 확인)
//                         소장: 내 작성 현황 + 본사 수정 요청
import { S } from '../state.js?v=20261230-6';
import { setDailyLogStatus, setReceiptDocStatus, setReceiptStatus } from '../data.js?v=20261230-6';
import { el, col, stat, table, td, chips, dlabel, dshort, today, won, num, fg, flash, fmtTime } from '../util.js?v=20261230-6';
import { isHQ, isExec, mySites, siteName, siteById, memberByUserId, logWorkersOf, logEquipmentOf, receiptsOfLog, logTotals, safeMissing, safeUsedAmount, safetyManaged, siteLaborRoster, signedContractOf, isLegacyExempt } from '../derive.js?v=20261230-6';
import { LOG_STATUS, RECEIPT_STATUS } from '../config.js?v=20261230-6';
import { signedFile } from './media.js?v=20261230-6';
import { render, goInput, reloadNow, setTab } from '../shell.js?v=20261230-6';

export function viewCheck() {
  const ro = isExec();   // 대표 · 보기 전용 — 확인·확정·수정 요청·승인·반려 버튼을 숨긴다
  const hqView = isHQ() || ro;
  const wrap = col();
  const sites = mySites();
  if (S.csite && !sites.some(s => s.id === S.csite)) S.csite = '';
  const vis = new Set(S.csite ? [S.csite] : sites.map(s => s.id));
  const logs = S.data.dailyLogs.filter(l => vis.has(l.site_id)).slice().sort((a, b) => (a.log_date < b.log_date ? 1 : -1));
  const pending = logs.filter(l => l.status === 'entered');
  const returned = logs.filter(l => l.status === 'returned');
  const confirmed = logs.filter(l => l.status === 'confirmed');
  const docsAll = S.data.receiptDocs.filter(d => vis.has(d.site_id));
  const docsWait = docsAll.filter(d => d.status === 'reflected');
  const overrides = S.data.logWorkers.filter(w => w.is_wage_override && Number(w.work_qty) > 0 && S.data.dailyLogs.some(l => l.id === w.log_id && vis.has(l.site_id)));
  const wageWait = overrides.filter(w => !w.confirm_served_at);
  const thisMonth = today().slice(0, 7);
  const confirmedMonth = confirmed.filter(l => String(l.log_date).startsWith(thisMonth)).length;

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 100%; min-width:0' },
      el('h1', { text: '확인' }),
      el('div', { class: 'sub', text: ro
        ? '대표 보기 전용 — 소장이 올린 일보와 영수증 문서의 확인·확정 현황을 열람합니다. 확정·수정 요청·승인·반려는 본사 [확인·마감]에서 합니다.'
        : isHQ()
          ? '본사 경리 확인 화면입니다. 소장이 현장 사진과 함께 올린 일보와 영수증 문서를 검토해 확정·승인하거나 수정 요청·반려를 보냅니다. 확정된 일보는 소장이 다시 고칠 수 없습니다.'
          : '맡은 현장의 작성 현황입니다. 본사가 확정하거나 수정 요청한 결과를 볼 수 있고, 수정 요청이 오면 [일보] 탭에서 고쳐 다시 올립니다.' })),
    sites.length > 1 ? el('label', { class: 'f', style: 'flex:0 1 680px; max-width:100%' }, '현장',
      el('select', { id: 'ck-site', onchange: e => { S.csite = e.target.value; render(); } },
        el('option', { value: '' }, '전체 현장'),
        sites.map(s => el('option', { value: s.id, selected: s.id === S.csite }, s.name)))) : null));

  if (hqView) {
    /* ---------- 대표 요약 · 손실 방어 지표 (실제 데이터) ---------- */
    const missingItems = S.data.safetyItems.filter(x => vis.has(x.site_id) && safeMissing(x).length && safetyManaged(siteById(x.site_id)));
    const cutRisk = missingItems.reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const overDocs = docsAll.filter(d => d.status !== 'rejected' && Number(d.over_count) > 0);
    const overAmt = overDocs.reduce((s, d) => s + (Number(d.over_amount) || 0), 0);
    wrap.append(el('section', { class: 'card', id: 'ceo-summary' },
      el('div', { class: 'row between' }, el('h2', { style: 'margin:0' }, '대표 요약 — 공무온을 써야 하는 이유 (손실 방어 3)'), el('span', { class: 'chip ok' }, '안 쓰면 손해 · 쓰면 이득')),
      el('div', { class: 'ceo-mini csum3', style: 'margin-top:8px' },
        el('div', null, el('span', null, '정산 컷트 방어'), el('b', { id: 'def-cut' }, won(cutRisk)), el('em', null, missingItems.length ? '안전관리비 증빙 누락 ' + missingItems.length + '건 → ' + won(cutRisk) + ' 컷트 위험' : '안전관리비 증빙 누락 0건 — 컷트 위험 없음')),
        el('div', null, el('span', null, '실행예산 누수 차단'), el('b', { id: 'def-leak' }, '+' + won(overAmt)), el('em', null, overDocs.length ? '실행예산 단가 초과 ' + overDocs.length + '건 — 당일 경고로 차단' : '단가 초과 문서 없음')),
        el('div', null, el('span', null, '공무직원 대체 절감 (기준)'), el('b', null, '3,401,000원/월'), el('em', null, '월 350만 원 → Standard 9.9만 원 (97.2% 절감)'))),
      el('ul', { class: 'ceo-iss', style: 'margin-top:8px' },
        el('li', { class: cutRisk ? 'bad' : 'good' }, cutRisk ? '안전관리비 증빙 누락 ' + missingItems.length + '건 — 그대로 제출하면 정산 컷트 위험 ' + won(cutRisk) + '. 서류 탭에서 보완하세요.' : '안전관리비 증빙 누락 없음 — 지금 제출해도 정산 컷트 위험이 없습니다.'),
        el('li', { class: overAmt ? 'bad' : 'good' }, overAmt ? '실행예산 단가 초과 ' + overDocs.length + '건 · +' + won(overAmt) + ' — 반영 전 확인·승인이 필요합니다.' : '실행예산 단가 초과 문서가 없습니다.'),
        el('li', { class: 'good' }, '누락·초과를 당일 막고, 개인별 출역 원장·근로계약·임금명세서·신고기한을 자동으로 이어 줍니다.'))));

    wrap.append(el('div', { class: 'stats' },
      stat('확인 대기', (pending.length + docsWait.length + wageWait.length) + '건'),
      stat('이번 달 확정', confirmedMonth + '건'),
      stat('예산 단가 초과 승인 대기', docsWait.filter(d => Number(d.over_count) > 0).length + '건'),
      stat('당일 단가 변경 확인', wageWait.length + '건')));

    /* ---------- 이달 근로계약서(§17) 현황 — (근로자 × 현장 × 월) 기준. 과거분 예외는 미서명 경고에서 제외하고 '예외 N건'으로 따로 표시 ---------- */
    let ckTarget = 0, ckSigned = 0, ckExempt = 0;
    for (const sid of [...vis]) {
      const r = siteLaborRoster(sid, thisMonth);
      ckTarget += r.length;
      for (const w of r) { if (signedContractOf(w.id, sid, thisMonth)) ckSigned++; else if (isLegacyExempt(w.id, sid, thisMonth)) ckExempt++; }
    }
    const ckUnsigned = Math.max(0, ckTarget - ckSigned - ckExempt);
    wrap.append(el('div', { class: 'note ' + (ckUnsigned ? 'warn' : 'ok'), id: 'ck-contract-note', style: 'display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center' },
      el('b', null, '이달 근로계약서(§17) — '),
      el('span', { id: 'ck-contract-sum' }, '대상 ' + ckTarget + '명 · 서명 ' + ckSigned + '명 · 미서명 ' + ckUnsigned + '명' + (ckExempt ? ' · 과거분 예외 ' + ckExempt + '건 (미작성 경고 제외)' : '')),
      ro ? null : el('button', { type: 'button', class: 'btn sm', id: 'ck-contract-go', onclick: () => { S.labor.month = thisMonth; S.labor.site = ''; setTab('contracts', 'labor'); } }, '근로계약서 관리')));

    /* ---------- 확인 대기 일보 ---------- */
    if (!pending.length) wrap.append(el('div', { class: 'card empty' }, '확인을 기다리는 일보가 없습니다.'));
    for (const log of pending) wrap.append(logCard(log, true));
    if (returned.length) {
      wrap.append(el('h2', { text: '수정 요청 보낸 일보 (' + returned.length + '건) · 소장 재제출 대기', style: 'margin:10px 0 0' }));
      for (const log of returned) wrap.append(logCard(log, false));
    }

    /* ---------- 영수증 문서 승인 대기 (반영 후) ---------- */
    if (docsWait.length) {
      wrap.append(el('h2', { text: '영수증·계약서 실행예산 반영 승인 (' + docsWait.length + '건)', style: 'margin:10px 0 0' }));
      for (const d of docsWait) wrap.append(docCard(d));
    }
    const docsDone = docsAll.filter(d => d.status === 'approved' || d.status === 'rejected').slice(0, 5);
    if (docsDone.length) {
      wrap.append(el('h2', { text: '최근 처리한 문서 (' + docsDone.length + '건)', style: 'margin:10px 0 0' }));
      for (const d of docsDone) wrap.append(docCard(d));
    }

    if (confirmed.length) {
      wrap.append(el('h2', { text: '최근 확정 (' + confirmed.length + '건)', style: 'margin:10px 0 0' }));
      for (const log of confirmed.slice(0, 4)) wrap.append(logCard(log, false));
    }

    /* ---------- 관리 화면 링크 ---------- */
    wrap.append(el('section', { class: 'card', id: 'ck-links' },
      el('h2', null, '관리 화면'),
      el('div', { class: 'row', style: 'gap:8px;align-items:center' },
        el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('contracts') }, '계약 (현장·노무·장비·외주)'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => { S.sheet.bill = 'sub'; setTab('bill'); } }, ro ? '기성·외주·추가공사' : '기성·외주·추가공사 (지급 처리)'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('safety') }, '안전관리비'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('docs', 'ledger') }, '경리 내보내기'),
        ro ? null : el('button', { type: 'button', class: 'btn sm', onclick: () => setTab('ceo') }, '대표 경영 현황 미리보기'))));
  } else {
    /* ---------- 소장: 내 작성 현황 ---------- */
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
  }
  return wrap;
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
    el('div', { class: 'sub', style: 'margin-top:6px' }, log.is_off ? '휴무일' : (ws.length ? ws.map(w => w.name + (Number(w.work_qty) !== 1 ? '(' + fg(w.work_qty) + ')' : '')).join(', ') : '출역 인원 없음')));
  if (log.work || log.note) {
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
        td(fg(w.work_qty), 'n'), td(num(w.wage), 'n'), td(num((Number(w.work_qty) || 0) * (Number(w.wage) || 0)), 'n'))),
      null, [5, 6, 7])));
    if (ws.some(w => w.min_wage_ok === false)) card.append(el('div', { class: 'note bad', style: 'margin-top:6px' }, '최저임금 미달 라인이 있습니다 — 저장 전에 확인하세요.'));
  }
  if (es.length) {
    card.append(el('div', { style: 'margin-top:8px' }, table(
      ['장비', '업체', '기본단가', '오늘 금액', '구분'],
      es.map(e => el('tr', null, td(e.name), td(e.vendor || '—'), td(e.monthly ? '월대' : num(e.base_amount), 'n'),
        td(e.monthly ? '월대' : won(e.amount), 'n'), td(e.is_exception ? el('span', { class: 'chip warn' }, '예외 ' + (Number(e.amount) - Number(e.base_amount) > 0 ? '+' : '−') + num(Math.abs(Number(e.amount) - Number(e.base_amount)))) : el('span', { class: 'chip ok' }, '기본 단가')))))));
  }

  // 현장 경비 영수증 (식대·소모품)
  if (rs.length) {
    const box = el('div', { style: 'margin-top:12px' });
    box.append(el('div', { class: 'sub', style: 'font-weight:800' },
      '현장 경비 ' + rs.length + '건 · ' + won(rs.reduce((s, r) => s + (Number(r.amount) || 0), 0))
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
