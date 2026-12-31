// 데이터 액세스 — 모두 실제 Supabase Auth · PostgreSQL · Storage 를 사용합니다.
import { sb, errorText } from './client.js?v=20261231-7';
import { S, emptyData } from './state.js?v=20261231-7';
import { BUCKET } from './config.js?v=20261231-7';
import { safeFileName, today, nowStamp } from './util.js?v=20261231-7';

/* ===================== 로그인 · 회사 ===================== */

export async function fetchMemberships(userId) {
  const { data, error } = await sb.from('company_members')
    .select('id, company_id, user_id, role, name, phone, active')
    .eq('user_id', userId).eq('active', true)
    .order('created_at', { ascending: true });
  if (error) throw new Error(errorText(error));
  return data || [];
}

export async function fetchCompany(companyId) {
  const { data, error } = await sb.from('companies').select('*').eq('id', companyId).maybeSingle();
  if (error) throw new Error(errorText(error));
  return data;
}

export async function createCompany(fields) {
  const { data, error } = await sb.rpc('create_company', {
    p_name: fields.name,
    p_biz_no: fields.biz_no || null,
    p_ceo_name: fields.ceo_name || null,
    p_phone: fields.phone || null,
    p_address: fields.address || null,
    p_member_name: fields.member_name || null,
    p_member_phone: fields.member_phone || fields.phone || null,
  });
  if (error) return { ok: false, message: errorText(error) };
  return { ok: true, company: Array.isArray(data) ? data[0] : data };
}

/* ===================== 전체 데이터 로드 (RLS 적용) ===================== */

// 서버는 한 번에 정해진 줄 수(기본 1,000줄)까지만 보낸다. 전체 줄 수를 함께 받아 다 올 때까지 이어서 불러온다.
// 같은 시각에 저장된 줄이 페이지 사이에서 빠지거나 겹치지 않도록 고유 번호(key)를 두 번째 정렬 기준으로 쓴다.
const PAGE = 1000;
export async function fetchAllRows(table, cols, orderCol, ascending, client = sb, key = 'id') {
  const page = from => client.from(table).select(cols, { count: 'exact' })
    .order(orderCol, { ascending }).order(key, { ascending: true }).range(from, from + PAGE - 1);
  const rows = []; const seen = new Set();
  for (;;) {
    const { data, error, count } = await page(rows.length);
    if (error) {
      if (rows.length && (error.code === 'PGRST103' || /range not satisfiable/i.test(error.message || ''))) break; // 불러오는 사이 줄이 지워진 경우
      throw new Error(errorText(error));
    }
    let added = 0;
    for (const r of data || []) if (!seen.has(r[key])) { seen.add(r[key]); rows.push(r); added++; }
    if (!added || count == null || rows.length >= count) break;
  }
  return rows;
}

export async function loadAll() {
  const list = [
    ['sites', 'sites', '*', 'created_at', true],
    ['members', 'company_members', 'id, company_id, user_id, role, name, phone, active, created_at', 'created_at', true],
    ['siteManagers', 'site_managers', '*', 'created_at', true],
    ['workers', 'workers', '*', 'created_at', true],
    ['equipment', 'equipment', '*', 'created_at', true],
    ['dailyLogs', 'daily_logs', '*', 'log_date', false],
    ['logWorkers', 'daily_log_workers', '*', 'created_at', true],
    ['logEquipment', 'daily_log_equipment', '*', 'created_at', true],
    ['receipts', 'expense_receipts', '*', 'created_at', true],
    ['safetyItems', 'safety_items', '*', 'created_at', false],
    ['laborContracts', 'labor_contracts', '*', 'signed_at', false],
    // v2.1 — 실행예산·단가표(본사·대표만 읽힘: 소장은 RLS 로 0건) · 영수증 문서 · 현장 사진
    ['budgets', 'site_budgets', '*', 'created_at', true],
    ['budgetItems', 'budget_items', '*', 'created_at', true],
    ['receiptDocs', 'receipt_docs', '*', 'created_at', true],
    ['sitePhotos', 'site_photos', '*', 'created_at', true],
  ];
  const next = emptyData();
  const [priv, epriv, , , ...res] = await Promise.all([
    fetchAllRows('worker_private', 'worker_id, birth, phone, addr, bank, acct, holder', 'created_at', true, sb, 'worker_id'),
    fetchAllRows('equipment_private', 'equipment_id, ceo, vphone, account, op_phone, op_birth', 'created_at', true, sb, 'equipment_id'),
    loadSubs(next),
    loadCosts(next),
    ...list.map(([, table, cols, by, asc]) => fetchAllRows(table, cols, by, asc)),
  ]);
  list.forEach(([key], i) => { next[key] = res[i]; });
  // v=20261230-6 — 과거분 예외(미작성 경고 제외) 표. 아직 마이그레이션 전(표 없음)이어도 앱이 멈추지 않게 빈 배열로 시작한다.
  try { next.laborExemptions = await fetchAllRows('labor_contract_exemptions', '*', 'created_at', true); }
  catch (e) { next.laborExemptions = []; }
  applyFinance(next);
  // 근로자 개인정보도 따로 있다. 소장은 자기 현장에 소속되거나 출역한 근로자 것만 받는다.
  const privs = new Map(priv.map(({ worker_id, ...p }) => [worker_id, p]));
  const none = { birth: null, phone: null, addr: null, bank: null, acct: null, holder: null };
  for (const w of next.workers) Object.assign(w, privs.get(w.id) || none);
  // 장비 업체 계좌·운전원 연락처도 같은 방식이다.
  const eprivs = new Map(epriv.map(({ equipment_id, ...p }) => [equipment_id, p]));
  const enone = { ceo: null, vphone: null, account: null, op_phone: null, op_birth: null };
  for (const q of next.equipment) Object.assign(q, eprivs.get(q.id) || enone);
  S.data = next;
  S.ready = true;
  return next;
}

/* ===================== 거래처 · 외주 계약 ===================== */

// 본사·대표는 계약 자료 전체, 소장은 담당 현장의 업체별 계약금액·지급액만 받는다. 저장 뒤에는 이 부분만 다시 불러온다.
export async function loadSubs(target = S.data) {
  if (S.membership && S.membership.role === 'manager') {
    const { data, error } = await sb.rpc('my_sub_summary');
    if (error) throw new Error(errorText(error));
    target.subSum = data || [];
    await loadMgrBoard(target);   // v=20261231-4 — 현장소장 기성·외주·추가공사 보드 (함수 미적용이어도 앱은 멈추지 않는다)
    return;
  }
  const list = [['vendors', 'vendors'], ['subs', 'sub_contracts'], ['subChanges', 'sub_changes'], ['subClaims', 'sub_claims'], ['subPays', 'sub_payments'], ['subFiles', 'sub_files']];
  const res = await Promise.all(list.map(([, t]) => fetchAllRows(t, '*', 'created_at', true)));
  list.forEach(([key], i) => { target[key] = res[i]; });
}

/* ===================== 현장 원가 ===================== */

// 도급금액·이월은 본사·대표만 읽을 수 있는 표(site_finance)에 따로 있다. 소장에게는 본사가 "보이기"로 정한 현장의 숫자만 서버가 계산해서 보낸다.
export async function loadCosts(target = S.data) {
  const rentals = fetchAllRows('equipment_rentals', '*', 'created_at', true);
  if (S.membership && S.membership.role === 'manager') {
    const [r, o, f] = await Promise.all([rentals, sb.rpc('my_site_outlook'), sb.rpc('my_refunds')]);
    if (o.error || f.error) throw new Error(errorText(o.error || f.error));
    target.rentals = r; target.outlook = o.data || []; target.refunds = f.data || [];
  } else {
    const list = [['materials', 'materials'], ['extraWorks', 'extra_works'], ['costPays', 'cost_payments'], ['costDues', 'cost_dues']];
    const [r, fin, ...res] = await Promise.all([rentals, fetchAllRows('site_finance', '*', 'created_at', true, sb, 'site_id'), ...list.map(([, t]) => fetchAllRows(t, '*', 'created_at', true))]);
    target.rentals = r; target.finance = fin;
    list.forEach(([key], i) => { target[key] = res[i]; });
  }
}
// 현장마다 도급금액(amount)·이월(carry)·보이기(show_pl)·소장용 숫자(outlook)를 붙인다.
export function applyFinance(target = S.data) {
  const F = new Map((target.finance || []).map(f => [f.site_id, f])), O = new Map((target.outlook || []).map(o => [o.site_id, o]));
  const n = v => Number(v) || 0;
  for (const s of target.sites) {
    const f = F.get(s.id), o = O.get(s.id), c = f || o;
    s.amount = f ? n(f.amount) : 0;
    s.show_pl = !!(f && f.show_pl);
    s.carry = c ? { lab: n(c.carry_lab), eq: n(c.carry_eq), ex: n(c.carry_ex), mat: n(c.carry_mat), until: c.carry_until || '' } : null;
    s.outlook = o ? { rev: n(o.rev), cost: n(o.cost), outLeft: n(o.out_left) } : null;
  }
}

export async function updateFinance(siteId, patch) {
  const { data, error } = await sb.from('site_finance').update(patch).eq('site_id', siteId).select('site_id');
  if (error) return { ok: false, message: '저장하지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 저장하지 못했습니다.' };
  return { ok: true };
}

const rpcRun = async (name, args, fail) => { const { data, error } = await sb.rpc(name, args); return error ? { ok: false, message: fail + errorText(error) } : { ok: true, id: data }; };
export const createMaterial = row => rpcRun('create_material', { p: row }, '자재비를 저장하지 못했습니다: ');
export const setCostDue = (site, key, due) => rpcRun('set_cost_due', { p_site: site, p_key: key, p_due: due }, '결제 예정일을 저장하지 못했습니다: ');
// 지급 처리: 화면에 보이던 금액(before)과 서버가 다르면 서버가 멈춘다 (두 번 지급 방지)
export const recordPayment = p => rpcRun('record_cost_payment', { p_site: p.site, p_kind: p.kind, p_month: p.month || null, p_vendor: p.vendor || null, p_ref: p.ref || null, p_amount: p.amount, p_paid_before: p.before || 0, p_on: today() }, '지급 처리하지 못했습니다: ');

const subError = (error, table) => (error.code === '23505' && table === 'vendors' ? '같은 상호나 사업자번호로 이미 등록된 거래처가 있습니다.' : errorText(error));

export async function insertRow(table, row) {
  const { data, error } = await sb.from(table).insert(row).select('id');
  if (error) return { ok: false, message: '저장하지 못했습니다: ' + subError(error, table) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 저장하지 못했습니다.' };
  return { ok: true, id: data[0].id };
}

export async function updateRow(table, id, patch) {
  const { data, error } = await sb.from(table).update(patch).eq('id', id).select('id');
  if (error) return { ok: false, message: '저장하지 못했습니다: ' + subError(error, table) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 저장하지 못했습니다.' };
  return { ok: true };
}

// 계약서 원본을 비공개 sub-contracts 버킷 {company_id}/{site_id}/{contract_id}/ 에 새 파일로 보관한다.
export async function uploadSubFile(contract, file) {
  const path = `${contract.company_id}/${contract.site_id}/${contract.id}/${Date.now()}_${safeFileName(file.name)}`;
  const up = await sb.storage.from(BUCKET.subs).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (up.error) return { ok: false, message: '계약서 파일을 올리지 못했습니다: ' + errorText(up.error) };
  const res = await insertRow('sub_files', { contract_id: contract.id, path, name: file.name });
  if (!res.ok) await removeObjects(BUCKET.subs, [path]);
  return res;
}

// 외주 계약 등록. 명부에 없는 업체는 서버가 함께 등록한다. 계약은 저장됐는데 파일만 실패하면 saved 로 알린다.
export async function createSubContract(row, file) {
  const { data, error } = await sb.rpc('create_sub_contract', { p: row });
  if (error) return { ok: false, message: '외주 계약을 저장하지 못했습니다: ' + errorText(error) };
  if (file) {
    const up = await uploadSubFile({ id: data, company_id: row.company_id, site_id: row.site_id }, file);
    if (!up.ok) return { ok: false, saved: true, message: '계약은 저장했지만 계약서 파일은 빠졌습니다. 계약을 열어 다시 올려 주세요. (' + up.message + ')' };
  }
  return { ok: true, id: data };
}

export async function addSubChange(contractId, before, after, on, reason) {
  const { error } = await sb.rpc('add_sub_change', { p_contract: contractId, p_before: before, p_after: after, p_on: on, p_reason: reason });
  return error ? { ok: false, message: '변경계약을 저장하지 못했습니다: ' + errorText(error) } : { ok: true };
}

/* ===================== 근로자 · 장비 등록 ===================== */

// 명부(workers)와 개인정보(worker_private)를 서버에서 한 번에 저장한다.
export async function createWorker(payload) {
  const { data, error } = await sb.rpc('create_worker', { p: payload });
  if (error) return { ok: false, message: errorText(error) };
  return { ok: true, id: data };
}

export async function createEquipment(payload) {
  const { data, error } = await sb.rpc('create_equipment', { p: payload });
  if (error) return { ok: false, message: errorText(error) };
  return { ok: true, id: data };
}

/* ===================== Storage ===================== */

export async function getSignedUrl(bucket, path) {
  if (!path) return '';
  const key = bucket + ':' + path;
  const hit = S.signed.get(key);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
  if (error || !data) throw new Error(errorText(error, '미리보기 주소를 만들지 못했습니다.'));
  S.signed.set(key, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

export async function removeObjects(bucket, paths) {
  const list = (paths || []).filter(Boolean);
  if (!list.length) return;
  try { await sb.storage.from(bucket).remove(list); } catch (e) { /* 정리 실패는 무시 */ }
  for (const p of list) S.signed.delete(bucket + ':' + p);
}

/* ===================== 출역·작업일보 ===================== */

export async function saveDailyLog({ siteId, date, draft, existingLog, companyId, actorName, wp, prog }) {
  const uid = S.user.id;
  const base = {
    company_id: companyId,
    site_id: siteId,
    log_date: date,
    is_off: !!draft.is_off,
    weather: draft.weather || null,
    work: (draft.work || '').trim() || null,
    note: (draft.note || '').trim() || null,
    // 공정률 1단계: 공종별 진척(wp)과 비중 가중 합계(prog). 입력이 없으면 기존 값 유지
    wp: wp !== undefined ? wp : (existingLog && existingLog.wp ? existingLog.wp : null),
    prog: prog !== undefined ? prog : (existingLog && existingLog.prog != null ? existingLog.prog : null),
    status: 'entered',
    return_memo: null,
  };
  let logId;
  if (existingLog) {
    if (existingLog.status === 'confirmed') return { ok: false, blocked: true, message: '본사가 확정한 작업일보는 수정할 수 없습니다.' };
    const act = existingLog.status === 'returned' ? '수정 저장(재제출)' : '수정 저장';
    const hist = [...(existingLog.history || []), { at: nowStamp(), who: actorName, act }].slice(-19);
    const { data, error } = await sb.from('daily_logs')
      .update({ ...base, history: hist, submitted_by: uid, submitted_at: new Date().toISOString() })
      .eq('id', existingLog.id).select('id');
    if (error) return { ok: false, message: errorText(error) };
    if (!data || !data.length) return { ok: false, blocked: true, message: '권한이 없거나 이미 확정된 작업일보라서 수정되지 않았습니다.' };
    logId = data[0].id;
  } else {
    const hist = [{ at: nowStamp(), who: actorName, act: draft.is_off ? '휴무 저장' : '입력' }];
    const { data, error } = await sb.from('daily_logs')
      .insert({ ...base, history: hist, submitted_by: uid, submitted_at: new Date().toISOString() })
      .select('id');
    if (error) return { ok: false, message: errorText(error) };
    if (!data || !data.length) return { ok: false, blocked: true, message: '작업일보를 저장할 권한이 없습니다.' };
    logId = data[0].id;
  }

  // 자식 라인은 '지우고 다시 넣기' — 확정된 일보에서는 RLS(can_edit_log)가 둘 다 막는다.
  const delW = await sb.from('daily_log_workers').delete().eq('log_id', logId);
  if (delW.error) return { ok: false, logId, message: '출역 명세를 정리하지 못했습니다: ' + errorText(delW.error) };
  const delE = await sb.from('daily_log_equipment').delete().eq('log_id', logId);
  if (delE.error) return { ok: false, logId, message: '장비 명세를 정리하지 못했습니다: ' + errorText(delE.error) };

  const wrows = (draft.workers || []).map(w => ({
    log_id: logId,
    worker_id: w.worker_id || null,
    name: w.name,
    job: w.job || null,
    org: w.org || null,
    pay_type: w.pay_type || '직영',
    work_qty: Number(w.work_qty) || 0,
    is_overtime: !!w.is_overtime,
    is_night: !!w.is_night,
    is_manual: !!w.is_manual,
    wage: Math.max(0, Math.round(Number(w.wage) || 0)),
    base_wage: Math.max(0, Math.round(Number(w.base_wage) || 0)),
    fee_rate: Number(w.fee_rate) || 0,
    // v2.1 — 명부 기본 직종은 그대로 두고 당일 직종·일당만 예외 적용 (근로기준법 §17②)
    base_job: w.base_job || w.job || null,
    wage_reason: (w.wage_reason || '').trim() || null,
    is_wage_override: !!w.is_wage_override,
  }));
  if (wrows.length) {
    const { error } = await sb.from('daily_log_workers').insert(wrows);
    if (error) return { ok: false, logId, message: '출역 명세를 저장하지 못했습니다: ' + errorText(error) };
  }

  const erows = (draft.equipment || []).map(e => ({
    log_id: logId,
    equipment_id: e.equipment_id || null,
    name: e.name,
    kind: e.kind || null,
    reg_no: e.reg_no || null,
    vendor: e.vendor || null,
    monthly: !!e.monthly,
    amount: e.monthly ? 0 : Math.max(0, Math.round(Number(e.amount) || 0)),
    base_amount: Math.max(0, Math.round(Number(e.base_amount) || 0)),
    work: e.work || null,
    time_text: e.time_text || null,
    memo: e.memo || null,
    basis: e.basis || (e.monthly ? 'month' : 'day'),
    is_exception: !!e.is_exception,
  }));
  if (erows.length) {
    const { error } = await sb.from('daily_log_equipment').insert(erows);
    if (error) return { ok: false, logId, message: '장비 명세를 저장하지 못했습니다: ' + errorText(error) };
  }
  return { ok: true, logId };
}

export async function setDailyLogStatus(log, status, memo) {
  const act = status === 'confirmed' ? '확정' : status === 'returned' ? ('수정 요청' + (memo ? ': ' + memo : '')) : '확정 해제';
  const hist = [...(log.history || []), { at: nowStamp(), who: '본사', act }].slice(-19);
  const payload = {
    status,
    return_memo: status === 'returned' ? (memo || '내용을 확인해 주세요.') : null,
    history: hist,
  };
  if (status !== 'entered') { payload.reviewed_by = S.user.id; payload.reviewed_at = new Date().toISOString(); }
  const { data, error } = await sb.from('daily_logs').update(payload).eq('id', log.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 상태를 바꾸지 못했습니다. (본사만 확정·수정 요청할 수 있습니다)' };
  return { ok: true };
}

/* ===================== 현장 경비 영수증 (Storage receipts) ===================== */

export async function uploadReceiptAndInsert({ companyId, siteId, logId, date, cat, amount, pay, memo, file }) {
  const path = `${companyId}/${siteId}/${date}/${Date.now()}_${safeFileName(file.name)}`;
  const up = await sb.storage.from(BUCKET.receipts).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (up.error) return { ok: false, message: '영수증 파일 업로드에 실패했습니다: ' + errorText(up.error) };
  const { data, error } = await sb.from('expense_receipts').insert({
    company_id: companyId,
    site_id: siteId,
    daily_log_id: logId,
    spent_date: date,
    cat,
    amount: Math.max(1, Math.round(amount)),
    pay,
    memo: memo || null,
    receipt_path: path,
    receipt_name: file.name,
    status: 'pending',
  }).select('id');
  if (error) { await removeObjects(BUCKET.receipts, [path]); return { ok: false, message: '경비를 저장하지 못했습니다: ' + errorText(error) }; }
  return { ok: true, id: data && data[0] && data[0].id, path };
}

export async function setReceiptStatus(receipt, status, memo) {
  const { data, error } = await sb.from('expense_receipts').update({
    status,
    hq_memo: memo ? memo : (status === 'rej' ? '영수증을 확인해 주세요.' : null),
    reviewed_by: S.user.id,
    reviewed_at: new Date().toISOString(),
  }).eq('id', receipt.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 경비 상태를 바꾸지 못했습니다.' };
  return { ok: true };
}

export async function deleteReceipt(receipt) {
  const { data, error } = await sb.from('expense_receipts').delete().eq('id', receipt.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 경비를 지우지 못했습니다.' };
  await removeObjects(BUCKET.receipts, [receipt.receipt_path]);
  return { ok: true };
}

/* ===================== 안전관리비 (Storage safety-docs) ===================== */

export async function insertSafetyItem({ companyId, siteId, spentDate, cat, name, vendor, amount, memo, files, requiredKeys }) {
  const uploaded = [];
  const docs = {};
  for (const k of requiredKeys) {
    const f = files && files[k];
    if (!f) continue;
    const path = `${companyId}/${siteId}/${Date.now()}_${k}_${safeFileName(f.name)}`;
    const up = await sb.storage.from(BUCKET.safety).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
    if (up.error) {
      await removeObjects(BUCKET.safety, uploaded);
      return { ok: false, message: '증빙 파일 업로드에 실패했습니다(' + k + '): ' + errorText(up.error) };
    }
    uploaded.push(path);
    docs[k] = { file: f.name, path, at: today() };
  }
  const missing = requiredKeys.filter(k => !docs[k]);
  const { data, error } = await sb.from('safety_items').insert({
    company_id: companyId,
    site_id: siteId,
    spent_date: spentDate || today(),
    cat,
    name: name.trim(),
    vendor: (vendor || '').trim() || null,
    amount: Math.max(1, Math.round(amount)),
    memo: (memo || '').trim() || null,
    docs,
    status: 'miss', // 'ok'(확인)는 본사가 [증빙 확인]을 눌러야만 된다
  }).select('id');
  if (error) { await removeObjects(BUCKET.safety, uploaded); return { ok: false, message: '안전관리비 내역을 저장하지 못했습니다: ' + errorText(error) }; }
  return { ok: true, id: data && data[0] && data[0].id, missing };
}

export async function setSafetyStatus(item, status) {
  const { data, error } = await sb.from('safety_items').update({ status }).eq('id', item.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 상태를 바꾸지 못했습니다.' };
  return { ok: true };
}

export async function deleteSafetyItem(item) {
  const { data, error } = await sb.from('safety_items').delete().eq('id', item.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 지우지 못했습니다.' };
  const paths = Object.values(item.docs || {}).map(d => d && d.path).filter(Boolean);
  await removeObjects(BUCKET.safety, paths);
  return { ok: true };
}

/* ===================== 일용근로자 근로계약서 (labor_contracts · Storage signatures) ===================== */

// 서명 이미지(PNG data URL)를 비공개 signatures 버킷 {company_id}/{site_id}/ 파일로 저장 (서명할 때마다 새 파일)
export async function uploadSignature(companyId, siteId, workerId, month, dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${companyId}/${siteId}/contract_${workerId || 'w'}_${month}_${Date.now()}.png`;
  const up = await sb.storage.from(BUCKET.signatures).upload(path, blob, { contentType: 'image/png', upsert: false });
  if (up.error) return { ok: false, message: errorText(up.error) };
  return { ok: true, path };
}

// 근로계약서 저장(서명) — 같은 (회사·근로자·월·현장) 계약이 이미 있으면 덮어쓰지 않고 멈춘다
export async function saveLaborContract(payload, sigDataUrl) {
  const up = await uploadSignature(payload.company_id, payload.site_id, payload.worker_id, payload.contract_month, sigDataUrl);
  if (!up.ok) return { ok: false, message: '서명 이미지를 저장하지 못했습니다: ' + up.message };
  const row = { ...payload, signature_path: up.path };
  const { data, error } = await sb.from('labor_contracts')
    .insert(row)
    .select('id');
  if (error) await removeObjects(BUCKET.signatures, [up.path]);
  if (error && error.code === '23505') return { ok: false, message: '이 근로자는 이 현장·이 달의 계약서에 이미 서명했습니다. 목록의 [보기]에서 확인해 주세요.' };
  if (error) return { ok: false, message: '근로계약서를 저장하지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 근로계약서를 저장하지 못했습니다.' };
  // 실제 서명이 저장됐으면 같은 (근로자·현장·월)의 과거분 예외 표시는 정리한다 (표가 아직 없으면 무시)
  try { await sb.from('labor_contract_exemptions').delete().eq('worker_id', payload.worker_id).eq('site_id', payload.site_id).eq('contract_month', payload.contract_month); } catch (e) { /* */ }
  return { ok: true, id: data[0].id, path: up.path };
}

/* ===================== v2.1 — 현장 사진 · 영수증 문서 · 실행예산 · 공정률 · 단가 변경 확인 ===================== */

// 일보 현장 사진 → 비공개 site-photos 버킷 {company_id}/{site_id}/{log_date}/… + site_photos 기록(사진대지 원천)
// v=20261230-6: 사진 1장 = site_photos 1행 (한 일보에 최대 15행까지 같은 log_id 로 보관). 경로에는 고유값을 넣어 같은 이름 사진도 겹치지 않게 한다.
export async function uploadSitePhoto({ companyId, siteId, date, file, caption, logId, idx }) {
  const uniq = Date.now() + '_' + (idx != null ? String(idx).padStart(2, '0') : '0') + '_' + Math.random().toString(36).slice(2, 6);
  const path = `${companyId}/${siteId}/${date}/${uniq}_${safeFileName(file.name)}`;
  const up = await sb.storage.from(BUCKET.sitePhotos).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (up.error) return { ok: false, message: '현장 사진을 올리지 못했습니다: ' + errorText(up.error) };
  const { data, error } = await sb.from('site_photos').insert({
    company_id: companyId, site_id: siteId, log_id: logId || null, log_date: date,
    photo_path: path, photo_name: file.name, caption: caption || null, role: 'daily',
  }).select('id');
  if (error) { await removeObjects(BUCKET.sitePhotos, [path]); return { ok: false, message: '사진 기록을 저장하지 못했습니다: ' + errorText(error) }; }
  return { ok: true, id: data && data[0] && data[0].id, path };
}

// 기존 일보 사진의 한 줄 메모(캡션) 수정
export async function updateSitePhotoCaption(id, caption) {
  const { data, error } = await sb.from('site_photos').update({ caption: caption || null }).eq('id', id).select('id');
  if (error) return { ok: false, message: '사진 메모를 저장하지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 사진 메모를 저장하지 못했습니다.' };
  return { ok: true };
}

// 일보 사진 삭제 (site_photos 행 + 비공개 버킷 파일)
export async function deleteSitePhoto(photo) {
  const { data, error } = await sb.from('site_photos').delete().eq('id', photo.id).select('id');
  if (error) return { ok: false, message: '사진을 지우지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 사진을 지우지 못했습니다.' };
  if (photo.photo_path || photo.path) await removeObjects(BUCKET.sitePhotos, [photo.photo_path || photo.path]);
  return { ok: true };
}

// 영수증·거래명세서·계약서 사진 → 비공개 receipts 버킷 {company_id}/{site_id}/docs/…
export async function uploadDocPhoto({ companyId, siteId, file }) {
  const path = `${companyId}/${siteId}/docs/${Date.now()}_${safeFileName(file.name)}`;
  const up = await sb.storage.from(BUCKET.receipts).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (up.error) return { ok: false, message: '문서 사진을 올리지 못했습니다: ' + errorText(up.error) };
  return { ok: true, path };
}

// 영수증 문서 초안 저장 (status 는 항상 'review' — 사용자가 눈으로 확인한 뒤에만 [실행예산에 반영])
export async function insertReceiptDoc(row) {
  const { data, error } = await sb.from('receipt_docs').insert({ ...row, status: 'review' }).select('id');
  if (error) return { ok: false, message: '문서를 저장하지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 저장하지 못했습니다.' };
  return { ok: true, id: data[0].id };
}

export async function updateReceiptDoc(id, patch) {
  const { data, error } = await sb.from('receipt_docs').update(patch).eq('id', id).select('id');
  if (error) return { ok: false, message: '문서를 고치지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 고치지 못했습니다.' };
  return { ok: true };
}

export async function deleteReceiptDoc(doc) {
  const { data, error } = await sb.from('receipt_docs').delete().eq('id', doc.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 지우지 못했습니다.' };
  if (doc.photo_path) await removeObjects(BUCKET.receipts, [doc.photo_path]);
  return { ok: true };
}

// [실행예산에 반영] — 서버 RPC 가 문서 1건을 자재비(materials) 또는 외주비(외주 계약 + 확정 기성)로 만든다 (두 번 반영 금지)
export async function reflectReceiptDoc(doc) {
  const { data, error } = await sb.rpc('reflect_receipt_doc', { p_doc: doc.id });
  if (error) return { ok: false, message: '실행예산에 반영하지 못했습니다: ' + errorText(error) };
  return { ok: true, result: data };
}

// 본사 확인 (확인 탭) — 승인 / 반려
export async function setReceiptDocStatus(doc, status, memo) {
  const { data, error } = await sb.from('receipt_docs')
    .update({ status, reject_memo: status === 'rejected' ? (memo || '내용을 확인해 주세요.') : null, reviewed_by: S.user.id, reviewed_at: new Date().toISOString() })
    .eq('id', doc.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 상태를 바꾸지 못했습니다.' };
  return { ok: true };
}

// 실행예산 5분류 저장 (본사) — site_budgets (site_id, cat) upsert
export async function saveSiteBudgets(siteId, companyId, rows) {
  const { data, error } = await sb.from('site_budgets')
    .upsert(rows.map(r => ({ company_id: companyId, site_id: siteId, cat: r.cat, name: r.name, budget: Math.max(0, Math.round(Number(r.budget) || 0)) })), { onConflict: 'site_id,cat' })
    .select('id');
  if (error) return { ok: false, message: '실행예산을 저장하지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 저장하지 못했습니다. (본사만)' };
  return { ok: true };
}

export async function insertBudgetItem(row) {
  const { data, error } = await sb.from('budget_items').insert(row).select('id');
  if (error) return { ok: false, message: error.code === '23505' ? '같은 품목·규격이 이미 있습니다.' : '단가표에 넣지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 저장하지 못했습니다.' };
  return { ok: true, id: data[0].id };
}

export async function deleteBudgetItem(item) {
  const { error } = await sb.from('budget_items').delete().eq('id', item.id);
  if (error) return { ok: false, message: errorText(error) };
  return { ok: true };
}

// 이번 달 누계 공정률 · 전월 누계 (기성청구 기준) — sites (본사만)
export async function saveSiteProgress(siteId, progress, prevProgress) {
  const { data, error } = await sb.from('sites')
    .update({ progress, prev_progress: prevProgress, progress_at: new Date().toISOString() })
    .eq('id', siteId).select('id');
  if (error) return { ok: false, message: '공정률을 저장하지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 저장하지 못했습니다. (본사만)' };
  return { ok: true };
}

// 당일 단가 변경 확인서·임금명세서 교부 완료 처리 (일보 라인 1명)
export async function serveWageConfirm(logId, workerKey, workerId) {
  let q = sb.from('daily_log_workers').update({ confirm_served_at: new Date().toISOString(), confirm_served_by: S.user.id }).eq('log_id', logId);
  q = workerId ? q.eq('worker_id', workerId) : q.eq('name', workerKey);
  const { data, error } = await q.select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 교부 기록을 저장하지 못했습니다.' };
  return { ok: true };
}

// 근로자 사본 교부 기록 (교부 방식 · 교부 일시 — 근로기준법 §17② 교부 의무)
export async function setContractDelivery(contract, method) {
  const { data, error } = await sb.from('labor_contracts')
    .update({ delivery: method, delivery_at: new Date().toISOString() })
    .eq('id', contract.id).select('id');
  if (error) return { ok: false, message: errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 교부 기록을 저장하지 못했습니다.' };
  return { ok: true };
}

/* ===================== v=20261230-6 — 과거분 예외(미작성 경고 제외) =====================
   · 과거 종료분의 미작성 건을 '서명 완료'와 절대 섞지 않고 별도 상태로 저장한다. (표: labor_contract_exemptions)
   · 서명본(labor_contracts)에는 어떤 필드도 추가하지 않는다 — 허위 서명본이 생기지 않는다. */
const isMissingRelation = err => {
  const msg = String((err && (err.message || err.details || err.hint)) || '');
  const code = String((err && err.code) || '');
  return code === '42P01' || code === 'PGRST205' || /relation .* does not exist|Could not find the table|schema cache/i.test(msg);
};

export async function markLegacyExempt({ companyId, siteId, workerId, workerName, month, reason, actorName }) {
  const row = {
    company_id: companyId, site_id: siteId, worker_id: workerId || null, worker_name: workerName || null,
    contract_month: month, reason: (reason || '').trim() || '과거 종료분 — 서면 계약서 미확인',
    marked_by: S.user && S.user.id, marked_by_name: actorName || null,
  };
  const { data, error } = await sb.from('labor_contract_exemptions').insert(row).select('id');
  if (error) {
    if (isMissingRelation(error)) return { ok: false, needMigration: true, message: '과거분 예외 저장 표(labor_contract_exemptions)가 아직 없습니다. 마이그레이션 SQL(work/gongmuon_transfer/sql/20261230-6_legacy_exempt.sql)을 Supabase에 적용한 뒤 다시 시도해 주세요.' };
    if (error.code === '23505') return { ok: false, message: '이미 과거분 예외로 처리된 건입니다.', duplicate: true };
    return { ok: false, message: '과거분 예외를 저장하지 못했습니다: ' + errorText(error) };
  }
  if (!data || !data.length) return { ok: false, message: '권한이 없어 과거분 예외를 저장하지 못했습니다. (본사·현장소장만 가능)' };
  return { ok: true, id: data[0].id };
}

export async function clearLegacyExempt({ workerId, siteId, month }) {
  let removed = 0;
  // ① 과거분 예외 표의 행
  const ex = await sb.from('labor_contract_exemptions').delete().eq('worker_id', workerId).eq('site_id', siteId).eq('contract_month', month).select('id');
  if (ex.error && !isMissingRelation(ex.error)) return { ok: false, message: '과거분 예외를 해제하지 못했습니다: ' + errorText(ex.error) };
  removed += (ex.data || []).length;
  // ② 하위호환 — labor_contracts 행에 legacy_exempt 표시가 있는 경우(서명 없는 예외 행만) 정리
  const flagged = (S.data.laborContracts || []).filter(c => c.worker_id === workerId && c.site_id === siteId && c.contract_month === month && (c.status === 'legacy_exempt' || c.exception_reason));
  for (const c of flagged) {
    const del = await sb.from('labor_contracts').delete().eq('id', c.id).select('id');
    if (del.error) return { ok: false, message: '과거분 예외를 해제하지 못했습니다: ' + errorText(del.error) };
    removed += (del.data || []).length;
  }
  if (!removed) return { ok: false, message: '해제할 과거분 예외가 없거나 권한이 없습니다.' };
  return { ok: true };
}

/* ===================== v=20261231-4 — 현장소장 기성·외주·추가공사 보드 (RPC 초안: sql/20261230-8_mgr_bill.sql) ===================== */

// 소장은 RLS 로 sub_* · extra_works · site_budgets · site_finance 를 직접 못 읽는다 → 담당 현장 것만 서버(RPC)가 내려준다.
// 함수가 아직 없어도(null·오류) 앱이 멈추지 않게 삼키고 S.data.board = null 로 둔다.
export async function loadMgrBoard(target = S.data) {
  if (!(S.membership && S.membership.role === 'manager')) return;
  try {
    const { data, error } = await sb.rpc('my_bill_board');
    target.board = (!error && data && typeof data === 'object') ? data : null;
  } catch (e) { target.board = null; }
}

export async function mgrClaimCreate({ contractId, claimedOn, req }) {
  const { data, error } = await sb.rpc('mgr_claim_create', { p_contract: contractId, p_claimed_on: claimedOn || today(), p_req: req });
  if (error) return { ok: false, message: '기성 청구를 접수하지 못했습니다: ' + errorText(error) };
  return { ok: true, id: data };
}

export async function mgrClaimSubmit({ claimId, review, memo }) {
  const { error } = await sb.rpc('mgr_claim_submit', { p_claim: claimId, p_review: review, p_memo: memo || null });
  if (error) return { ok: false, message: '검토 결과를 본사로 상신하지 못했습니다: ' + errorText(error) };
  return { ok: true };
}

export async function mgrExtraCreate(p) {
  const { data, error } = await sb.rpc('mgr_extra_create', { p });
  if (error) return { ok: false, message: '추가공사·설계변경을 등록하지 못했습니다: ' + errorText(error) };
  return { ok: true, id: data };
}

// 추가공사·설계변경 첨부(현장 사진 · 도면/지시서) → 비공개 extra-works 버킷 {company_id}/{site_id}/...
export async function uploadExtraFile({ companyId, siteId, kind, file }) {
  const path = `${companyId}/${siteId}/${Date.now()}_${kind}_${safeFileName(file.name)}`;
  const up = await sb.storage.from(BUCKET.extra).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (up.error) return { ok: false, message: '첨부 파일을 올리지 못했습니다: ' + errorText(up.error) };
  return { ok: true, path };
}

/* ===================== v=20261231-4 — v4.18 표준계약서 전자서명·배포 · 신규 컬럼 없을 때 폴백 =====================
   · labor_contracts 새 컬럼: terms(근로조건 jsonb) · owner_sig_path · sig_at · dist(배포 이력)
   · equipment_rentals 새 컬럼: lease_terms · lessee_sig_path · lessor_sig_path · sig_at · dist
   · 아직 SQL(sync_v418.sql)을 적용하지 않아 컬럼이 없으면(42703/PGRST204) 기존 컬럼(JSONB) 안에 접어 넣어 저장한다. */
export const isMissingColumnErr = err => {
  const code = String((err && err.code) || '');
  const msg = String((err && (err.message || err.details || err.hint)) || '');
  return code === '42703' || code === 'PGRST204' || /column .* does not exist|Could not find the '.*' column/i.test(msg);
};

export async function uploadSigPng(companyId, siteId, key, month, dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${companyId}/${siteId}/contract_${key}_${month}_${Date.now()}.png`;
  const up = await sb.storage.from(BUCKET.signatures).upload(path, blob, { contentType: 'image/png', upsert: false });
  if (up.error) return { ok: false, message: errorText(up.error) };
  return { ok: true, path };
}

// 근로계약서 등록(서명 전) — 서명 이미지는 선택. 새 컬럼(terms 등) 시도 후 없으면 기존 JSONB 에 접어 넣는다.
export async function insertLaborContractV2(payload, extras = {}, sigDataUrl = null) {
  let sigPath = payload.signature_path || null;
  if (sigDataUrl) {
    const up = await uploadSigPng(payload.company_id, payload.site_id, payload.worker_id || 'w', payload.contract_month, sigDataUrl);
    if (!up.ok) return { ok: false, message: '서명 이미지를 저장하지 못했습니다: ' + up.message };
    sigPath = up.path;
  }
  const base = { ...payload, signature_path: sigPath };
  const ex = { terms: extras.terms || null, owner_sig_path: extras.owner_sig_path || null, sig_at: extras.sig_at || null, dist: extras.dist || null };
  const tryInsert = row => sb.from('labor_contracts').insert(row).select('id');
  let res = await tryInsert({ ...base, ...(ex.terms ? { terms: ex.terms } : {}), ...(ex.owner_sig_path ? { owner_sig_path: ex.owner_sig_path } : {}), ...(ex.sig_at ? { sig_at: ex.sig_at } : {}), ...(ex.dist ? { dist: ex.dist } : {}) });
  if (res.error && isMissingColumnErr(res.error)) {
    const wb = { ...(base.wage_breakdown || {}), ...(ex.terms ? { terms: ex.terms } : {}), ...(ex.sig_at ? { sig_at: ex.sig_at } : {}), ...(ex.dist ? { dist: ex.dist } : {}) };
    const emp = { ...(base.employer || {}), ...(ex.owner_sig_path ? { owner_sig_path: ex.owner_sig_path } : {}) };
    res = await tryInsert({ ...base, wage_breakdown: wb, employer: emp });
  }
  if (res.error && res.error.code === '23505') return { ok: false, message: '이 근로자는 이 현장·이 달의 계약서가 이미 있습니다. 목록의 [계약서보기]에서 확인해 주세요.' };
  if (res.error) return { ok: false, message: '근로계약서를 저장하지 못했습니다: ' + errorText(res.error) };
  if (!res.data || !res.data.length) return { ok: false, message: '권한이 없어 근로계약서를 저장하지 못했습니다.' };
  try { await sb.from('labor_contract_exemptions').delete().eq('worker_id', payload.worker_id).eq('site_id', payload.site_id).eq('contract_month', payload.contract_month); } catch (e) { /* */ }
  return { ok: true, id: res.data[0].id, path: sigPath };
}

// 근로계약서 수정(서명·배포·근로조건) — 새 컬럼 시도 후 없으면 기존 JSONB 로 폴백
export async function updateLaborContractV2(contract, patch = {}, extras = {}) {
  const base = { ...patch };
  const ex = { terms: extras.terms, owner_sig_path: extras.owner_sig_path, sig_at: extras.sig_at, dist: extras.dist };
  const row = { ...base };
  if (ex.terms !== undefined) row.terms = ex.terms;
  if (ex.owner_sig_path !== undefined) row.owner_sig_path = ex.owner_sig_path;
  if (ex.sig_at !== undefined) row.sig_at = ex.sig_at;
  if (ex.dist !== undefined) row.dist = ex.dist;
  const run = p => sb.from('labor_contracts').update(p).eq('id', contract.id).select('id');
  let res = await run(row);
  if (res.error && isMissingColumnErr(res.error)) {
    const wb = { ...(contract.wage_breakdown || {}), ...(base.wage_breakdown || {}) };
    const emp = { ...(contract.employer || {}), ...(base.employer || {}) };
    if (ex.terms !== undefined) wb.terms = ex.terms;
    if (ex.sig_at !== undefined) wb.sig_at = ex.sig_at;
    if (ex.dist !== undefined) wb.dist = ex.dist;
    if (ex.owner_sig_path !== undefined) emp.owner_sig_path = ex.owner_sig_path;
    const p2 = { ...base, wage_breakdown: wb, employer: emp };
    delete p2.terms; delete p2.owner_sig_path; delete p2.sig_at; delete p2.dist;
    res = await run(p2);
  }
  if (res.error) return { ok: false, message: errorText(res.error) };
  if (!res.data || !res.data.length) return { ok: false, message: '권한이 없어 계약서를 저장하지 못했습니다.' };
  return { ok: true };
}

// 장비 임대차계약 전자서명·조건·배포 — equipment_rentals 행에 저장 (새 컬럼 없으면 { saved:false, missing:true })
export async function updateRentalLease(rentalId, row) {
  let res = await sb.from('equipment_rentals').update(row).eq('id', rentalId).select('id');
  if (res.error && isMissingColumnErr(res.error)) return { ok: false, missing: true, message: errorText(res.error) };
  if (res.error) return { ok: false, message: errorText(res.error) };
  if (!res.data || !res.data.length) return { ok: false, message: '권한이 없어 장비계약을 저장하지 못했습니다.' };
  return { ok: true };
}

/* v=20261231-4 — 안전관리비 증빙 누락 보완: 빠진 증빙 파일만 더 올려 docs 를 합친다 */
export async function addSafetyDocs(item, files) {
  const uploaded = []; const docs = { ...(item.docs || {}) };
  for (const [k, f] of Object.entries(files || {})) {
    if (!f) continue;
    const path = `${item.company_id}/${item.site_id}/${Date.now()}_${k}_${safeFileName(f.name)}`;
    const up = await sb.storage.from(BUCKET.safety).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
    if (up.error) { await removeObjects(BUCKET.safety, uploaded); return { ok: false, message: '증빙 파일 업로드에 실패했습니다(' + k + '): ' + errorText(up.error) }; }
    uploaded.push(path); docs[k] = { file: f.name, path, at: today() };
  }
  const { data, error } = await sb.from('safety_items').update({ docs }).eq('id', item.id).select('id');
  if (error) { await removeObjects(BUCKET.safety, uploaded); return { ok: false, message: '증빙을 저장하지 못했습니다: ' + errorText(error) }; }
  if (!data || !data.length) return { ok: false, message: '권한이 없어 증빙을 저장하지 못했습니다.' };
  return { ok: true };
}
