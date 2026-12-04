// Mavriyat.uz — API client

const TOKEN_KEY = 'mv_token';

function getToken() {
    return localStorage.getItem(TOKEN_KEY);
}

function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem('mv_currentUser', JSON.stringify(user));
}

function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem('mv_currentUser');
}

async function apiFetch(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    // Yangilanish ogohlantirishi (js/update-check.js): sahifa versiyasi serverga
    // yuboriladi; CRM yangilangan bo'lsa, eski sahifadan o'zgarish yuborilmaydi
    // (kirish/chiqish so'rovlaridan tashqari).
    const clientVersion = typeof window.crmClientVersion === 'function' ? window.crmClientVersion() : '';
    if (clientVersion) headers['X-Client-Version'] = clientVersion;
    const method = String(options.method || 'GET').toUpperCase();
    if (method !== 'GET' && !String(path).startsWith('/api/auth/')
        && typeof window.isCrmOutdated === 'function' && window.isCrmOutdated()) {
        const outdatedErr = new Error("CRM yangilandi — o'zgarishni saqlash uchun sahifani yangilang.");
        outdatedErr.status = 409;
        outdatedErr.code = 'CLIENT_OUTDATED';
        throw outdatedErr;
    }

    const timeoutMs = options.timeout || 15000;
    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), timeoutMs);

    const { responseType, timeout: _timeout, ...fetchOptions } = options;
    let res;
    try {
        res = await fetch(path, { ...fetchOptions, headers, signal: controller.signal });
    } catch (e) {
        clearTimeout(timer);
        window.MavrStates?.fromApi(0);
        if (e.name === 'AbortError') throw new Error('So\'rov vaqti tugadi. Internet aloqasini tekshiring.');
        throw e;
    }
    // Sarlavhalar keldi — tana uchun alohida (uzunroq) muddat: sekin internetda katta javob uzilib,
    // osilib qolmasin (avval tana o'qilishi hech qachon to'xtatilmasdi).
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), Math.max(timeoutMs, 60000));

    if (res.ok && responseType === 'blob') { try { return await res.blob(); } finally { clearTimeout(timer); } }
    if (res.status === 204) { clearTimeout(timer); return null; }
    let data = {};
    let text = '';
    try { text = await res.text(); }
    catch (e) {
        clearTimeout(timer);
        // Javob tanasi chala keldi (aloqa uzildi / vaqt tugadi). Avval bu jimgina {} bo'lib qaytardi —
        // lidlar uchun «ma'lumot buzilgan» xatosi va bo'sh ekranlar shundan edi.
        if (res.ok) { const err = new Error("Serverdan javob to'liq kelmadi"); err.code = 'BAD_BODY'; throw err; }
    }
    clearTimeout(timer);
    if (text) {
        try { data = JSON.parse(text); }
        catch {
            if (res.ok && /json/i.test(res.headers.get('Content-Type') || '')) {
                const err = new Error("Serverdan javob to'liq kelmadi"); err.code = 'BAD_BODY'; throw err;
            }
            data = {};
        }
    }
    if (!res.ok) {
        if (res.status === 423 && ['BOT_LINK_REQUIRED', 'BOT_CHATS_REQUIRED'].includes(data.error) && typeof window.showBotLock === 'function') {
            window.showBotLock(data);
        }
        // Kommunal qulfi (serverda ham): qulf ekranini darhol ko'rsatamiz
        if (res.status === 423 && data.error === 'KOMMUNAL_LOCKED' && window.V2Ops?.checkLock) window.V2Ops.checkLock();
        if (res.status === 409 && data.code === 'CLIENT_OUTDATED' && typeof window.markCrmOutdated === 'function') {
            window.markCrmOutdated();
        }
        window.MavrStates?.fromApi(res.status, data, data.error);
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        if (data.code) err.code = data.code;
        if (data.code === 'PHONE_MATCH_REVIEW' && Array.isArray(data.matches)) err.matches = data.matches;
        throw err;
    }
    return data;
}

async function apiUploadAvatar(dataUrl) {
    return apiFetch('/api/auth/avatar', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
        timeout: 30000
    });
}

async function apiUploadAvatarForUser(userLogin, dataUrl) {
    return apiFetch(`/api/auth/avatar-for/${encodeURIComponent(userLogin)}`, {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
        timeout: 30000
    });
}

async function apiLogin(email, password) {
    const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
    });
    setSession(data.token, data.user);
    return data.user;
}

async function apiRegister(payload) {
    return apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
}

// Boshlang'ich holat lidlarsiz (?lite=1): lidlar storage.js → loadAllLeads() orqali sahifalab keladi
async function apiLoadState() {
    return apiFetch('/api/state?lite=1', { timeout: 30000 });
}

async function apiPatchState(partial) {
    return apiFetch('/api/state', {
        method: 'PATCH',
        body: JSON.stringify(partial)
    });
}

// Ustoz davomatni umumiy CRM snapshotini qayta yozmasdan saqlaydi. Server
// foydalanuvchi aynan shu ustoz va shu o'quvchiga biriktirilganini tekshiradi.
async function apiSaveTeacherAttendance(payload) {
    return apiFetch('/api/state/teacher-attendance', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
}

async function apiFetchLeads() {
    return apiFetch('/api/leads');
}

// Inkremental lid sinxroni: since bo'lmasa — boshlang'ich yuklash sahifasi (full=1). 204 → null.
async function apiFetchLeadsPage(since, { full = false, limit = 400 } = {}) {
    const qs = new URLSearchParams({ sync: '1', limit: String(limit) });
    if (since) qs.set('since', since);
    if (full) qs.set('full', '1');
    return apiFetch('/api/leads?' + qs.toString(), { timeout: 30000 });
}

async function apiFetchLeadItem(id) {
    return apiFetch(`/api/leads/item/${encodeURIComponent(id)}`);
}

async function apiFetchDeletedLeads() {
    return apiFetch('/api/leads/deleted');
}

async function apiSaveLead(language, lead) {
    if (!lead?.id) throw new Error('Lid ID topilmadi');
    return apiFetch(`/api/leads/${encodeURIComponent(lead.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ language, lead })
    });
}

// 17-vazifa: lidlarni fayldan ommaviy import qilish (bir bo'lak — 50 tagacha lid)
async function apiImportLeads(language, leads) {
    return apiFetch('/api/leads/import', {
        method: 'POST',
        body: JSON.stringify({ language, leads })
    });
}

async function apiDeleteLead(id) {
    return apiFetch(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

async function apiRestoreLead(id) {
    return apiFetch(`/api/leads/${encodeURIComponent(id)}/restore`, {
        method: 'POST',
        body: JSON.stringify({})
    });
}

async function apiPreviewMetaLeadRecovery() {
    return apiFetch('/api/meta/recovery/preview', { timeout: 60000 });
}

async function apiApplyMetaLeadRecovery(formLanguages, includePhoneMatches = false) {
    return apiFetch('/api/meta/recovery/apply', {
        method: 'POST',
        body: JSON.stringify({ formLanguages: formLanguages || {}, includePhoneMatches }),
        timeout: 120000
    });
}

// 6-vazifa: lid o'quvchiga aylanayotganda shartnoma raqami endi qo'lda
// kiritilmaydi — shu yerdan serverdagi atomik hisoblagichdan olinadi.
async function apiGetNextContractNumber() {
    return apiFetch('/api/state/contracts/next-number', { method: 'POST', body: JSON.stringify({}) });
}

async function apiHealth() {
    return apiFetch('/api/health');
}

async function apiMe() {
    const data = await apiFetch('/api/auth/me');
    if (data.user) setSession(getToken(), data.user);
    return data.user;
}

async function apiUpdateProfile(payload) {
    const data = await apiFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(payload)
    });
    if (data.user) setSession(getToken(), data.user);
    return data.user;
}

async function apiChangePassword(currentPassword, newPassword) {
    return apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
    });
}

async function apiCreateHrUser(data) {
    return apiFetch('/api/auth/create-user', {
        method: 'POST',
        body: JSON.stringify(data)
    });
}

// 4-vazifa: eski buggy rol-mapping orqali "employee" bo'lib qolgan
// xodim login hisoblarini parolga tegmasdan to'g'irlash uchun.
async function apiSyncHrRoles(entries) {
    return apiFetch('/api/auth/sync-roles', {
        method: 'POST',
        body: JSON.stringify({ entries })
    });
}

// 7-vazifa: xodimning o'ziga avtomatik yaratilgan demo o'quvchi hisobi
// uchun token — CRM "Mobil ilova" iframe'ini login talab qilinmasdan
// xodimning o'z nomiga ochish uchun ishlatiladi.
async function apiGetMyDemoToken() {
    return apiFetch('/api/auth/my-demo-token');
}

async function apiGetSessions() {
    return apiFetch('/api/auth/sessions');
}

async function apiDeleteSession(id) {
    return apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
}

async function apiDeleteOtherSessions() {
    return apiFetch('/api/auth/sessions/others', { method: 'DELETE' });
}

async function apiLogout() {
    try { await apiFetch('/api/auth/logout', { method: 'POST' }); } catch {}
    clearSession();
}

async function apiUploadFile(file) {
    const token = getToken();
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/upload', {
        method: 'POST',
        headers: token ? { 'Authorization': 'Bearer ' + token } : {},
        body: formData
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Yuklash xatoligi' }));
        throw new Error(err.error || 'Yuklash xatoligi');
    }
    return res.json();
}

async function apiDeleteUpload(filename) {
    return apiFetch('/api/upload/' + encodeURIComponent(filename), { method: 'DELETE' });
}

// 3-vazifa (3-bosqich): CRM moderatsiyasi tanlangan yo'nalish (english/russian/pmt)
// lentasini xodim tokeni bilan so'raydi; lang berilmasa — avvalgi public endpoint.
async function apiFetchCommunity(lang) {
    if (lang) return apiFetch(`/api/state/community/moderation?lang=${encodeURIComponent(lang)}`);
    return apiFetch('/api/state/community');
}

async function apiFetchPersonaMessages() {
    return apiFetch('/api/state/demo-persona-messages');
}

async function apiFetchNotificationRules() {
    return apiFetch('/api/state/notification-rules');
}

async function apiSaveNotificationRules(rules) {
    return apiFetch('/api/state/notification-rules', {
        method: 'POST',
        body: JSON.stringify(rules)
    });
}

async function apiFetchDemoNotifications() {
    return apiFetch('/api/state/demo-notifications');
}

async function apiSendManualNotification(title, message) {
    return apiFetch('/api/state/notifications/manual', {
        method: 'POST',
        body: JSON.stringify({ title, message })
    });
}

async function apiFetchSmsBalance() {
    return apiFetch('/api/sms/balance');
}

async function apiFetchSmsHistory(limit) {
    return apiFetch(`/api/sms/history${limit ? `?limit=${limit}` : ''}`);
}

// Har bir qabul qiluvchiga alohida so'rov ketadi (Eskiz'da batch endpoint
// ishonchliligi tekshirilmagan) — shu sabab katta ro'yxatlarda javob
// standart 15s'dan uzoqroq kutilishi kerak.
async function apiSendSms(recipients, message, audience) {
    return apiFetch('/api/sms/send', {
        method: 'POST',
        body: JSON.stringify({ recipients, message, audience }),
        timeout: Math.min(120000, 15000 + recipients.length * 1500)
    });
}

async function apiDeleteManualNotification(id) {
    return apiFetch('/api/state/notifications/manual/' + encodeURIComponent(id), { method: 'DELETE' });
}

async function apiFetchHomeworkRadioSchedule() {
    return apiFetch('/api/state/homework-radio-schedule');
}

async function apiSaveHomeworkRadioDay(dateStr, blocks) {
    return apiFetch('/api/state/homework-radio-schedule/' + encodeURIComponent(dateStr), {
        method: 'POST',
        body: JSON.stringify({ blocks })
    });
}

async function apiFetchContentComments() {
    return apiFetch('/api/state/content-comments');
}

async function apiReplyContentComment(id, text) {
    return apiFetch('/api/state/content-comments/' + encodeURIComponent(id) + '/reply', {
        method: 'POST',
        body: JSON.stringify({ text })
    });
}

async function apiDeleteContentComment(id) {
    return apiFetch('/api/state/content-comments/' + encodeURIComponent(id), { method: 'DELETE' });
}

// 45-vazifa: bitta lidga tegishli qo'ng'iroq yozuvlari ("Zapis").
async function apiFetchCallRecordings(lang, leadId) {
    return apiFetch('/api/state/call-recordings?lang=' + encodeURIComponent(lang) + '&leadId=' + encodeURIComponent(leadId));
}

async function apiFetchCallRecordingAudio(id, studentId = '') {
    return apiFetch('/api/state/call-recordings/' + encodeURIComponent(id) + '/audio'
        + (studentId ? '?studentId=' + encodeURIComponent(studentId) : ''),
    { responseType: 'blob', timeout: 30000 });
}

async function apiUploadCallRecording(lang, leadId, file) {
    if (typeof window.isCrmOutdated === 'function' && window.isCrmOutdated())
        throw new Error('CRM yangilandi. Sahifani yangilang.');
    const form = new FormData();
    form.append('lang', lang); form.append('leadId', leadId); form.append('file', file);
    const headers = { Authorization: 'Bearer ' + (getToken() || '') };
    const version = typeof window.crmClientVersion === 'function' ? window.crmClientVersion() : '';
    if (version) headers['X-Client-Version'] = version;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
        const response = await fetch('/api/state/call-recordings/upload',
            { method: 'POST', headers, body: form, signal: controller.signal });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Yozuv yuklanmadi');
        return result;
    } finally { clearTimeout(timer); }
}

async function apiGetStaffDirectory() {
    const data = await apiFetch('/api/auth/staff-directory');
    return Array.isArray(data.users) ? data.users : [];
}

async function apiFetchCallRecordingCounts() {
    return apiFetch('/api/state/call-recordings/counts');
}

async function apiAddCallRecording(lang, leadId, url, fileName, duration) {
    return apiFetch('/api/state/call-recordings', {
        method: 'POST',
        body: JSON.stringify({ lang, leadId, url, fileName, duration })
    });
}

// Noto'g'ri yuklangan zapisni o'chirish. lang/leadId server tomonida
// "bu zapisni kim yuklagan" tekshiruvi uchun kerak.
async function apiDeleteCallRecording(id, lang, leadId) {
    return apiFetch('/api/state/call-recordings/' + encodeURIComponent(id)
        + '?lang=' + encodeURIComponent(lang)
        + '&leadId=' + encodeURIComponent(leadId), { method: 'DELETE' });
}

// 4-vazifa: studentId berilsa (ustoz kabinetidan aniq o'quvchi tanlanganda),
// shu o'quvchining o'ziga tegishli yozuvlar keladi — berilmasa eskicha
// "Namuna o'quvchi" (demo) natijasi qaytadi.
async function apiFetchCreativeSubmissions(studentId) {
    return studentId
        ? apiFetch('/api/state/creative-submissions/student/' + encodeURIComponent(studentId))
        : apiFetch('/api/state/creative-submissions');
}

async function apiGradeCreativeSubmission(lessonId, { scorePercent, feedback }, studentId) {
    return apiFetch('/api/state/creative-submissions/' + encodeURIComponent(lessonId) + '/grade', {
        method: 'POST',
        body: JSON.stringify({ scorePercent, feedback, studentId })
    });
}

async function apiDeleteCommunityPost(postId) {
    return apiFetch('/api/state/community/posts/' + encodeURIComponent(postId), { method: 'DELETE' });
}

async function apiDeleteCommunityComment(postId, commentId) {
    return apiFetch('/api/state/community/posts/' + encodeURIComponent(postId) + '/comments/' + encodeURIComponent(commentId), { method: 'DELETE' });
}

// ── HR: Vakansiya voronkasi ────────────────────────────────────────────────
async function apiFetchHrCandidates() {
    return apiFetch('/api/hr/candidates');
}

async function apiUpdateHrCandidate(id, patch) {
    return apiFetch(`/api/hr/candidates/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch)
    });
}

async function apiDeleteHrCandidate(id) {
    return apiFetch(`/api/hr/candidates/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
