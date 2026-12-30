// 현장 카드 (대표 요약 · 현장소장 '내 현장 현황' 공용)
//   타임라인 차트(착공·오늘·준공) + 공정률(계획 S커브 / 실적) + 오늘 출역·이번 달 투입·대표 챙길 일
//   2026-12-21 공개 시제품(dante270/gongmuon) aa0d804·6806f3c 이식. 소장 카드의 투입은 노무비·장비비·경비만(자재비·외주비는 본사 화면).
import { el, today, dayDiff, dshort, ymd, fg } from '../util.js?v=20261230-4';
import { man, planPct, wbsOf, siteWho, siteWhoPh, logTotals, sitePeriod, siteDone, siteKind, safetyManaged } from '../derive.js?v=20261230-4';
import { goInput } from '../shell.js?v=20261230-4';

// 공사 기간 타임라인: 착공 ● ── 현재 ── ● 준공 (연도 눈금·D-day) — 준공 완료 현장은 지연 경고 없이 마감 표시
export function tlBlock(s) {
  const t = today();
  if (!s.start_date || !s.end_date || s.end_date <= s.start_date) return null;
  const pp = sitePeriod(s);
  const all = dayDiff(s.start_date, s.end_date), done = dayDiff(s.start_date, t);
  const x = pp.done ? 100 : Math.max(0, Math.min(100, done / all * 100)), r = dayDiff(t, s.end_date);
  const ticks = [];
  {
    let d = new Date(+s.start_date.slice(0, 4), +s.start_date.slice(5, 7) - 1, 1);
    for (let i = 0; i < 60; i++, d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const k = ymd(d);
      if (k >= s.end_date) break;
      ticks.push([dayDiff(s.start_date, k) / all * 100, d.getMonth() === 0 ? String(d.getFullYear()) : '']);
    }
  }
  const nowTxt = pp.done ? ('준공 완료' + (pp.doneDate ? ' (' + pp.doneDate + ')' : '')) : done < 0 ? '착공 D-' + (-done) : r < 0 ? '준공일 ' + (-r) + '일 지남' : '오늘 ' + dshort(t).slice(5);
  const cls = pp.done ? 'done' : done < 0 ? 'pre' : r < 0 ? 'over' : r <= 30 ? 'near' : '';
  return el('div', { class: 'tl ' + cls, role: 'img', 'aria-label': '공사 기간 ' + dshort(s.start_date) + '부터 ' + dshort(s.end_date) + '까지, ' + nowTxt },
    el('div', { class: 'tl-track' },
      ticks.map(([p, y]) => el('span', { class: 'tl-tick' + (y ? ' y' : ''), style: 'left:' + p.toFixed(2) + '%' }, y ? el('em', null, y) : null)),
      el('i', { class: 'tl-fill', style: 'width:' + x.toFixed(1) + '%' }),
      el('span', { class: 'tl-dot s' }), el('span', { class: 'tl-dot e' }),
      el('span', { class: 'tl-now' + (x < 14 ? ' l' : x > 86 ? ' r' : ''), style: 'left:' + x.toFixed(1) + '%' }, el('b', null, nowTxt))),
    el('div', { class: 'tl-lab' },
      el('div', null, el('span', null, '착공'), el('b', null, dshort(s.start_date))),
      el('div', { class: 'c' }, el('span', null, '경과'), el('b', null, pp.done ? Math.round(all) + '일 / ' + Math.round(all) + '일' : Math.max(0, Math.min(done, all)) + '일 / ' + all + '일')),
      el('div', { class: 'r' }, el('span', null, '준공'), el('b', null, pp.done ? (pp.doneDate || dshort(s.end_date)) : dshort(s.end_date) + (r >= 0 && done >= 0 ? ' · D-' + r : '')))));
}

// 공정률: 계획(표준 S커브) vs 실적(공종 비중 가중 합계) + 판정 칩
export function pgBlock(s, elp, pr) {
  const t = today();
  const pl = planPct(s, t), gap = pr ? Math.round(pl - pr.p) : null;
  const st = !pr ? ['warn', '공정률 체크 필요'] : gap >= 10 ? ['bad', gap + '%p 지연'] : gap >= 5 ? ['warn', gap + '%p 늦음'] : gap <= -5 ? ['ok', (-gap) + '%p 앞섬'] : ['ok', '계획대로 진행'];
  const wl = wbsOf(s), now = pr && pr.wp ? wl.filter(x => (+pr.wp[x.n] || 0) > 0 && (+pr.wp[x.n] || 0) < 100).map(x => x.n + ' ' + pr.wp[x.n] + '%') : [];
  return el('div', { class: 'pg2' },
    el('div', { class: 'pg-row' }, el('span', { class: 'pg-l' }, '계획'), el('div', { class: 'pg-t' }, el('i', { class: 'pg-f tm', style: 'width:' + pl.toFixed(1) + '%' })), el('b', { class: 'pg-v' }, Math.round(pl) + '%')),
    el('div', { class: 'pg-row' }, el('span', { class: 'pg-l' }, '실적'), el('div', { class: 'pg-t' }, pr ? el('i', { class: 'pg-f ' + st[0], style: 'width:' + Math.min(100, pr.p) + '%' }) : el('em', null, '소장 체크 전')), el('b', { class: 'pg-v' + (pr ? '' : ' na') }, pr ? pr.p + '%' : '미입력')),
    el('div', { class: 'pg-foot' },
      el('span', null, '기간 ' + Math.round(elp) + '% 경과' + (now.length ? ' · 진행 중: ' + now.join(', ') : '') + (pr ? ' · ' + dshort(pr.date) + ' 체크' : '')),
      el('span', { class: 'chip ' + st[0] }, st[1])));
}

function todayHeadcount(c) {
  if (c.s.status !== '진행' || siteDone(c.s)) return '—';
  if (!c.a) return '미입력';
  if (c.a.is_off) return '휴무';
  return logTotals(c.a.id).headcount + '명';
}

// c: siteCardData(sid, s) 결과. mgr=true 이면 현장소장용(담당 소장 표시 생략 + 작업일보·공정률 버튼)
export function siteCard(c, mgr) {
  const t = today();
  const firstMgr = mgr ? null : (siteWho(c.sid) || '');
  const pp = sitePeriod(c.s);
  const dueTxt = pp.done ? (pp.doneDate || '준공 완료') : c.s.end_date ? (dayDiff(t, c.s.end_date) >= 0 ? 'D-' + dayDiff(t, c.s.end_date) : (-dayDiff(t, c.s.end_date)) + '일 지남') : '—';
  return el('section', { class: 'ceo-card ' + c.sig[0], id: 'cc-' + c.sid, 'data-site-id': c.sid },
    el('div', { class: 'row between', style: 'align-items:flex-start;gap:8px' },
      el('div', null, el('b', { class: 'ceo-nm' }, c.s.name),
        mgr ? null : el('div', { class: 'ceo-who' },
          el('span', { class: 'av' }, (firstMgr || '?').slice(0, 1)),
          el('b', null, siteWho(c.sid)),
          siteWhoPh(c.sid) ? el('span', { class: 'ph' }, siteWhoPh(c.sid)) : null),
        el('div', { class: 'ksub' }, (pp.done ? '준공 완료' : c.s.status) + (c.s.owner ? ' · 건축주 ' + c.s.owner : '')),
        el('div', { class: 'row', style: 'gap:4px;align-items:center;margin-top:4px' },
          el('span', { class: 'chip' + (siteKind(c.s) === '관급' ? ' or' : '') }, siteKind(c.s)),
          safetyManaged(c.s) ? null : el('span', { class: 'chip' }, '안전관리비 미적용'),
          el('span', { class: 'ddchip ' + pp.cls }, pp.badge))),
      el('span', { class: 'sig ' + c.sig[0] }, el('i'), c.sig[1])),
    el('div', { class: 'ceo-mini' },
      el('div', null, el('span', null, '오늘 출역'), el('b', null, todayHeadcount(c))),
      el('div', null, el('span', null, mgr ? '이번 달 직영 투입' : '이번 달 투입'), el('b', null, man(c.mc.tot))),
      el('div', null, el('span', null, pp.done ? '준공 완료' : '준공 예정'), el('b', null, dueTxt))),
    tlBlock(c.s),
    c.el != null ? pgBlock(c.s, c.el, c.pr) : null,
    c.iss.length
      ? el('ul', { class: 'ceo-iss' }, c.iss.slice(0, 4).map(x => el('li', { class: x[0] }, x[1])), c.iss.length > 4 ? el('li', null, '외 ' + (c.iss.length - 4) + '건') : null)
      : el('div', { class: 'ksub' }, '준공·대외 관련 특이사항 없음'),
    mgr
      ? el('div', { class: 'ceo-ops row', style: 'gap:8px;align-items:center' },
        el('button', { type: 'button', class: 'btn sm pri', onclick: () => goInput(c.sid, today()) }, c.a ? '오늘 작업일보 보기' : '오늘 작업일보 쓰기'),
        el('button', { type: 'button', class: 'btn sm', onclick: () => { goInput(c.sid, today()); setTimeout(() => { const x = document.querySelector('.wp-g'); if (x) x.closest('section').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); } }, '공정률 체크'),
        el('span', { class: 'ksub' }, '처리할 실무 ' + c.ops + '건'))
      : el('div', { class: 'ceo-ops' }, '실무 처리 중 ' + c.ops + '건 (공무·소장 담당)'));
}
