// 확인 탭 — 본사: 출역·작업일보 확인/확정/수정 요청 + 경비(영수증) 확인/반려
//            소장: 내 작성 현황 + 본사 수정 요청 확인
import { S } from '../state.js';
import { setDailyLogStatus, setReceiptStatus } from '../data.js';
import { el, col, stat, table, td, chips, dlabel, won, num, fg, flash, fmtTime } from '../util.js';
import { isHQ, mySites, siteName, siteById, memberByUserId, logWorkersOf, logEquipmentOf, receiptsOfLog, logTotals, siteCardData } from '../derive.js';
import { LOG_STATUS, EXP_CATS } from '../config.js';
import { signedFile } from './media.js';
import { siteCard } from './sitecard.js';
import { render, goInput, reloadNow } from '../shell.js';

export function viewCheck() {
  const wrap = col();
  const sites = mySites();
  if (S.csite && !sites.some(s => s.id === S.csite)) S.csite = '';
  const vis = new Set(S.csite ? [S.csite] : sites.map(s => s.id));
  const logs = S.data.dailyLogs.filter(l => vis.has(l.site_id)).slice().sort((a, b) => (a.log_date < b.log_date ? 1 : -1));
  const pending = logs.filter(l => l.status === 'entered');
  const returned = logs.filter(l => l.status === 'returned');
  const confirmed = logs.filter(l => l.status === 'confirmed');

  wrap.append(el('div', { class: 'row' },
    el('div', { style: 'flex:1 1 300px' },
      el('h1', { text: '확인' }),
      el('div', { class: 'sub', text: isHQ()
        ? '본사 경리 확인 화면입니다. 소장이 올린 출역·작업일보와 현장 경비(영수증)를 검토해 확정하거나 수정 요청·경비 반려를 보내세요. 확정된 작업일보는 소장이 다시 고칠 수 없습니다.'
        : '맡은 현장의 작성 현황입니다. 본사가 확정하거나 수정 요청한 결과를 볼 수 있고, 수정 요청이 오면 [출역·작업일보]에서 고쳐 다시 올립니다.' })),
    sites.length > 1 ? el('label', { class: 'f', style: 'flex:0 1 240px' }, '현장',
      el('select', { id: 'ck-site', onchange: e => { S.csite = e.target.value; render(); } },
        el('option', { value: '' }, '전체 현장'),
        sites.map(s => el('option', { value: s.id, selected: s.id === S.csite }, s.name)))) : null));

  wrap.append(el('div', { class: 'stats' },
    stat(isHQ() ? '확인 대기 작업일보' : '내가 올린 작업일보', pending.length + '건'),
    stat('수정 요청', returned.length + '건'),
    stat('확정', confirmed.length + '건'),
    stat('확인 대기 경비', S.data.receipts.filter(r => vis.has(r.site_id) && r.status === 'pending').length + '건')));

  // 현장 카드 — 본사: 현장별 현황(타임라인·계획/실적 공정률·대표 챙길 일) / 소장: 내 현장 현황
  {
    const live = sites.filter(s => s.status !== '준공' && vis.has(s.id));
    if (live.length) {
      wrap.append(el('div', { class: 'ceo-sec' },
        el('h2', null, isHQ() ? '현장별 현황' : '내 현장 현황'),
        el('span', { class: 'ksub' }, isHQ()
          ? '공사 기간·공정률(계획/실적)·이번 달 투입·대표 챙길 일을 현장 카드로 보여 줍니다.'
          : '공사 기간·공정률·대외 일정을 대표 화면과 같은 기준으로 보여 줍니다.')));
      wrap.append(el('div', { class: 'ceo-grid', id: 'site-cards' }, live.map(s => siteCard(siteCardData(s.id, s), !isHQ()))));
    }
  }

  if (isHQ()) {
    if (!pending.length) wrap.append(el('div', { class: 'card empty' }, '확인을 기다리는 출역·작업일보가 없습니다.'));
    for (const log of pending) wrap.append(logCard(log, true));
    if (returned.length) {
      wrap.append(el('h2', { text: '수정 요청 보낸 작업일보 (' + returned.length + '건) · 소장 재제출 대기', style: 'margin:10px 0 0' }));
      for (const log of returned) wrap.append(logCard(log, false));
    }
    if (confirmed.length) {
      wrap.append(el('h2', { text: '최근 확정 (' + confirmed.length + '건)', style: 'margin:10px 0 0' }));
      for (const log of confirmed.slice(0, 6)) wrap.append(logCard(log, false));
    }
  } else {
    if (returned.length) {
      wrap.append(el('section', { class: 'card' }, el('h2', { text: '본사 수정 요청 (' + returned.length + '건)' }),
        returned.map(log => el('div', { class: 'w' },
          el('div', { class: 'who' },
            el('div', { class: 'nm' }, siteName(log.site_id) + ' · ' + dlabel(log.log_date)),
            el('div', { class: 'jb', style: 'color:var(--bad);font-weight:700' }, '수정 요청: ' + (log.return_memo || '내용을 확인해 주세요.'))),
          el('button', { type: 'button', class: 'btn pri sm', onclick: () => goInput(log.site_id, log.log_date) }, '출역·작업일보에서 고치기')))));
    }
    wrap.append(el('section', { class: 'card flat' },
      el('div', { class: 'hd' }, el('h2', { style: 'margin:0' }, '내 작성 현황'),
        el('div', { class: 'sub' }, '최근 작업일보입니다. 확정된 날은 수정할 수 없고, 수정 요청이 온 날만 고쳐 다시 올릴 수 있습니다.')),
      logs.length ? table(['날짜', '현장', '상태', '출역·공수', '작업 내용'],
        logs.slice(0, 20).map(log => {
          const t = logTotals(log.id);
          return el('tr', null,
            td(dlabel(log.log_date)), td(siteName(log.site_id)),
            td(el('span', { class: 'pill ' + log.status }, LOG_STATUS[log.status] || log.status)),
            td(t.headcount + '명 · ' + fg(t.gongsu) + '공수'),
            td(log.is_off ? '휴무' : (log.work || '—')));
        })) : el('div', { class: 'empty' }, '아직 작성한 작업일보가 없습니다. [출역·작업일보] 탭에서 작성하세요.')));
  }
  return wrap;
}

function logCard(log, reviewable) {
  const site = siteById(log.site_id);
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
    el('div', { class: 'sub', style: 'margin-top:6px' }, log.is_off ? '휴무일' : (ws.length ? ws.map(w => w.name + (Number(w.work_qty) !== 1 ? '(' + fg(w.work_qty) + ')' : '')).join(', ') : '출역 인원 없음')),
    log.work || log.note ? el('div', { style: 'margin-top:6px;font-size:14.5px' },
      (log.work ? '작업: ' + log.work : '') + (log.weather ? ' (' + log.weather + ')' : '') + (log.note ? (log.work ? ' · ' : '') + '특이사항: ' + log.note : '')) : null);

  if (ws.length) {
    card.append(el('div', { style: 'margin-top:8px' }, table(
      ['성명', '직종', '소속', '구분', '공수', '일당', '금액'],
      ws.map(w => el('tr', null,
        td(w.name), td(w.job || '—'), td(w.org || '—'), td(w.pay_type),
        td(fg(w.work_qty), 'n'), td(num(w.wage), 'n'), td(num((Number(w.work_qty) || 0) * (Number(w.wage) || 0)), 'n'))),
      null, [4, 5, 6])));
  }
  if (es.length) {
    card.append(el('div', { style: 'margin-top:8px' }, table(
      ['장비', '업체', '금액', '작업내용 / 시간'],
      es.map(e => el('tr', null,
        td(e.name), td(e.vendor || '—'),
        td(e.monthly ? '월대' : won(e.amount), 'n'),
        td([e.work, e.time_text, e.memo].filter(Boolean).join(' · ') || '—'))))));
  }

  // 현장 경비 영수증
  if (rs.length) {
    const box = el('div', { style: 'margin-top:12px' });
    box.append(el('div', { class: 'sub', style: 'font-weight:800' },
      '현장 경비 ' + rs.length + '건 · ' + won(rs.reduce((s, r) => s + (Number(r.amount) || 0), 0))
      + (rs.filter(r => r.status === 'pending').length ? ' · 확인 대기 ' + rs.filter(r => r.status === 'pending').length + '건' : '')));
    rs.forEach((r, i) => {
      const st = r.status === 'ok' ? 'ok' : r.status === 'rej' ? 'bad' : 'warn';
      const label = r.status === 'ok' ? '경비 확정' : r.status === 'rej' ? '경비 반려' : '확인 대기';
      const memoInput = isHQ() && r.status === 'pending' ? el('input', { placeholder: '반려 사유', style: 'width:150px;min-height:36px', 'aria-label': (r.cat || '경비') + ' 반려 사유' }) : null;
      box.append(el('div', { class: 'w', style: 'padding:8px 0', 'data-receipt-id': r.id },
        el('div', { class: 'who' },
          el('div', { class: 'nm' }, r.cat + ' · ' + won(r.amount) + ' ', el('span', { class: 'chip ' + st }, label)),
          el('div', { class: 'jb' }, [r.pay, r.memo, r.spent_date ? dlabel(r.spent_date) : '', r.status === 'rej' && r.hq_memo ? '반려 사유: ' + r.hq_memo : ''].filter(Boolean).join(' · '))),
        el('div', { class: 'row', style: 'gap:8px;align-items:center' },
          r.receipt_path ? signedFile('receipts', r.receipt_path, r.receipt_name || '영수증', 56) : el('span', { class: 'chip warn' }, '영수증 없음'),
          isHQ() && r.status === 'pending' ? el('button', { type: 'button', class: 'btn sm pri', onclick: async ev => {
            ev.target.disabled = true;
            const res = await setReceiptStatus(r, 'ok', '');
            if (!res.ok) flash(res.message, 'bad'); else flash('경비 영수증을 확정했습니다.');
            await reloadNow();
          } }, '확인') : null,
          memoInput,
          isHQ() && r.status === 'pending' ? el('button', { type: 'button', class: 'btn sm bad', onclick: async () => {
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

  if (isHQ()) {
    if (reviewable) {
      const memo = el('input', { placeholder: '수정 요청 사유 (예: 김○○ 공수 확인)', value: S.memo[log.id] || '', oninput: e => { S.memo[log.id] = e.target.value; } });
      card.append(el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { type: 'button', class: 'btn pri', onclick: async ev => {
          ev.target.disabled = true;
          const res = await setDailyLogStatus(log, 'confirmed', '');
          if (!res.ok) flash(res.message, 'bad');
          else flash('작업일보를 확정했습니다. 이제 소장은 이 날을 수정할 수 없습니다.');
          delete S.memo[log.id];
          await reloadNow();
        } }, '확정'),
        el('div', { style: 'flex:1 1 220px' }, memo),
        el('button', { type: 'button', class: 'btn', onclick: async () => {
          const m = (S.memo[log.id] || '').trim();
          if (!m) { flash('수정 요청 사유를 적어 주세요.', 'warn'); memo.focus(); return; }
          const res = await setDailyLogStatus(log, 'returned', m);
          if (!res.ok) flash(res.message, 'bad'); else flash('소장에게 수정을 요청했습니다.', 'warn');
          delete S.memo[log.id];
          await reloadNow();
        } }, '수정 요청')));
    } else if (log.status === 'confirmed' && S.csite !== '__none__') {
      // 확정 해제(최근 확정 카드에서만 간단히)
      card.append(el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { type: 'button', class: 'btn sm', onclick: async () => {
          const res = await setDailyLogStatus(log, 'entered', '');
          if (!res.ok) flash(res.message, 'bad'); else flash('확정을 해제했습니다. 다시 확인 대기로 돌아갑니다.', 'warn');
          await reloadNow();
        } }, '확정 해제 (다시 검토)')));
    }
  } else if (log.status === 'returned') {
    card.append(el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { type: 'button', class: 'btn pri', onclick: () => goInput(log.site_id, log.log_date) }, '출역·작업일보에서 고치기')));
  }
  return card;
}
