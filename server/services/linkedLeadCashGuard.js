'use strict';
const {isDeepStrictEqual}=require('node:util');
const financialKey=/^(?:payment.*|paidAmount|debtAmount|actualAmount|totalAmount|closedDate|lastPaymentDate|nextPaymentDate|previousPayment|sourcePaymentId|sourceRef|duplicateOfSourceId|canonical.*|receipt.*|refund.*|noDebtConfirmed)$/i;
const cashError=()=>Object.assign(new Error('Talabaning bog‘langan lid yoki to‘lov dalilini eski o‘quvchi ro‘yxati orqali o‘zgartirib bo‘lmaydi.'),
    {status:409,code:'STUDENT_CASH_LOCKED'});
const leadError=()=>Object.assign(new Error('O‘quvchiga bog‘langan lidning eski to‘lov dalilini o‘zgartirib bo‘lmaydi. Talaba kassa profilidan foydalaning.'),
    {status:409,code:'LINKED_LEAD_CASH_LOCKED'});
const conversionError=(code)=>Object.assign(new Error('Lidning to‘lov bosqichi kanonik talaba va kassa orqali boshqariladi.'),
    {status:409,code});
function verifyLeadConversionTransition(before,after,options={}){
    const old=before&&typeof before==='object'?before:{};
    const next=after&&typeof after==='object'?after:{};
    // 2026-12-21: canonicalDemotion — «Darsga yozildi» o'quvchisini bosqich orqaga qaytarilganda vaqtinchalikka qaytarish (studentEnroll.deactivateInTx)
    const demote=options.canonicalDemotion===true&&!next.activeStudentId;
    if(old.activeStudentId&&old.activeStudentId!==next.activeStudentId&&!demote)
        throw conversionError('CANONICAL_PROMOTION_REQUIRED');
    if(!isDeepStrictEqual(old.activeStudentId,next.activeStudentId)
        ||!isDeepStrictEqual(old.activeSelection,next.activeSelection)){
        if(options.canonicalPromotion!==true&&!demote)throw conversionError('CANONICAL_PROMOTION_REQUIRED');
    }
    if(old.status===next.status)return;
    if(next.status==='tolov-jarayonida'&&(
        options.canonicalPromotion!==true||typeof next.activeStudentId!=='string'||!next.activeStudentId
        ||typeof next.activeSelection?.groupId!=='string'||!next.activeSelection.groupId
        ||typeof next.activeSelection?.startDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(next.activeSelection.startDate)))
        throw conversionError('CANONICAL_PROMOTION_REQUIRED');
    if(next.status==='tolov-yopildi'&&(
        options.canonicalCashClose!==true||old.status!=='tolov-jarayonida'
        ||typeof next.activeStudentId!=='string'||!next.activeStudentId))
        throw conversionError('CANONICAL_CASH_REQUIRED');
}
function verifyLinkedLead(before,after,isLinked){
    if(!isLinked)return;
    const previous=before&&typeof before==='object'?before:{};
    const next=after&&typeof after==='object'?after:{};
    for(const key of new Set([...Object.keys(previous),...Object.keys(next)])){
        if(financialKey.test(key)&&!isDeepStrictEqual(previous[key],next[key])){
            throw leadError();
        }
    }
}
function verifyLeadDeletion(before,isLinked){
    if(isLinked&&before&&Object.keys(before).some(key=>financialKey.test(key)&&before[key]!=null&&before[key]!==''))throw leadError();
}
async function checkLeadDeletion(client,leadId,before){
    const {rows}=await client.query("SELECT id FROM students WHERE extra_data->'leadRef'->>'id'=$1 LIMIT 1",[leadId]);
    verifyLeadDeletion(before,rows.length>0);
}
async function checkLeadAgainstStudentLinks(client,leadId,before,after){
    const {rows}=await client.query(`SELECT id FROM students
        WHERE extra_data->'leadRef'->>'id'=$1 OR id=$2 LIMIT 1`,
    [leadId,before?.studentId||after?.studentId||'']);
    verifyLinkedLead(before,after,rows.length>0);
}
function verifyStudents(stored,incoming,ledgerStudentIds=new Set()){
    if(!Array.isArray(stored)||!Array.isArray(incoming))throw cashError();
    const old=new Map(),next=new Map();
    for(const [items,map] of [[stored,old],[incoming,next]])for(const item of items){
        if(!item||typeof item!=='object'||Array.isArray(item)||typeof item.id!=='string'||!item.id||map.has(item.id))throw cashError();
        map.set(item.id,item);
    }
    for(const [id,before] of old){
        const after=next.get(id);
        const hadLink=typeof before.leadRef?.id==='string'&&before.leadRef.id.length>0;
        if(!after){
            if(hadLink||before.canonicalRecord===true||ledgerStudentIds.has(id)||Object.keys(before).some(key=>financialKey.test(key)&&before[key]!=null))throw cashError();
            continue;
        }
        if(before.canonicalRecord===true&&!isDeepStrictEqual(before,after))throw cashError();
        if(hadLink&&!isDeepStrictEqual(before.leadRef,after.leadRef))throw cashError();
        for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
            if(financialKey.test(key)&&!isDeepStrictEqual(before[key],after[key]))throw cashError();
        }
    }
    for(const [id,after] of next)if(!old.has(id)&&Object.keys(after).some(key=>financialKey.test(key)&&after[key]!=null))throw cashError();
}
module.exports={verifyLinkedLead,verifyStudents,verifyLeadDeletion,verifyLeadConversionTransition,
    checkLeadAgainstStudentLinks,checkLeadDeletion,financialKey};
