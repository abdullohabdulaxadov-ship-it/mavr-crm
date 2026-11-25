'use strict';
const fail=(message,status=400,code)=>Object.assign(new Error(message),{status,...(code?{code}:{})});
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const noteId=value=>typeof value==='string'&&/^[1-9]\d*$/.test(value)&&Number.isSafeInteger(Number(value));
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
function parseCreate(body){
    if(!record(body)||Object.keys(body).some(key=>!['text','groupId'].includes(key))
        ||typeof body.text!=='string'||body.text.length>2000||![null,undefined].includes(body.groupId)&&!validId(body.groupId)
        ||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.text)||!body.text.trim())throw fail('Eslatma matni yoki guruh noto‘g‘ri');
    return {text:body.text.trim(),groupId:body.groupId||null};
}
function parsePatch(body){
    if(!record(body)||Object.keys(body).some(key=>!['expectedRevision','pinned','hidden'].includes(key))
        ||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<1
        ||!['pinned','hidden'].some(key=>Object.hasOwn(body,key))
        ||['pinned','hidden'].some(key=>Object.hasOwn(body,key)&&typeof body[key]!=='boolean')
        ||body.hidden===true&&body.pinned===true)throw fail('Eslatma tahriri noto‘g‘ri');
    return {expectedRevision:body.expectedRevision,...(Object.hasOwn(body,'pinned')?{pinned:body.pinned}:{}),
        ...(Object.hasOwn(body,'hidden')?{hidden:body.hidden}:{})};
}
const managers=new Set(['admin','rop','boshliq']);
function authorize(studentId,user){
    if(!user?.id||!validId(user.id))throw fail('Avtorizatsiya talab qilinadi',401);
    if(!managers.has(user.role)&&user.role!=='teacher')throw fail('Eslatmalarga ruxsat yo‘q',403);
    if(!validId(studentId))throw fail('Talaba IDsi noto‘g‘ri');
}
function createService({pool,groups}){
    const snapshot=row=>({id:row.id,studentId:row.student_id,groupId:row.group_id,
        text:row.text,author:row.actor||null,createdAt:row.created_at?.toISOString?.()||row.created_at,
        pinned:row.data?.pinned===true,hidden:row.data?.hidden===true,
        revision:Number(row.data?.revision)||1,visibility:row.data?.visibility||'staff',
        canEdit:true});
    async function scope(client,studentId,groupId,user){
        if(user.role==='teacher'&&!groupId)throw fail('Ustoz uchun guruhni ko‘rsating',403);
        const {rows:[student]}=await client.query('SELECT id FROM students WHERE id=$1',[studentId]);
        if(!student)throw fail('Talaba topilmadi',404);
        if(!groupId)return;
        const {rows:[group]}=await client.query('SELECT id,data FROM study_groups WHERE id=$1 AND deleted_at IS NULL',[groupId]);
        if(!group)throw fail('Guruh topilmadi',404);
        if(user.role==='teacher'){
            const hrIds=await groups.hrIdsForUser(client,user.id);
            if(!Array.isArray(hrIds)||hrIds.length!==1||![group.data?.teacherId,group.data?.secondTeacherId].includes(hrIds[0]))
                throw fail('Guruh sizga biriktirilmagan',403);
        }
        const {rows:[member]}=await client.query('SELECT id FROM study_group_members WHERE student_id=$1 AND group_id=$2 LIMIT 1',[studentId,groupId]);
        if(!member)throw fail('Talaba bu guruhda topilmadi',user.role==='teacher'?403:404);
    }
    async function run(work,readOnly=false){
        const client=await pool.connect();
        try{
            await client.query(readOnly?'BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
            await client.query("SET LOCAL statement_timeout='10s'");
            if(!readOnly){await client.query("SET LOCAL lock_timeout='5s'");
                await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['study-group-writes']);}
            const result=await work(client);await client.query('COMMIT');return result;
        }catch(err){await client.query('ROLLBACK').catch(()=>{});throw err;}
        finally{client.release();}
    }
    async function list(studentId,user,query={}){
        authorize(studentId,user);
        if(!record(query)||Object.keys(query).some(k=>!['groupId','page','pageSize','includeHidden'].includes(k))
            ||query.groupId!==undefined&&!validId(query.groupId)
            ||query.includeHidden!==undefined&&query.includeHidden!=='1')throw fail('Eslatma filtri noto‘g‘ri');
        const page=query.page===undefined?1:Number(query.page),pageSize=query.pageSize===undefined?25:Number(query.pageSize);
        if(query.page!==undefined&&!/^[1-9]\d*$/.test(query.page)||query.pageSize!==undefined&&!/^[1-9]\d*$/.test(query.pageSize)
            ||!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100
            ||query.includeHidden==='1'&&user.role==='teacher')throw fail('Eslatma filtri noto‘g‘ri',user.role==='teacher'&&query.includeHidden==='1'?403:400);
        if(user.role==='teacher'&&!query.groupId)throw fail('Ustoz uchun guruhni ko‘rsating',403);
        return run(async client=>{
            await scope(client,studentId,query.groupId||null,user);
            const params=[studentId,query.groupId||null,user.role==='teacher',query.includeHidden==='1',pageSize,(page-1)*pageSize];
            const where=`student_id=$1 AND kind='profile-note'
                AND ($2::text IS NULL OR group_id=$2)
                AND (NOT $3::boolean OR (group_id=$2 AND data->>'visibility'='academic'))
                AND ($4::boolean OR COALESCE(data->>'hidden','false')<>'true')`;
            const {rows:[count]}=await client.query(`SELECT count(*)::int AS n FROM study_group_events WHERE ${where}`,params.slice(0,4));
            const {rows}=await client.query(`SELECT id::text,student_id,group_id,text,data,actor,created_at
                FROM study_group_events WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT $5 OFFSET $6`,params);
            return {studentId,actorId:user.id,page,pageSize,total:count.n,notes:rows.map(row=>({...snapshot(row),
                canEdit:user.role!=='teacher'||row.data?.actorId===user.id}))};
        },true);
    }
    async function add(studentId,body,user,key){
        authorize(studentId,user);const input=parseCreate(body);
        if(user.role==='teacher'&&!input.groupId)throw fail('Ustoz uchun guruhni ko‘rsating',403);
        if(!uuid(key))throw fail('Eslatma so‘rovi kaliti noto‘g‘ri');
        const intentKey=key.toLowerCase();
        return run(async client=>{
            await scope(client,studentId,input.groupId,user);
            const {rows:[prior]}=await client.query(`SELECT id::text,student_id,group_id,text,data,actor,created_at
                FROM study_group_events WHERE kind='profile-note' AND data->>'actorId'=$1
                  AND data->>'intentKey'=$2 FOR UPDATE`,[user.id,intentKey]);
            if(prior){
                if(prior.student_id!==studentId||prior.group_id!==input.groupId||prior.text!==input.text)
                    throw fail('Eslatma so‘rovi kaliti boshqa ma’lumotga ishlatilgan',409,'NOTE_INTENT_CONFLICT');
                return snapshot(prior);
            }
            const {rows:[actor]}=await client.query('SELECT name FROM users WHERE id=$1',[user.id]);
            if(!actor)throw fail('CRM akkaunti topilmadi',401);
            const data={revision:1,pinned:false,hidden:false,visibility:input.groupId?'academic':'staff',actorId:user.id,intentKey};
            const {rows:[row]}=await client.query(`INSERT INTO study_group_events(student_id,group_id,kind,text,data,actor)
                VALUES($1,$2,'profile-note',$3,$4::jsonb,$5) RETURNING id::text,student_id,group_id,text,data,actor,created_at`,
            [studentId,input.groupId,input.text,JSON.stringify(data),actor.name||'']);
            return snapshot(row);
        });
    }
    async function patch(studentId,id,body,user){
        authorize(studentId,user);
        if(!noteId(id))throw fail('Eslatma IDsi noto‘g‘ri');
        const input=parsePatch(body);
        return run(async client=>{
            const {rows:[row]}=await client.query(`SELECT id::text,student_id,group_id,text,data,actor,created_at
                FROM study_group_events WHERE id=$1 AND student_id=$2 AND kind='profile-note' FOR UPDATE`,[id,studentId]);
            if(!row)throw fail('Eslatma topilmadi',404);
            await scope(client,studentId,row.group_id,user);
            if(user.role==='teacher'&&(row.data?.visibility!=='academic'||row.data?.actorId!==user.id))
                throw fail('Eslatmani tahrirlashga ruxsat yo‘q',403);
            if(Number(row.data?.revision)!==input.expectedRevision)throw fail('Eslatma yangilangan. Qayta tekshiring.',409,'NOTE_STALE');
            const next={...row.data,...(Object.hasOwn(input,'pinned')?{pinned:input.pinned}:{}),
                ...(Object.hasOwn(input,'hidden')?{hidden:input.hidden}:{}),revision:input.expectedRevision+1};
            if(next.hidden)next.pinned=false;
            if(next.pinned===row.data?.pinned&&next.hidden===row.data?.hidden)return snapshot(row);
            const {rows:[actor]}=await client.query('SELECT name FROM users WHERE id=$1',[user.id]);
            if(!actor)throw fail('CRM akkaunti topilmadi',401);
            const {rows:[updated]}=await client.query(`UPDATE study_group_events SET data=$2::jsonb WHERE id=$1
                RETURNING id::text,student_id,group_id,text,data,actor,created_at`,[id,JSON.stringify(next)]);
            await client.query(`INSERT INTO study_group_events(student_id,group_id,kind,text,data,actor)
                VALUES($1,$2,'profile-note-state','',$3::jsonb,$4)`,
            [studentId,row.group_id,JSON.stringify({noteId:id,actorId:user.id,
                before:{pinned:row.data.pinned,hidden:row.data.hidden,revision:row.data.revision},
                after:{pinned:next.pinned,hidden:next.hidden,revision:next.revision}}),actor.name||'']);
            return snapshot(updated);
        });
    }
    return {list,add,patch};
}
module.exports={parseCreate,parsePatch,createService,validId,noteId,fail};
