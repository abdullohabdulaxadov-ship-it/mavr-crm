'use strict';
const express = require('express');

// Inject authentication and the read service: importing this router never
// initializes the application database or applies schema changes.
function createStudentRouter({ authRequired, profiles, roster, trials, promotion, enroll, createStudent, bulkMessages, records, archive, cash, refunds, notes, receipts,
    receiptDelivery, history, getClientVersion = require('../services/clientVersion').getClientVersion, logger = console }) {
    const router = express.Router();
    router.use((req, res, next) => {
        res.set('Cache-Control', 'private, no-store');
        next();
    }, authRequired);
    const respondError = (res, err) => {
            if ([400, 401, 403, 404, 409, 422].includes(err.status)) {
                return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}),
                    ...(err.code === 'PHONE_MATCH_REVIEW' && Array.isArray(err.matches) ? { matches: err.matches } : {}) });
            }
            logger.error('[student-profile] request failed', { code: 'INTERNAL' });
            res.status(500).json({ error: 'Talaba profilidagi amal bajarilmadi. Qayta urinib ko‘ring.' });
    };
    const handle = operation => async (req, res) => {
        try { res.json(await operation(req)); }
        catch (err) { respondError(res, err); }
    };
    if (roster) router.get('/', handle(req => roster.list(req.user, req.query)));
    if (roster) router.get('/options', handle(req => roster.options(req.user)));
    if (roster?.counts) router.get('/counts', handle(req => roster.counts(req.user, req.query)));
    const trialVersion = (req, res, next) => {
        const version = getClientVersion();
        if (/^[a-f0-9]{8}$/.test(version) && req.headers['x-client-version'] === version) return next();
        res.status(409).json({ error: 'CRM yangilandi. Sahifani yangilang.', code: 'CLIENT_OUTDATED' });
    };
    if (trials) {
        router.post('/trials', trialVersion, handle(req => trials.schedule(req.body, req.user)));
        router.get('/trials/followups', handle(req => trials.followups(req.user)));
        router.post('/trials/followups/:leadId/complete', trialVersion, handle(req => trials.completeFollowup(req.params.leadId, req.user)));
        router.get('/trials/group/:groupId', handle(req => trials.listForGroup(req.params.groupId, req.user)));
        router.post('/trials/:leadId/attendance', trialVersion,
            handle(req => trials.markAttendance(req.params.leadId, req.body, req.user)));
    }
    if (promotion) router.post('/promotions', trialVersion, handle(req => promotion.promote(req.body, req.user)));
    // Lid bosqichlari v4: Darsga yozildi → vaqtinchalik o'quvchi; 2+6/KK tasdiqlash; Faollashtirish
    if (enroll) {
        router.get('/enroll/groups', handle(async req => enroll.groupOptions(req.query, await namedUser(req.user))));
        // Amallar jurnalida login (telefon) emas, xodimning ismi chiqsin
        const namedUser = async u => { if (!u || u.name) return u; try { const n = await require('../services/botLiveFeed').whoName(u.id); return n ? { ...u, name: n } : u; } catch { return u; } };
        router.post('/enroll', trialVersion, handle(async req => enroll.enroll(req.body, await namedUser(req.user))));
        router.post('/enroll/step-back', trialVersion, handle(async req => enroll.stepBack(req.body, await namedUser(req.user))));
        router.post('/enroll/register', trialVersion, handle(async req => enroll.register(req.body, await namedUser(req.user))));
        router.post('/enroll/confirm', trialVersion, handle(async req => enroll.confirm(req.body, await namedUser(req.user))));
        router.post('/enroll/transfer', trialVersion, handle(async req => enroll.transfer(req.body, await namedUser(req.user))));
        router.post('/enroll/drop', trialVersion, handle(async req => enroll.drop(req.body, await namedUser(req.user))));
        router.post('/enroll/note', trialVersion, handle(async req => enroll.note(req.body, await namedUser(req.user))));
        router.post('/enroll/activate', trialVersion, handle(async req => enroll.activate(req.body, await namedUser(req.user))));
        router.post('/enroll/activate-member/:mid', trialVersion, handle(async req => enroll.activateMember(req.params.mid, await namedUser(req.user))));
    }
    if (createStudent) router.post('/', trialVersion, handle(req => createStudent.create(req.body, req.user)));
    if (bulkMessages) {
        router.post('/bulk-message-drafts', trialVersion, handle(req => bulkMessages.draft(req.body, req.user)));
        router.get('/bulk-message-drafts/:requestKey', handle(req => bulkMessages.status(req.params.requestKey, req.user)));
        router.post('/bulk-message-drafts/:requestKey/approve', trialVersion,
            (req, res, next) => req.headers['x-bulk-actor-id'] === req.user?.id ? next()
                : res.status(409).json({ error: 'Akkaunt almashgan. Qoralamani qayta tekshiring.' }),
            handle(req => bulkMessages.approve(req.params.requestKey, req.body, req.user)));
    }
    if (records || archive || cash || refunds || notes || receipts || receiptDelivery || history) {
        const manager = (req, res, next) => ['admin', 'rop', 'boshliq'].includes(req.user?.role)
            ? next() : res.status(403).json({ error: 'Talabani tahrirlashga ruxsat yo‘q' });
        const cashCollector = (req, res, next) => ['admin', 'rop', 'boshliq', 'sales_manager'].includes(req.user?.role)
            ? next() : res.status(403).json({ error: 'To‘lovni qayd etishga ruxsat yo‘q' });
        const currentVersion = (req, res, next) => {
            const version = getClientVersion();
            if (/^[a-f0-9]{8}$/.test(version) && req.headers['x-client-version'] === version) return next();
            res.status(409).json({ error: 'CRM yangilandi yoki sahifa versiyasi aniqlanmadi. Sahifani yangilang.', code: 'CLIENT_OUTDATED' });
        };
        const actorPinned = (req, res, next) => req.headers['x-cash-actor-id'] === req.user?.id ? next()
            : res.status(409).json({ error: 'Kassa akkaunti almashgan yoki aniqlanmagan. Oldingi akkaunt bilan so‘rovni tekshiring.', code: 'CASH_ACTOR_CHANGED' });
        if (records) {
            router.get('/:id/records', manager, handle(req => records.read(req.params.id, req.user, req.query)));
            router.patch('/:id', manager, currentVersion, handle(req => records.edit(req.params.id, req.body, req.user, req.query)));
        }
        if (archive) {
            router.post('/:id/archive', manager, currentVersion,
                handle(req => archive.archiveStudentMemberships(req.params.id,req.body,req.user,
                    req.actorName||String(req.user?.email||'').slice(0,120))));
        }
        if (cash) {
            router.get('/:id/payment-options', cashCollector, handle(req => cash.options(req.params.id, req.user, req.query)));
            router.post('/:id/payment-reconcile', cashCollector, currentVersion, actorPinned,
                handle(req => cash.reconcile(req.params.id, req.body, req.user, req.query)));
            router.post('/:id/payments', cashCollector, currentVersion, actorPinned,
                handle(req => cash.payment(req.params.id, req.body, req.headers['idempotency-key'], req.user, req.query)));
            router.post('/:id/debits', manager, currentVersion, actorPinned,
                handle(req => cash.debit(req.params.id, req.body, req.headers['idempotency-key'], req.user, req.query)));
        }
        if (refunds) {
            const approver = (req, res, next) => ['admin', 'rop', 'boshliq'].includes(req.user?.role)
                && req.user.realRole !== 'administrator' ? next()
                    : res.status(403).json({ error: 'Qaytarishni tasdiqlashga ruxsat yo‘q' });
            router.get('/:id/refund-options', manager, handle(req => refunds.options(req.params.id, req.user, req.query)));
            router.post('/:id/refund-requests', manager, currentVersion, actorPinned,
                handle(req => refunds.request(req.params.id, req.body, req.headers['idempotency-key'], req.user, req.query)));
            router.post('/:id/refund-requests/:requestId/decision', approver, currentVersion, actorPinned,
                handle(req => refunds.decide(req.params.id, req.params.requestId, req.body, req.headers['idempotency-key'], req.user, req.query)));
        }
        if (notes) {
            const noteRole = (req,res,next) => ['admin','rop','boshliq','teacher'].includes(req.user?.role)
                ? next() : res.status(403).json({error:'Eslatmalarga ruxsat yo‘q'});
            router.get('/:id/notes',noteRole,handle(req=>notes.list(req.params.id,req.user,req.query)));
            // D-O2j/D-O2o: Student App statistikasi (mavr-app /api/crm-stats, CRM_STATS_KEY bilan)
            router.get('/:id/app-stats',(req,res,next)=>['admin','rop','boshliq','teacher','sales_manager','administrator'].includes(req.user?.role)||req.user?.realRole==='administrator'?next():res.status(403).json({error:'Ruxsat yo‘q'}),handle(async req=>{
                if(!/^[A-Za-z0-9_-]{1,100}$/.test(req.params.id)) throw Object.assign(new Error('ID noto‘g‘ri'),{status:400});
                const base=String(process.env.STUDENT_APP_URL||'').replace(/\/+$/,''); const key=String(process.env.CRM_STATS_KEY||'');
                if(!base||!key) return {connected:null,reason:'not-configured'};
                const r=await fetch(`${base}/api/crm-stats/student/${encodeURIComponent(req.params.id)}`,{headers:{'x-crm-key':key},signal:AbortSignal.timeout(8000)});
                if(!r.ok) return {connected:null,reason:`app ${r.status}`};
                return r.json();
            }));
            // D-O2l: o'quvchiga yuborilgan Bot / Telegram / SMS xabarlar tarixi
            router.put('/:id/manager',(req,res,next)=>['admin','boshqaruvchi','boshliq'].includes(req.user?.role)?next():res.status(403).json({error:'Ruxsat yo‘q'}),handle(async req=>{
                const id=String(req.params.id||''), mid=req.body?.managerId==null?'':String(req.body.managerId);
                if(!/^[A-Za-z0-9_-]{1,100}$/.test(id)||(mid&&!/^[A-Za-z0-9_-]{1,100}$/.test(mid))) throw Object.assign(new Error('ID noto‘g‘ri'),{status:400});
                const { pool } = require('../db');
                                const { rowCount } = await pool.query(`UPDATE students SET extra_data = jsonb_set(COALESCE(extra_data,'{}'::jsonb),'{managerId}',to_jsonb($2::text),true) WHERE id=$1`,[id,mid]);
                if(!rowCount) throw Object.assign(new Error('O‘quvchi topilmadi'),{status:404});
                return { ok:true, managerId: mid||null };
            }));
            router.get('/:id/messages',noteRole,handle(req=>{ if(!/^[A-Za-z0-9_-]{1,100}$/.test(req.params.id)) throw Object.assign(new Error('ID noto‘g‘ri'),{status:400}); return require('../services/studentMessageLog').list(req.params.id).then(items=>({items})); }));
            router.post('/:id/notes',noteRole,currentVersion,
                handle(req=>notes.add(req.params.id,req.body,req.user,req.headers['idempotency-key'])));
            router.patch('/:id/notes/:noteId',noteRole,currentVersion,
                handle(req=>notes.patch(req.params.id,req.params.noteId,req.body,req.user)));
        }
        if (receipts) {
            router.get('/:id/receipts', manager, handle(req => receipts.list(req.params.id, req.user, req.query)));
            router.get('/:id/receipts/:receiptId/pdf', manager, async (req, res) => {
                try {
                    const pdf = await receipts.pdf(req.params.id, req.params.receiptId, req.user, req.query);
                    res.set('X-Content-Type-Options', 'nosniff');
                    res.set('Content-Disposition', `attachment; filename="mavriyat-chek-${req.params.receiptId}.pdf"`);
                    res.type('application/pdf').send(pdf);
                } catch (err) { respondError(res, err); }
            });
            router.get('/:id/receipts/:receiptId', manager,
                handle(req => receipts.read(req.params.id, req.params.receiptId, req.user, req.query)));
        }
        if (receiptDelivery) {
            router.post('/:id/receipts/:receiptId/delivery-review', manager, currentVersion, actorPinned,
                handle(req => receiptDelivery.review(req.params.id, req.params.receiptId, req.body,
                    req.headers['idempotency-key'], req.user)));
        }
        if (history) {
            const auditRole = (req, res, next) => ['admin', 'rop', 'boshliq', 'teacher'].includes(req.user?.role)
                ? next() : res.status(403).json({ error: 'Talaba tarixiga ruxsat yo‘q' });
            router.get('/:id/audit', auditRole, handle(req => history.audit(req.params.id, req.user, req.query)));
            router.get('/:id/ledger', manager, handle(req => history.ledger(req.params.id, req.user, req.query)));
            router.get('/:id/monthly-balances', manager,
                handle(req => history.monthlyBalances(req.params.id, req.user, req.query)));
            router.get('/:id/lead-history', manager, handle(req => history.leadJourney(req.params.id, req.user, req.query)));
            router.get('/:id/calls', manager, handle(req => history.calls(req.params.id, req.user, req.query)));
            router.get('/:id/sms', manager, handle(req => history.sms(req.params.id, req.user, req.query)));
        }
    }
    router.get('/:id/quick', handle(req => profiles.quick(req.params.id, req.query, req.user)));
    router.get('/:id', handle(req => profiles.profile(req.params.id, req.query, req.user)));
    return router;
}
function createStudentShell({ template, getClientVersion }) {
    if (!template.includes('<!-- STUDENT_CLIENT_VERSION -->')) throw Error('Profile version placeholder is missing');
    return (req, res, next) => {
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(req.params.id)) return next();
        const current = getClientVersion(), version = /^[a-f0-9]{8}$/.test(current) ? current : '';
        res.setHeader('Cache-Control', 'private, no-store');
        res.type('html').send(template.replace('<!-- STUDENT_CLIENT_VERSION -->', `<meta name="crm-client-version" content="${version}">`));
    };
}
module.exports = { createStudentRouter, createStudentShell };
