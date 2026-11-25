(function(root,factory){
    const api=factory(typeof module==='object'&&module.exports?require('./studentProfileView'):root.StudentProfileView);
    if(typeof module==='object'&&module.exports)module.exports=api;else root.StudentNotesView=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(profile){
    'use strict';
    const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
    const numericId=value=>typeof value==='string'&&/^[1-9]\d*$/.test(value);
    const {esc,dateTime}=profile;
    function valid(data,studentId){
        return data?.studentId===studentId&&id(data.actorId)&&Number.isSafeInteger(data.page)&&data.page>=1
            &&Number.isSafeInteger(data.pageSize)&&data.pageSize>=1&&data.pageSize<=100
            &&Number.isSafeInteger(data.total)&&data.total>=0&&Array.isArray(data.notes)&&data.notes.length<=data.pageSize
            &&data.notes.every(n=>numericId(n.id)&&n.studentId===studentId&&(n.groupId===null||id(n.groupId))
                &&typeof n.text==='string'&&n.text.length<=2000&&(n.author===null||typeof n.author==='string')
                &&typeof n.createdAt==='string'&&Number.isFinite(Date.parse(n.createdAt))
                &&typeof n.pinned==='boolean'&&typeof n.hidden==='boolean'
                &&Number.isSafeInteger(n.revision)&&n.revision>=1&&['academic','staff'].includes(n.visibility)
                &&typeof n.canEdit==='boolean');
    }
    function render(data,{groups=[],canAdd=false,requireGroup=false,selectedGroup=null}={}){
        const safeGroups=Array.isArray(groups)?groups.filter(g=>id(g.id)):[];
        return `<div class="sn-content"><p role="status" data-sn-status></p>
            ${requireGroup&&safeGroups.length>1?`<label>Guruh eslatmalari<select data-sn-filter>
                ${safeGroups.map(g=>`<option value="${esc(g.id)}"${g.id===selectedGroup?' selected':''}>${esc(g.name||g.id)}</option>`).join('')}</select></label>`:''}
            ${canAdd?`<form data-sn-create><fieldset><legend>Yangi eslatma</legend>
                <label>Guruh<select name="groupId"${requireGroup?' required':''}><option value="">${requireGroup?'Guruhni tanlang':'Umumiy eslatma'}</option>
                ${safeGroups.map(g=>`<option value="${esc(g.id)}">${esc(g.name||g.id)}</option>`).join('')}</select></label>
                <label>Matn<textarea name="text" maxlength="2000" rows="4" required></textarea></label></fieldset>
                <p class="sp-muted">Izoh moliyaviy chegirma yoki qarzni avtomatik o‘zgartirmaydi.</p>
                <p role="alert" data-sn-error tabindex="-1" hidden></p>
                <button type="submit" class="sp-primary" data-sn-create-submit>Eslatmani saqlash</button></form>`:''}
            <section aria-labelledby="sn-list-title"><h3 id="sn-list-title">Eslatmalar</h3>
            ${data.notes.length?data.notes.map(n=>`<article class="sn-item">
                <p><strong>${n.groupId?esc(safeGroups.find(g=>g.id===n.groupId)?.name||n.groupId):'Umumiy'}</strong>
                    ${n.pinned?'<span class="sn-badge">Mahkamlangan</span>':''}
                    ${n.hidden?'<span class="sn-badge">Yashirilgan</span>':''}</p>
                <p class="sn-text">${esc(n.text)}</p><p class="sp-muted">${esc(n.author||'Muallif noma’lum')} · ${esc(dateTime(n.createdAt))}</p>
                ${n.canEdit&&!n.hidden?`<div class="sn-actions"><button type="button" data-sn-pin="${esc(n.id)}" data-sn-revision="${n.revision}" data-sn-next="${!n.pinned}">${n.pinned?'Mahkamlashni bekor qilish':'Mahkamlash'}</button>
                    <button type="button" data-sn-hide="${esc(n.id)}" data-sn-revision="${n.revision}">Yashirish</button></div>`:''}
                </article>`).join(''):'<p role="status">Eslatma yo‘q.</p>'}
                <nav aria-label="Eslatma sahifalari"><button type="button" data-sn-page="prev"${data.page===1?' disabled':''}>Oldingi</button>
                    <span>${data.page}</span><button type="button" data-sn-page="next"${data.page*data.pageSize>=data.total?' disabled':''}>Keyingi</button></nav>
            </section></div>`;
    }
    return {valid,render,esc,id,numericId};
});
