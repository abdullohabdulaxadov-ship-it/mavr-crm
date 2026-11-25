'use strict';
const {isDeepStrictEqual}=require('node:util');
const fail=()=>Object.assign(new Error('Talaba to‘lovi yoki qaytarishni eski kassa orqali o‘zgartirib bo‘lmaydi. Talaba profilidagi tasdiqlangan kassa amalidan foydalaning.'),
    {status:409,code:'LEGACY_CASH_LOCKED'});
const obj=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const paymentKeys=['id','studentId','platform','book','paid','debt','date'];
function verifyPayments(stored,incoming){
    if(!Array.isArray(stored)||!Array.isArray(incoming)||stored.length!==incoming.length)throw fail();
    const old=new Map();
    for(const item of stored){if(!obj(item)||typeof item.id!=='string'||old.has(item.id))throw fail();old.set(item.id,item);}
    const seen=new Set();
    for(const item of incoming){
        if(!obj(item)||typeof item.id!=='string'||seen.has(item.id)
            ||Object.keys(item).length!==paymentKeys.length||paymentKeys.some(key=>!Object.hasOwn(item,key))
            ||!isDeepStrictEqual(item,old.get(item.id)))throw fail();
        seen.add(item.id);
    }
}
const linkKey=/^(?:student|member|group|lead|payment|receipt|ledger|intent|sourceRef|sourcePaymentId|originalPaymentId|duplicateOfSourceId|canonical[A-Za-z0-9]*|refund[A-Za-z0-9]*)(?:Id)?$/i;
function linked(value,depth=0){
    if(depth>6)return true;
    if(Array.isArray(value))return value.some(item=>linked(item,depth+1));
    if(!obj(value))return false;
    return Object.entries(value).some(([key,item])=>linkKey.test(key)&&item!==null&&item!==''||linked(item,depth+1));
}
function protectedCash(item){
    return !obj(item)||linked(item)||item.type==='kirim'&&['sotuv','ichki-sotuv'].includes(item.category)
        ||typeof item.purpose==='string'&&/(?:refund|qaytarish|kurs to['‘’]?lovi)/i.test(item.purpose);
}
function verifyCashFlow(stored,incoming){
    if(!Array.isArray(stored)||!Array.isArray(incoming))throw fail();
    const old=new Map(),next=new Map();
    for(const [list,map] of [[stored,old],[incoming,next]])for(const item of list){
        if(!obj(item)||!['string','number'].includes(typeof item.id)||!String(item.id)||map.has(String(item.id)))throw fail();
        map.set(String(item.id),item);
    }
    for(const [id,item] of old)if(protectedCash(item)&&!isDeepStrictEqual(item,next.get(id)))throw fail();
    for(const [id,item] of next)if(protectedCash(item)&&!isDeepStrictEqual(item,old.get(id)))throw fail();
}
async function guardPatch(client,partial){
    if(partial.payments===undefined&&partial.cashFlow===undefined)return;
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['legacy-cash-state']);
    if(partial.payments!==undefined){
        const {rows}=await client.query('SELECT id,student_id,platform,book,paid,debt,date FROM payments ORDER BY id FOR UPDATE');
        verifyPayments(rows.map(r=>({id:r.id,studentId:r.student_id,platform:r.platform,book:r.book,paid:r.paid,debt:r.debt,date:r.date})),partial.payments);
    }
    if(partial.cashFlow!==undefined){
        const {rows}=await client.query("SELECT data FROM json_data WHERE key='cashFlow' FOR UPDATE");
        verifyCashFlow(rows[0]?.data??[],partial.cashFlow);
    }
}
module.exports={verifyPayments,verifyCashFlow,protectedCash,guardPatch};
