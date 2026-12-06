'use strict';
const { randomUUID, createHash } = require('node:crypto');
const MODES = ['hourly', 'lesson', 'student-month', 'revenue-percent'];
const KEY = 'studyPayroll';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const monthOK = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));
const canManage = user => ['admin', 'boshliq'].includes(user?.role) && user?.realRole !== 'administrator';

function normalizeRule(raw = {}) {
    const id = value => typeof value === 'string' && value.trim().length <= 100 ? value.trim() : '';
    const rule = { groupId: id(raw.groupId), teacherId: id(raw.teacherId), mode: raw.mode, rate: Number(raw.rate),
        fromMonth: raw.fromMonth, untilMonth: raw.untilMonth || '', expectedLessons: Number(raw.expectedLessons) || null };
    if (!rule.groupId || !rule.teacherId || !MODES.includes(rule.mode)) throw fail('Guruh, ustoz va hisoblash turini tanlang');
    if (raw.rate === undefined || raw.rate === null || String(raw.rate).trim() === '' || !Number.isFinite(rule.rate) || rule.rate < 0 || rule.rate > 100000000) throw fail('Stavkani aniq kiriting');
    if (!monthOK(rule.fromMonth) || (rule.untilMonth && (!monthOK(rule.untilMonth) || rule.untilMonth < rule.fromMonth))) throw fail('Amal qilish oylari noto‘g‘ri');
    if (rule.mode === 'revenue-percent' && rule.rate > 100) throw fail('Foiz 0–100 oralig‘ida bo‘lishi kerak');
    if (['student-month','revenue-percent'].includes(rule.mode) && (!Number.isInteger(rule.expectedLessons) || rule.expectedLessons < 1 || rule.expectedLessons > 31)) throw fail('Bir oydagi reja darslar sonini kiriting (1–31)');
    rule.rate = Math.round(rule.rate * 10000) / 10000;
    return rule;
}
function validateRuleSet(rules) {
    if (rules.length > 1000) throw fail('Stavkalar soni cheklovdan oshdi');
    rules=rules.filter(r=>!r.cancelledAt);
    for (let i = 0; i < rules.length; i++) {
        const a = rules[i];
        const overlaps = rules.filter(b => b.groupId === a.groupId && a.fromMonth <= (b.untilMonth || '9999-12') && b.fromMonth <= (a.untilMonth || '9999-12'));
        if (overlaps.filter(b => b.teacherId === a.teacherId).length > 1) throw fail('Shu ustoz/guruh uchun bir-birini qoplaydigan stavkalar bor', 409);
        // Check interval boundaries rather than pairwise sums (three shares may exceed 100%).
        for (const month of overlaps.map(b => b.fromMonth)) {
            const share = overlaps.filter(b => b.mode === 'revenue-percent' && b.fromMonth <= month && (!b.untilMonth || b.untilMonth >= month)).reduce((n,b)=>n+b.rate,0);
            if (share > 100) throw fail('Guruhdagi ustozlar tushum ulushi jami 100% dan oshmasin', 409);
        }
    }
}
function calculateRule(rule, lessons, ledger) {
    const inRule = date => monthOK(String(date).slice(0,7)) && String(date).slice(0,7) >= rule.fromMonth && (!rule.untilMonth || String(date).slice(0,7) <= rule.untilMonth);
    const closed = [...new Map(lessons.filter(l=>l.closed && inRule(l.date) && l.studentIds?.length).map(l=>[l.date,l])).values()];
    const hours = closed.reduce((n,l)=>n+l.duration/60,0);
    let amount = 0;
    if (rule.mode === 'hourly') amount = hours * rule.rate;
    if (rule.mode === 'lesson') amount = closed.length * rule.rate;
    if (rule.mode === 'student-month') {
        const counts = new Map();
        for (const l of closed) for (const id of new Set(l.studentIds)) {
            const key = `${l.date.slice(0,7)}|${id}`; counts.set(key,(counts.get(key)||0)+1);
        }
        amount = [...counts.values()].reduce((n,c)=>n+Math.min(c,rule.expectedLessons)*rule.rate/rule.expectedLessons,0);
    }
    if (rule.mode === 'revenue-percent') {
        if (ledger.some(e=>!e.voided && !e.voided_at && inRule(e.date) && (e.kind==='refund' || (e.kind==='payment' && (!Number.isFinite(Number(e.amount)) || Number(e.amount)<0)))))
            return { amount: null, closed: closed.length, hours, issue: 'refund-reconciliation-required' };
        const months = new Set(closed.map(l=>l.date.slice(0,7)));
        for (const month of months) {
            const cash = ledger.filter(e=>e.kind==='payment' && !e.voided && !e.voided_at && String(e.date).slice(0,7)===month && inRule(e.date) && Number(e.amount)>0)
                .reduce((n,e)=>n+Number(e.amount),0);
            const ratio = Math.min(1,closed.filter(l=>l.date.slice(0,7)===month).length/rule.expectedLessons);
            amount += cash * rule.rate/100 * ratio;
        }
    }
    return { amount: Math.round(amount), closed: closed.length, hours: Math.round(hours*100)/100 };
}
function calculateAssignedRule(rule,group,lessons,ledger,month) {
    // Legacy records have no reliable dated instructor history. Never infer
    // old earnings or continue paying a former teacher from the new roster.
    if (![group.teacherId,group.secondTeacherId].includes(rule.teacherId) || group.payrollReviewMonths?.includes(month) || (month&&group.payrollReviewBefore&&month<=group.payrollReviewBefore))
        return {amount:null,closed:0,hours:0,issue:'teacher-assignment-review'};
    return calculateRule(rule,lessons,ledger);
}

function createService({ pool, groups }) {
    let ready;
    const ensure = () => ready || (ready=pool.query(`CREATE TABLE IF NOT EXISTS study_payroll_months (
        group_id text NOT NULL, month text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(group_id,month)
    )`).catch(err=>{ready=null;throw err;}));
    async function transaction(write, fn) {
        const client=await pool.connect();
        try {
            await client.query(write?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
            const result=await fn(client); await client.query('COMMIT'); return result;
        } catch(err) { await client.query('ROLLBACK').catch(()=>{}); throw err; }
        finally { client.release(); }
    }
    const authorize = user => { if(!canManage(user)) throw fail('Maosh stavkalarini faqat vakolatli admin o‘zgartiradi',403); };
    async function read(client) {
        const {rows}=await client.query('SELECT data FROM json_data WHERE key=$1',[KEY]);
        const data=rows[0]?.data || {};
        return { rules: Array.isArray(data.rules)?data.rules:[], revision:data.revision||'' };
    }
    async function loadCashReviews(client,groupIds,month,details=false) {
        if(!groupIds.length)return [];
        const {rows:[existing]}=await client.query("SELECT to_regclass('study_cash_payroll_reviews') AS reviews");
        if(!existing?.reviews)return [];
        const fields=details?`id,group_id,earning_month,state,revision::text,refund_entry_id::text,original_payment_id::text,detected_at,evidence,resolution,
            (SELECT amount::text FROM study_ledger WHERE id=refund_entry_id) AS refund_amount,
            (SELECT amount::text FROM study_ledger WHERE id=original_payment_id) AS original_amount`
            :'id,group_id,earning_month,state,revision::text,detected_at';
        const {rows}=await client.query(`SELECT ${fields} FROM study_cash_payroll_reviews
            WHERE group_id=ANY($1::text[]) AND earning_month=$2 ORDER BY detected_at,id`,[groupIds,month]);
        return rows.map(r=>({id:r.id,groupId:r.group_id,earningMonth:r.earning_month,state:r.state,
            revision:String(r.revision),detectedAt:r.detected_at,
            ...(details?{refundEntryId:r.refund_entry_id,originalPaymentId:r.original_payment_id,
                refundAmount:r.refund_amount,originalAmount:r.original_amount,
                evidence:r.evidence,resolution:r.resolution}: {})}));
    }
    async function config(user) { authorize(user); return transaction(false,read); }
    async function save(input,user,actor) {
        authorize(user);
        const clean=normalizeRule(input.rule);
        if(clean.fromMonth<groups.todayTashkent().slice(0,7))throw fail('Eski oyga avtomatik stavka qo‘yilmaydi. Tekshirilgan oylik tasdiqdan foydalaning');
        return transaction(true,async client=>{
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[KEY]);
            const previous=await read(client);
            if(String(input.revision||'')!==previous.revision) throw fail('Stavkalar yangilangan. Qayta ochib saqlang',409);
            const {rows}=await client.query('SELECT data FROM study_groups WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[clean.groupId]);
            const group=rows[0]?.data;
            if(!group || ![group.teacherId,group.secondTeacherId].includes(clean.teacherId)) throw fail('Tanlangan ustoz bu guruhga biriktirilmagan');
            const rules=previous.rules.map(r=>({...r}));
            if(input.replaceId) {
                const old=rules.find(r=>r.id===input.replaceId);
                if(!old || old.cancelledAt || old.groupId!==clean.groupId || old.teacherId!==clean.teacherId || clean.fromMonth<old.fromMonth || clean.fromMonth<=groups.todayTashkent().slice(0,7)
                    || (old.untilMonth && old.untilMonth<clean.fromMonth))
                    throw fail('Almashtirish faqat kelgusi oydan va ayni ustoz/guruh uchun mumkin');
                const [year,month]=clean.fromMonth.split('-').map(Number);
                if(clean.fromMonth===old.fromMonth)old.cancelledAt=new Date().toISOString();
                else old.untilMonth=new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7);
                old.endedBy=actor; old.endedAt=new Date().toISOString();
            }
            const record={...clean,id:randomUUID(),createdBy:actor,createdAt:new Date().toISOString()};
            rules.push(record); validateRuleSet(rules);
            const next={rules,revision:randomUUID()};
            await client.query('INSERT INTO json_data(key,data) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data',[KEY,JSON.stringify(next)]);
            await client.query('INSERT INTO study_group_events(group_id,kind,text,data,actor) VALUES($1,$2,$3,$4,$5)',
                [clean.groupId,'payroll-rule','Ustoz maosh stavkasi qo‘shildi/almashtirildi',JSON.stringify({ruleId:record.id,replaceId:input.replaceId||'',mode:clean.mode,fromMonth:clean.fromMonth}),actor]);
            return next;
        });
    }
    async function retire(input,user,actor) {
        authorize(user);
        if(!monthOK(input.fromMonth)||input.fromMonth<=groups.todayTashkent().slice(0,7))
            throw fail('Stavkani faqat kelgusi oydan tugatish mumkin; oldingi hisob saqlanadi');
        return transaction(true,async client=>{
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[KEY]);
            const cfg=await read(client);
            if(String(input.revision||'')!==cfg.revision)throw fail('Stavkalar yangilangan. Qayta ochib saqlang',409);
            const rules=cfg.rules.map(r=>({...r})),rule=rules.find(r=>r.id===input.ruleId);
            if(!rule||rule.cancelledAt||input.fromMonth<rule.fromMonth||(rule.untilMonth&&rule.untilMonth<input.fromMonth))
                throw fail('Stavka oralig‘i noto‘g‘ri yoki allaqachon tugagan');
            const [year,month]=input.fromMonth.split('-').map(Number);
            if(input.fromMonth===rule.fromMonth)rule.cancelledAt=new Date().toISOString();
            else rule.untilMonth=new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7);
            rule.endedBy=actor;rule.endedAt=new Date().toISOString();
            const next={rules,revision:randomUUID()};
            await client.query('INSERT INTO json_data(key,data) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data',[KEY,JSON.stringify(next)]);
            await client.query('INSERT INTO study_group_events(group_id,kind,text,data,actor) VALUES($1,$2,$3,$4,$5)',
                [rule.groupId,'payroll-rule','Ustoz stavkasi kelgusi oydan tugatildi',JSON.stringify({ruleId:rule.id,untilMonth:rule.untilMonth}),actor]);
            return next;
        });
    }
    async function report(month,user) {
        if(!monthOK(month)) throw fail('Hisobot oyini tanlang');
        if(!canManage(user) && user?.role!=='teacher') throw fail('Maosh hisobotiga ruxsat yo‘q',403);
        await ensure();
        return transaction(false,async client=>{
            const cfg=await read(client);
            const teacherIds=user.role==='teacher'?await groups.hrIdsForUser(client,user.id):null;
            const {rows:approved}=await client.query('SELECT group_id,data FROM study_payroll_months WHERE month=$1',[month]);
            const settled=new Set(approved.map(r=>r.group_id));
            const snapshots=approved.map(r=>({groupId:r.group_id,...r.data.versions.at(-1)}))
                .filter(s=>!teacherIds||s.rows.some(r=>teacherIds.includes(r.teacherId)));
            const activeRules=cfg.rules.filter(r=>!r.cancelledAt && r.fromMonth<=month && (!r.untilMonth||r.untilMonth>=month));
            const rules=activeRules.filter(r=>!teacherIds||teacherIds.includes(r.teacherId));
            const owned=await groups.groupsForUser(client,user);
            const ids=[...new Set([...owned.keys(),...rules.map(r=>r.groupId),...snapshots.map(s=>s.groupId)])];
            if(!ids.length) return {month,rows:[],total:0,unconfigured:[],reviews:[],basis:'study-ledger-payments'};
            const reviews=await loadCashReviews(client,ids,month);
            const {start,end}=groups.monthBounds(month);
            const {rows:groupRows}=await client.query('SELECT id,data FROM study_groups WHERE id=ANY($1)',[ids]);
            const {rows:memberRows}=await client.query('SELECT group_id,student_id,start_date::text,end_date::text,data FROM study_group_members WHERE group_id=ANY($1)',[ids]);
            const {rows:marks}=await client.query('SELECT group_id,student_id,date::text,status FROM study_attendance WHERE group_id=ANY($1) AND date BETWEEN $2 AND $3',[ids,start,end]);
            const {rows:ledger}=await client.query(`SELECT COALESCE(a.group_id,l.group_id) AS group_id,l.kind,l.amount,l.date::text,l.voided_at FROM study_ledger l
                LEFT JOIN study_payment_attribution a ON a.ledger_id=l.id WHERE COALESCE(a.group_id,l.group_id)=ANY($1) AND l.date BETWEEN $2 AND $3`,[ids,start,end]);
            const members=memberRows.map(r=>({groupId:r.group_id,studentId:r.student_id,startDate:r.start_date,endDate:r.end_date,data:r.data||{}}));
            const byId=new Map(groupRows.map(r=>[r.id,{...r.data,id:r.id}]));
            let rows=rules.map(rule=>{
                const group=byId.get(rule.groupId);
                if(!group) return {...rule,amount:null,issue:'group-missing',groupName:rule.groupId};
                if(activeRules.some(r=>r.groupId===rule.groupId && ![group.teacherId,group.secondTeacherId].includes(r.teacherId)))
                    return {...rule,groupName:group.name,amount:null,closed:0,hours:0,issue:'teacher-assignment-review'};
                const facts=groups.groupLessonFacts(group,members,marks,month);
                return {...rule,groupName:group.name,...calculateAssignedRule(rule,group,facts,ledger.filter(e=>e.group_id===rule.groupId),month)};
            });
            rows=rows.filter(r=>!settled.has(r.groupId));
            for(const s of snapshots)for(const r of s.rows.filter(r=>!teacherIds||teacherIds.includes(r.teacherId)))
                rows.push({...r,settlementId:s.id,settlementSource:s.source,approvedBy:s.actor,approvedAt:s.at,reason:s.reason});
            const unconfigured=[...owned.values()].flatMap(g=>[...new Set([g.teacherId,g.secondTeacherId].filter(id=>id&&(!teacherIds||teacherIds.includes(id))))]
                .filter(id=>!settled.has(g.id)&&!rules.some(r=>r.groupId===g.id&&r.teacherId===id)).map(teacherId=>({groupId:g.id,groupName:g.name,teacherId})));
            return {month,rows,total:rows.some(r=>r.amount===null)?null:rows.reduce((n,r)=>n+r.amount,0),unconfigured,
                reviews,basis:'study-ledger-payments',revision:cfg.revision};
        });
    }
    async function loadPreview(client,groupId,month) {
        if(!monthOK(month)||month>groups.todayTashkent().slice(0,7))throw fail('Faqat joriy yoki o‘tgan oyni tasdiqlash mumkin');
        const cfg=await read(client),{start,end}=groups.monthBounds(month);
        const {rows:[g]}=await client.query('SELECT id,data FROM study_groups WHERE id=$1',[groupId]);
        if(!g)throw fail('Guruh topilmadi',404);
        const group={...g.data,id:g.id};
        const {rows:members}=await client.query('SELECT group_id,student_id,start_date::text,end_date::text,data FROM study_group_members WHERE group_id=$1 ORDER BY id',[groupId]);
        const {rows:marks}=await client.query('SELECT group_id,student_id,date::text,status FROM study_attendance WHERE group_id=$1 AND date BETWEEN $2 AND $3 ORDER BY date,student_id',[groupId,start,end]);
        const {rows:ledger}=await client.query(`SELECT l.id,l.kind,l.amount,l.date::text,l.voided_at FROM study_ledger l
            LEFT JOIN study_payment_attribution a ON a.ledger_id=l.id WHERE COALESCE(a.group_id,l.group_id)=$1 AND l.date BETWEEN $2 AND $3 ORDER BY l.id`,[groupId,start,end]);
        const {rows:[saved]}=await client.query('SELECT data FROM study_payroll_months WHERE group_id=$1 AND month=$2',[groupId,month]);
        const versions=saved?.data?.versions||[],last=versions.at(-1);
        const reviews=await loadCashReviews(client,[groupId],month,true);
        const pendingReviews=reviews.filter(r=>r.state==='pending');
        const rules=cfg.rules.filter(r=>!r.cancelledAt&&r.groupId===groupId&&r.fromMonth<=month&&(!r.untilMonth||r.untilMonth>=month));
        const teacherIds=[...new Set([group.teacherId,group.secondTeacherId,...rules.map(r=>r.teacherId)].filter(Boolean))];
        // Manual reconciliation is an explicit admin assertion, not inferred
        // historic ownership. A former HR employee may have had no pay rule.
        const {rows:teachers}=await client.query('SELECT id,name FROM hr_employees ORDER BY name,id');
        const facts=groups.groupLessonFacts(group,members.map(r=>({groupId:r.group_id,studentId:r.student_id,startDate:r.start_date,endDate:r.end_date,data:r.data||{}})),marks,month);
        const handover=group.payrollReviewMonths?.includes(month)||(group.payrollReviewBefore&&month<=group.payrollReviewBefore)||rules.some(r=>![group.teacherId,group.secondTeacherId].includes(r.teacherId));
        const rows=rules.map(r=>({...r,groupName:group.name,...(handover?{amount:null,closed:0,hours:0,issue:'teacher-assignment-review'}:calculateAssignedRule(r,group,facts,ledger,month))}));
        const basis=createHash('sha256').update(JSON.stringify({group,members,marks,ledger,rules,teachers,
            reviews,revision:cfg.revision,previousId:last?.id||'',today:groups.todayTashkent()})).digest('hex');
        return {groupId,groupName:group.name,month,basis,previousId:last?.id||'',rows,teachers,closed:facts.filter(f=>f.closed).length,
            hours:facts.filter(f=>f.closed).reduce((n,f)=>n+f.duration/60,0),
            canCalculate:!reviews.length&&!handover&&rows.length>0&&rows.every(r=>r.amount!==null)&&teacherIds.every(id=>rows.some(r=>r.teacherId===id)),
            reviews,pendingReviews,facts,versions};
    }
    async function preview(groupId,month,user) {
        authorize(user);await ensure();
        return transaction(false,async client=>{const {versions,...view}=await loadPreview(client,groupId,month);return view;});
    }
    async function resolveReview(input,user,actor) {
        authorize(user);await ensure();
        const id=String(input?.reviewId||''),expectedRevision=String(input?.expectedRevision||'');
        const reason=String(input?.reason||'').trim();
        if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)
            || !/^[1-9]\d{0,15}$/.test(expectedRevision) || input?.outcome!=='manual-reviewed'
            || reason.length<10 || reason.length>500)throw fail('Tekshiruv, reviziya va sababni aniq kiriting');
        return transaction(true,async client=>{
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[KEY]);
            const {rows:[existing]}=await client.query("SELECT to_regclass('study_cash_payroll_reviews') AS reviews");
            if(!existing?.reviews)throw fail('Qaytarim tekshiruvi topilmadi',404);
            const {rows:[review]}=await client.query(`SELECT id,group_id,earning_month,state,revision::text,evidence
                FROM study_cash_payroll_reviews WHERE id=$1 FOR UPDATE`,[id]);
            if(!review)throw fail('Qaytarim tekshiruvi topilmadi',404);
            if(review.state!=='pending'||review.revision!==expectedRevision)throw fail('Tekshiruv yangilangan. Qayta yuklang',409);
            const resolution={outcome:'manual-reviewed',actorId:user.id,actor:String(actor||'').slice(0,120),
                reason,at:new Date().toISOString(),reviewedEvidence:review.evidence};
            const {rows:[updated]}=await client.query(`UPDATE study_cash_payroll_reviews SET state='resolved',revision=revision+1,
                resolution=$3::jsonb WHERE id=$1 AND revision=$2::bigint AND state='pending' RETURNING revision::text`,
            [id,expectedRevision,JSON.stringify(resolution)]);
            if(!updated)throw fail('Tekshiruv yangilangan. Qayta yuklang',409);
            await client.query(`INSERT INTO study_group_events(group_id,kind,text,data,actor)
                VALUES($1,'payroll-refund-review','Qaytarimning asl oy maoshi tekshirildi',$2::jsonb,$3)`,
            [review.group_id,JSON.stringify({reviewId:id,month:review.earning_month,revision:updated.revision,
                outcome:'manual-reviewed',reason}),resolution.actor]);
            return {id,groupId:review.group_id,earningMonth:review.earning_month,state:'resolved',revision:updated.revision};
        });
    }
    async function confirm(input,user,actor) {
        authorize(user);await ensure();
        const reason=String(input.reason||'').trim().slice(0,500);
        if(reason.length<10)throw fail('Tasdiqlash sababini yozing (kamida 10 belgi)');
        return transaction(true,async client=>{
            // Same gate as attendance, academic settings, membership and cash.
            // Rate writes also serialize through KEY. Preview cannot go stale.
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[KEY]);
            const p=await loadPreview(client,String(input.groupId||''),input.month);
            if(p.pendingReviews.length)throw fail('Qaytarimning asl oy maoshi bo‘yicha ochiq tekshiruvi bor. Avval uni yakunlang',409);
            if(p.basis!==input.basis||p.previousId!==String(input.previousId||''))throw fail('Hisob ma’lumotlari yangilangan. Qayta ko‘rib tasdiqlang',409);
            if(p.reviews.length&&input.manualRows===undefined)throw fail('Qaytarimga tegishli oy maoshini aniq qo‘lda tekshirib tasdiqlang',409);
            let rows,source='calculated';
            if(input.manualRows!==undefined){
                source='manual-reviewed';
                if(!Array.isArray(input.manualRows)||!input.manualRows.length||input.manualRows.length>p.teachers.length)throw fail('Ustoz summalarini aniq kiriting');
                rows=input.manualRows.map(r=>{
                    if(!p.teachers.some(t=>t.id===r.teacherId)||r.amount===''||r.amount===null||typeof r.amount==='boolean'||!Number.isSafeInteger(Number(r.amount))||Number(r.amount)<0||Number(r.amount)>1000000000)
                        throw fail('Ustoz yoki aniq summa noto‘g‘ri');
                    return {groupId:p.groupId,groupName:p.groupName,teacherId:r.teacherId,mode:'manual-reviewed',amount:Number(r.amount),closed:p.closed,hours:p.hours};
                });
                if(new Set(rows.map(r=>r.teacherId)).size!==rows.length)throw fail('Bir ustoz ikki marta kiritilmasin');
            }else{
                if(!p.canCalculate)throw fail('Stavka yoki ustoz ulushlari tekshirilishi kerak. Aniq qo‘lda tasdiqdan foydalaning');
                rows=p.rows;
            }
            const version={id:randomUUID(),source,rows,reason,actor,at:new Date().toISOString(),basis:p.basis,facts:p.facts};
            await client.query(`INSERT INTO study_payroll_months(group_id,month,data) VALUES($1,$2,$3)
                ON CONFLICT(group_id,month) DO UPDATE SET data=EXCLUDED.data`,[p.groupId,p.month,JSON.stringify({versions:[...p.versions,version]})]);
            await client.query('INSERT INTO study_group_events(group_id,kind,text,data,actor) VALUES($1,$2,$3,$4,$5)',
                [p.groupId,'payroll-confirmed','Guruhning oylik maoshi tasdiqlandi',JSON.stringify({month:p.month,id:version.id,previousId:p.previousId,source,reason}),actor]);
            return {ok:true,id:version.id};
        });
    }
    return {config,save,retire,report,preview,resolveReview,confirm,ensure};
}
module.exports = { MODES, KEY, normalizeRule, validateRuleSet, calculateRule, calculateAssignedRule, canManage, createService };
