(function(root,factory){
    const api=factory(typeof module==='object'&&module.exports?require('./studentArchiveView'):root.StudentArchiveView);
    if(typeof module==='object'&&module.exports)module.exports=api;
    else{
        root.StudentArchive=api.createController({document:root.document,
            version:root.document.querySelector('meta[name="crm-client-version"]')?.content||'',
            request:(url,options)=>apiFetch(url,options),confirm:message=>root.confirm(message),
            onSaved:id=>{
                root.dispatchEvent(new CustomEvent('student-archive-saved',{detail:{studentId:id}}));
                if(root.location.pathname===`/students/${encodeURIComponent(id)}`)
                    root.StudentProfiles.loadProfile(id,new URLSearchParams(root.location.search).get('month')||'');
            }});
        root.addEventListener('pagehide',()=>root.StudentArchive.clear());
    }
})(typeof globalThis!=='undefined'?globalThis:this,function(view){
    'use strict';
    function createController({document,version,request,confirm=()=>false,onSaved=()=>{}}){
        let dialog,studentId,available=[],opener,saving=false,blocked=false;
        const find=selector=>dialog.querySelector(selector);
        function ensure(){
            if(dialog)return;
            dialog=document.createElement('dialog');dialog.className='sp-quick sr-dialog sc-dialog sa-dialog';
            dialog.setAttribute('aria-labelledby','sa-title');
            dialog.innerHTML='<div class="sp-dialog-head"><h2 id="sa-title">Talaba a’zoligini arxivlash</h2><button type="button" class="sp-close" data-sa-close aria-label="Arxiv oynasini yopish">✕</button></div><div data-sa-body></div>';
            document.body.appendChild(dialog);
            find('[data-sa-close]').onclick=()=>{if(!saving)dialog.close();};
            dialog.addEventListener('cancel',event=>{event.preventDefault();if(!saving)dialog.close();});
            dialog.addEventListener('close',()=>{find('[data-sa-body]').innerHTML='';available=[];blocked=false;
                (opener?.isConnected?opener:document.querySelector?.('[data-sp-heading]'))?.focus();});
        }
        function error(message){const target=find('[data-sa-error]');target.hidden=false;target.textContent=message;target.focus();}
        function busy(value){find('[data-sa-close]').disabled=value;
            find('[data-sa-form]')?.querySelectorAll('input,select,textarea,button').forEach(el=>{el.disabled=value||blocked;});}
        async function submit(){
            if(saving||blocked||!dialog.open)return;
            const form=find('[data-sa-form]');
            const selected=[...form.querySelectorAll('input[name="membership"]:checked')].map(el=>available[Number(el.value)]).filter(Boolean);
            if(!selected.length){error('Kamida bitta guruh a’zoligini belgilang.');return;}
            const reason=form.elements.reason.value,date=form.elements.date.value,note=form.elements.note.value.trim();
            if(!view.reasons.includes(reason)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)||date>form.elements.date.max
                ||note.length>500||/[\x00-\x1f\x7f]/.test(note)){error('Sabab, sana yoki izohni tekshiring.');return;}
            if(!confirm(`${selected.map(item=>item.groupName).join(', ')} — ${selected.length} ta a’zolik arxivlanadi. Talaba va eski to‘lovlar saqlanadi. Davom etasizmi?`))return;
            const payload={reason,note,date,memberships:selected.map(item=>({groupId:item.groupId,memberId:item.memberId,revision:item.revision}))};
            saving=true;busy(true);
            try{
                const result=await request(`/api/students/${encodeURIComponent(studentId)}/archive`,{method:'POST',
                    headers:{'X-Client-Version':version},body:JSON.stringify(payload)});
                const expected=new Set(payload.memberships.map(item=>`${item.groupId}:${item.memberId}`));
                if(result?.studentId!==studentId||!Array.isArray(result.affected)||result.affected.length!==expected.size
                    ||!result.auditId||result.affected.some(item=>item.status!=='archived'||!expected.delete(`${item.groupId}:${item.memberId}`))
                    ||expected.size)throw Error('Arxiv tasdig‘i mos kelmadi. Profilni yangilab tekshiring.');
                dialog.close();Promise.resolve().then(()=>onSaved(studentId)).catch(()=>{});
            }catch(err){blocked=true;error(err.status===409?'A’zolik o‘zgargan yoki amal natijasi noma’lum. Profilni yangilab tekshiring.'
                :err.status===403?'Bu amal uchun ruxsat yo‘q.':'Arxiv natijasi noma’lum. Qayta yubormang; profilni yangilab tekshiring.');}
            finally{saving=false;busy(false);}
        }
        function open(id,data,trigger=document.activeElement,target=null){
            if(!view.id(id)||data?.student?.id!==id||data.permissions?.canArchive!==true||saving)return;
            ensure();available=view.choices(data);if(!available.length)return;
            const selectedIndex=target===null?-1:available.findIndex(item=>item.groupId===target.groupId&&item.memberId===target.memberId);
            if(target!==null&&selectedIndex<0)return;
            studentId=id;opener=trigger;blocked=false;
            if(!/^[a-f0-9]{8}$/.test(version)){
                if(!dialog.open)dialog.showModal();find('[data-sa-body]').innerHTML='<p role="alert">Sahifa versiyasi aniqlanmadi. Sahifani yangilang.</p>';return;
            }
            find('[data-sa-body]').innerHTML=view.render(data,available);
            find('[data-sa-form]').onsubmit=event=>{event.preventDefault();submit();};
            const selection=selectedIndex<0?find('input[name="membership"]'):find(`input[name="membership"][value="${selectedIndex}"]`);
            if(selectedIndex>=0)selection.checked=true;
            if(!dialog.open)dialog.showModal();selection?.focus();
        }
        function clear(){if(dialog?.open&&!saving)dialog.close();}
        return {open,clear};
    }
    return {createController};
});
