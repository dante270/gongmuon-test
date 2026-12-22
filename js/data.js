// 데이터 액세스 — 모두 실제 Supabase Auth · PostgreSQL · Storage 를 사용합니다.
import { sb, errorText } from './client.js';
import { S, emptyData } from './state.js';
import { BUCKET } from './config.js';
import { safeFileName, today, nowStamp } from './util.js';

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

export async function loadAll() {
  const qs = [
    sb.from('sites').select('*').order('created_at', { ascending: true }),
    sb.from('company_members').select('id, company_id, user_id, role, name, phone, active, created_at').order('created_at', { ascending: true }),
    sb.from('site_managers').select('*').order('created_at', { ascending: true }),
    sb.from('workers').select('*').order('created_at', { ascending: true }),
    sb.from('equipment').select('*').order('created_at', { ascending: true }),
    sb.from('daily_logs').select('*').order('log_date', { ascending: false }),
    sb.from('daily_log_workers').select('*').order('created_at', { ascending: true }),
    sb.from('daily_log_equipment').select('*').order('created_at', { ascending: true }),
    sb.from('expense_receipts').select('*').order('created_at', { ascending: true }),
    sb.from('safety_items').select('*').order('created_at', { ascending: false }),
    sb.from('labor_contracts').select('*').order('signed_at', { ascending: false }),
  ];
  const res = await Promise.all(qs);
  const keys = ['sites', 'members', 'siteManagers', 'workers', 'equipment', 'dailyLogs', 'logWorkers', 'logEquipment', 'receipts', 'safetyItems', 'laborContracts'];
  const next = emptyData();
  for (let i = 0; i < res.length; i++) {
    if (res[i].error) throw new Error(errorText(res[i].error));
    next[keys[i]] = res[i].data || [];
  }
  S.data = next;
  S.ready = true;
  return next;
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
    hq_memo: status === 'rej' ? (memo || '영수증을 확인해 주세요.') : null,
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
  const status = missing.length ? 'miss' : 'ok';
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
    status,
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

// 서명 이미지(PNG data URL)를 비공개 signatures 버킷 {company_id}/{site_id}/ 파일로 저장 (재서명 시 덮어쓰기)
export async function uploadSignature(companyId, siteId, workerId, month, dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${companyId}/${siteId}/contract_${workerId || 'w'}_${month}.png`;
  const up = await sb.storage.from(BUCKET.signatures).upload(path, blob, { contentType: 'image/png', upsert: true });
  if (up.error) return { ok: false, message: errorText(up.error) };
  return { ok: true, path };
}

// 근로계약서 저장(서명) — 같은 (회사·근로자·월·현장) 계약이 있으면 갱신(upsert)
export async function saveLaborContract(payload, sigDataUrl) {
  const up = await uploadSignature(payload.company_id, payload.site_id, payload.worker_id, payload.contract_month, sigDataUrl);
  if (!up.ok) return { ok: false, message: '서명 이미지를 저장하지 못했습니다: ' + up.message };
  const row = { ...payload, signature_path: up.path };
  const { data, error } = await sb.from('labor_contracts')
    .upsert(row, { onConflict: 'company_id,worker_id,contract_month,site_id' })
    .select('id');
  if (error) return { ok: false, message: '근로계약서를 저장하지 못했습니다: ' + errorText(error) };
  if (!data || !data.length) return { ok: false, message: '권한이 없어 근로계약서를 저장하지 못했습니다.' };
  return { ok: true, id: data[0].id, path: up.path };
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
