'use strict';
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const phone = value => {
    let digits=String(value||'').replace(/\D/g,'');
    if(digits.length===9)digits='998'+digits;
    return /^998\d{9}$/.test(digits)?digits:'';
};
const digest = value => createHash('sha256').update(String(value)).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
const identity = value => /^\d{1,16}$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value)>0;
const samePrivate = m => m?.chat?.type==='private' && identity(m?.from?.id) && String(m.chat.id)===String(m.from.id) && !m.from.is_bot;
const selfContact = m => samePrivate(m) && identity(m.contact?.user_id) && String(m.contact.user_id)===String(m.from.id) && Boolean(phone(m.contact.phone_number));
const fail = (message,status=400)=>Object.assign(new Error(message),{status});
const admin = user => {if(!['admin','boshliq'].includes(user?.role))throw fail('Ota-ona ulanishini faqat admin boshqaradi',403);};

const instances=new WeakMap();
function createService({pool}) {
    if(instances.has(pool))return instances.get(pool);
    let ready;
    async function run(fn) {
        const client=await pool.connect();
        try { await client.query('BEGIN');const result=await fn(client);await client.query('COMMIT');return result; }
        catch(err){await client.query('ROLLBACK').catch(()=>{});throw err;}
        finally{client.release();}
    }
    function ensureSchema() {
        if(!ready)ready=run(async c=>{await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['study-parent-schema']);await c.query(require('./studyParentSchema'));})
            .catch(err=>{ready=null;throw err;});
        return ready;
    }
    async function tx(fn){await ensureSchema();return run(fn);}
    async function lockStudent(c,id) {
        const {rows}=await c.query('SELECT id,extra_data FROM students WHERE id=$1 FOR UPDATE',[id]);
        if(!rows[0])throw fail('O‘quvchi topilmadi',404);
        await c.query('INSERT INTO study_parent_revisions(student_id) VALUES($1) ON CONFLICT DO NOTHING',[id]);
        const meta=await c.query('SELECT revision FROM study_parent_revisions WHERE student_id=$1',[id]);
        const number=phone(rows[0].extra_data?.parentPhone);
        return {id,number,phoneHash:number?digest(number):'',revision:String(meta.rows[0].revision)};
    }
    const audit=(c,student,action,actor,data={})=>c.query('INSERT INTO study_parent_audit(student_id,action,actor,data) VALUES($1,$2,$3,$4)',[student,action,String(actor||'Tizim').slice(0,120),JSON.stringify(data)]);
    async function issue(studentId,user,actor) {
        admin(user);
        return tx(async c=>{
            const student=await lockStudent(c,studentId);
            if(!student.number)throw fail('Avval ota-onaning to‘liq telefon raqamini kiriting');
            await c.query('UPDATE study_parent_invites SET revoked_at=now() WHERE student_id=$1 AND revoked_at IS NULL AND consumed_at IS NULL',[studentId]);
            const token=newToken(),id=randomUUID();
            const {rows}=await c.query(`INSERT INTO study_parent_invites(id,student_id,token_hash,phone_hash,revision,expires_at,created_by)
                VALUES($1,$2,$3,$4,$5,now()+interval '15 minutes',$6) RETURNING expires_at`,[id,studentId,digest(token),student.phoneHash,student.revision,String(actor||user.id).slice(0,120)]);
            await audit(c,studentId,'invite-issued',actor,{inviteId:id});
            return {token,expiresAt:rows[0].expires_at};
        });
    }
    async function status(studentId,user) {
        admin(user);
        return tx(async c=>{
            const student=await lockStudent(c,studentId);
            const {rows}=await c.query('SELECT verified_at FROM study_parent_links WHERE student_id=$1 AND active AND revision=$2 AND phone_hash=$3',[studentId,student.revision,student.phoneHash]);
            const pending=await c.query('SELECT expires_at FROM study_parent_invites WHERE student_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now() AND revision=$2',[studentId,student.revision]);
            return {linked:Boolean(rows.length),verifiedAt:rows[0]?.verified_at||null,pending:Boolean(pending.rows.length),expiresAt:pending.rows[0]?.expires_at||null};
        });
    }
    async function revoke(studentId,user,actor) {
        admin(user);
        return tx(async c=>{await lockStudent(c,studentId);await c.query('SELECT study_parent_revoke($1)',[studentId]);await audit(c,studentId,'revoked',actor);return{ok:true};});
    }
    async function session(c,m,flow,inviteId=null) {
        const {rows}=await c.query(`INSERT INTO study_parent_sessions(telegram_id,chat_id,flow,invite_id,version,expires_at)
            VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes') ON CONFLICT(telegram_id) DO UPDATE SET
            chat_id=EXCLUDED.chat_id,flow=EXCLUDED.flow,invite_id=EXCLUDED.invite_id,version=EXCLUDED.version,expires_at=EXCLUDED.expires_at,
            starts=CASE WHEN study_parent_sessions.last_start>now()-interval '10 minutes' THEN study_parent_sessions.starts+1 ELSE 1 END,last_start=now()
            WHERE study_parent_sessions.starts<5 OR study_parent_sessions.last_start<=now()-interval '10 minutes' RETURNING version`,
            [String(m.from.id),String(m.chat.id),flow,inviteId,randomUUID()]);
        return {ok:Boolean(rows.length)};
    }
    async function begin(m,token) {
        if(!samePrivate(m)||!/^[A-Za-z0-9_-]{43}$/.test(String(token)))return{ok:false};
        return tx(async c=>{
            const found=await c.query('SELECT student_id FROM study_parent_invites WHERE token_hash=$1',[digest(token)]);
            if(!found.rows[0])return{ok:false};
            const student=await lockStudent(c,found.rows[0].student_id);
            const {rows}=await c.query('SELECT *,expires_at>now() AS fresh FROM study_parent_invites WHERE token_hash=$1 FOR UPDATE',[digest(token)]);
            const invite=rows[0];
            if(!invite?.fresh||invite.revoked_at||invite.consumed_at||String(invite.revision)!==student.revision||invite.phone_hash!==student.phoneHash)return{ok:false};
            return session(c,m,'parent',invite.id);
        });
    }
    async function crmIntent(m) {
        if(!samePrivate(m))return{ok:false};
        return tx(c=>session(c,m,'crm'));
    }
    async function cancel(m) {
        if(!samePrivate(m))return{ok:false};
        return tx(async c=>{await c.query("UPDATE study_parent_sessions SET flow='none',expires_at=now() WHERE telegram_id=$1",[String(m.from.id)]);return{ok:true};});
    }
    async function verifyContact(m) {
        if(!selfContact(m))return{handled:true,code:'self-contact-required'};
        await ensureSchema();
        const {rows}=await pool.query('SELECT *,expires_at>now() AS fresh FROM study_parent_sessions WHERE telegram_id=$1',[String(m.from.id)]);
        const pending=rows[0];
        if(pending?.flow==='crm'&&pending.fresh)return{handled:false};
        if(!pending||pending.flow!=='parent'||!pending.fresh||!pending.invite_id)return{handled:true,code:'start-required'};
        return tx(async c=>{
            const found=await c.query('SELECT student_id FROM study_parent_invites WHERE id=$1',[pending.invite_id]);
            if(!found.rows[0])return{handled:true,code:'expired'};
            const student=await lockStudent(c,found.rows[0].student_id);
            const invitation=await c.query('SELECT *,expires_at>now() AS fresh FROM study_parent_invites WHERE id=$1 FOR UPDATE',[pending.invite_id]);
            const current=await c.query('SELECT *,expires_at>now() AS fresh FROM study_parent_sessions WHERE telegram_id=$1 FOR UPDATE',[String(m.from.id)]);
            const invite=invitation.rows[0],s=current.rows[0];
            if(!s?.fresh||s.version!==pending.version||s.flow!=='parent'||s.invite_id!==invite?.id||!invite?.fresh||invite.revoked_at||invite.consumed_at||String(invite.revision)!==student.revision||invite.phone_hash!==student.phoneHash)
                return{handled:true,code:'expired'};
            const attempts=Number(invite.attempts?.[String(m.from.id)]||0);
            if(attempts>=5||invite.total_attempts>=20)return{handled:true,code:'attempt-limit'};
            await c.query('UPDATE study_parent_invites SET attempts=jsonb_set(attempts,ARRAY[$2::text],to_jsonb($3::int)),total_attempts=total_attempts+1 WHERE id=$1',[invite.id,String(m.from.id),attempts+1]);
            if(digest(phone(m.contact.phone_number))!==student.phoneHash)return{handled:true,code:'phone-mismatch'};
            await c.query('UPDATE study_parent_links SET active=false,revoked_at=now() WHERE student_id=$1 AND active',[student.id]);
            const linkId=randomUUID();
            await c.query('INSERT INTO study_parent_links(id,student_id,telegram_id,chat_id,phone_hash,revision,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',
                [linkId,student.id,String(m.from.id),String(m.chat.id),student.phoneHash,student.revision,invite.created_by]);
            await c.query('UPDATE study_parent_invites SET consumed_at=now() WHERE id=$1',[invite.id]);
            await c.query("UPDATE study_parent_sessions SET expires_at=now(),flow='parent' WHERE telegram_id=$1 AND version=$2",[String(m.from.id),pending.version]);
            await audit(c,student.id,'verified','Telegram ota-ona',{linkId});
            return{handled:true,code:'linked'};
        });
    }
    async function hasLink(m) {
        if(!samePrivate(m))return false;
        await ensureSchema();
        const {rows}=await pool.query(`SELECT 1 FROM study_parent_links l JOIN students s ON s.id=l.student_id
            JOIN study_parent_revisions r ON r.student_id=l.student_id AND r.revision=l.revision
            WHERE l.telegram_id=$1 AND l.active`,[String(m.from.id)]);
        return Boolean(rows.length);
    }
    async function withRecipient(studentId,send,deliveryClient=null,beforeResolve=null) {
        const resolve=async c=>{
            if(beforeResolve)await beforeResolve(c);
            const student=await lockStudent(c,studentId);
            const {rows}=await c.query('SELECT id,chat_id,revision FROM study_parent_links WHERE student_id=$1 AND active AND revision=$2 AND phone_hash=$3 FOR UPDATE',[studentId,student.revision,student.phoneHash]);
            if(!rows[0])return false;
            // Hold the student row lock through provider acceptance: a queued,
            // stale recipient cannot survive revocation/phone-change checks.
            await send({id:rows[0].id,chatId:rows[0].chat_id,revision:String(rows[0].revision)});
            return true;
        };
        if(!deliveryClient)return tx(resolve);
        // Delivery already holds a session-level intent lock on this client.
        // Reuse it so concurrent sends cannot exhaust the pool waiting for a
        // second connection while keeping the durable intent outside rollback.
        await ensureSchema();
        await deliveryClient.query('BEGIN');
        try{const result=await resolve(deliveryClient);await deliveryClient.query('COMMIT');return result;}
        catch(err){await deliveryClient.query('ROLLBACK').catch(()=>{});throw err;}
    }
    const api={ensureSchema,issue,status,revoke,begin,crmIntent,cancel,verifyContact,hasLink,withRecipient};
    instances.set(pool,api);return api;
}
module.exports={phone,digest,newToken,selfContact,samePrivate,identity,createService};
