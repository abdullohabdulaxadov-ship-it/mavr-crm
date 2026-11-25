(function(root,factory){
    const api=factory(typeof module==='object'&&module.exports?require('./studentProfileView'):root.StudentProfileView);
    if(typeof module==='object'&&module.exports)module.exports=api;else root.StudentArchiveView=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(profileView){
    'use strict';
    const {esc}=profileView;
    const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
    const revision=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value);
    const reasons=["O'qishni tashladi","Boshqa o'quv markaziga o'tdi",'Narx qimmatlik qildi',"Vaqt to'g'ri kelmadi",'Uzoqlik qildi',"O'qishni tugatdi",'Boshqa'];
    function choices(data){
        if(!id(data?.student?.id)||!Array.isArray(data.groups))return [];
        return data.groups.flatMap(group=>id(group.id)&&Array.isArray(group.memberships)
            ?group.memberships.filter(m=>id(m.id)&&revision(m.revision)&&['active','frozen'].includes(m.status))
                .map(m=>({groupId:group.id,groupName:group.name||group.id,memberId:m.id,
                    revision:m.revision,status:m.status})):[]);
    }
    function render(data,available){
        if(!id(data?.student?.id)||!/^\d{4}-\d{2}-\d{2}$/.test(data.today)||!Array.isArray(available))throw Error('Arxiv ma’lumoti noto‘g‘ri');
        return `<p class="sp-muted">${esc(data.student.name||data.student.id)} uchun faqat belgilangani arxivlanadi. Talaba profili, eski to‘lovlar va boshqa guruhlar saqlanadi.</p>
            <form data-sa-form><fieldset><legend>Ta’sirlanadigan guruh a’zoliklari</legend>
                ${available.map((item,index)=>`<label class="sa-choice"><input type="checkbox" name="membership" value="${index}">
                    <span>${esc(item.groupName)} · ${item.status==='frozen'?'Muzlatilgan':'Faol'}</span></label>`).join('')}
            </fieldset><label>Sabab<select name="reason" required><option value="">Sababni tanlang</option>
                ${reasons.map(reason=>`<option value="${esc(reason)}">${esc(reason)}</option>`).join('')}</select></label>
                <label>Oxirgi dars sanasi<input type="date" name="date" value="${esc(data.today)}" max="${esc(data.today)}" required></label>
                <label>Izoh (ixtiyoriy)<textarea name="note" maxlength="500" rows="3"></textarea></label>
                <p role="alert" data-sa-error tabindex="-1" hidden></p>
                <button type="submit" class="sp-primary" data-sa-submit>Tanlanganlarni arxivlash</button></form>`;
    }
    return {choices,render,reasons,id};
});
