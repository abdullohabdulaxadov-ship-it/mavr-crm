(function(root,factory){
    const api=factory(typeof module==='object'&&module.exports?require('./studentProfileView'):root.StudentProfileView);
    if(typeof module==='object'&&module.exports)module.exports=api;
    else{
        root.StudentMembership=api.createController({document:root.document,
            version:root.document.querySelector('meta[name="crm-client-version"]')?.content||'',
            request:(url,options)=>apiFetch(url,options),confirm:message=>root.confirm(message),
            onSaved:id=>{
                root.dispatchEvent(new CustomEvent('student-membership-saved',{detail:{studentId:id}}));
                if(root.location.pathname===`/students/${encodeURIComponent(id)}`)
                    root.StudentProfiles.loadProfile(id,new URLSearchParams(root.location.search).get('month')||'');
            }});
        root.addEventListener('pagehide',()=>root.StudentMembership.clear());
    }
})(typeof globalThis!=='undefined'?globalThis:this,function(profileView){
    'use strict';
    const {esc}=profileView;
    const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
    const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)
        &&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
    function target(data,studentId,groupId,memberId){
        if(!id(studentId)||!id(groupId)||!id(memberId)||data?.student?.id!==studentId
            ||data.permissions?.canManage!==true||!day(data.today))return null;
        const group=data.groups?.find(g=>g.id===groupId),member=group?.memberships?.find(m=>m.id===memberId);
        return member&&['active','frozen'].includes(member.status)?{group,member}:null;
    }
    function freezeForm(data,choice){
        const frozen=choice.member.status==='frozen';
        return `<p>${esc(data.student.name)} · ${esc(choice.group.name||choice.group.id)}</p>
            <p class="sp-muted">${frozen?'Muzlatishdan chiqarilganda xona sig‘imi serverda qayta tekshiriladi.':'Bugundan boshlab muzlatiladi; dars va to‘lov hisobi mavjud guruh qoidalari bo‘yicha yuritiladi.'}</p>
            <form data-sm-form>${frozen?'':`<label>Qaysi sanagacha (ixtiyoriy)<input type="date" name="until" min="${esc(data.today)}"></label>
                <label>Sabab<textarea name="reason" maxlength="300" rows="3" required></textarea></label>`}
                <p role="alert" data-sm-error tabindex="-1" hidden></p>
                <button type="submit" class="sp-primary">${frozen?'Muzlatishdan chiqarish':'Muzlatish'}</button></form>`;
    }
    function addChoices(data,groups){
        if(!id(data?.student?.id)||data.permissions?.canManage!==true||!Array.isArray(data.groups)||!Array.isArray(groups))return [];
        const attached=new Set(data.groups.filter(g=>Array.isArray(g.memberships)&&g.memberships.some(m=>['active','frozen'].includes(m.status))).map(g=>g.id));
        const seen=new Set();
        return groups.filter(g=>{
            if(!id(g?.id)||typeof g.name!=='string'||!g.name.trim()||g.status==='finished'
                ||day(g.endDate)&&g.endDate<data.today
                ||day(g.startDate)&&day(g.endDate)&&g.startDate>g.endDate
                ||attached.has(g.id)||seen.has(g.id))return false;
            seen.add(g.id);return true;
        })
            .sort((a,b)=>a.name.localeCompare(b.name,'uz'));
    }
    function addDateBounds(today,group){
        const min=day(group?.startDate)&&group.startDate>today?group.startDate:today;
        const max=day(group?.endDate)?group.endDate:'';
        return {min,max};
    }
    function addForm(data,available){
        const bounds=addDateBounds(data.today,available[0]);
        return `<p class="sp-muted">${esc(data.student.name)} guruh muddatiga mos sanadan qo‘shiladi. Xona sig‘imi serverda tekshiriladi.</p>
            <form data-sm-add-form><label>Guruh<select name="groupId" required>
                ${available.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}${Number.isInteger(g.counts?.active)?` · ${esc(g.counts.active)} o‘quvchi`:''}</option>`).join('')}</select></label>
                <label>Sanadan boshlab<input type="date" name="startDate" value="${esc(bounds.min)}" min="${esc(bounds.min)}" ${bounds.max?`max="${esc(bounds.max)}"`:''} required></label>
                <p role="alert" data-sm-error tabindex="-1" hidden></p><button type="submit" class="sp-primary">Guruhga qo‘shish</button></form>`;
    }
    function createController({document,version,request,confirm=()=>false,onSaved=()=>{}}){
        let dialog,choice,data,studentId,opener,saving=false,blocked=false,addSeq=0,addAvailable=[];
        const unknown=new Set(),find=selector=>dialog.querySelector(selector);
        function ensure(){
            if(dialog)return;
            dialog=document.createElement('dialog');dialog.className='sp-quick sr-dialog sc-dialog sm-dialog';
            dialog.setAttribute('aria-labelledby','sm-title');
            dialog.innerHTML='<div class="sp-dialog-head"><h2 id="sm-title">Guruh a’zoligi</h2><button type="button" class="sp-close" data-sm-close aria-label="Oynani yopish">✕</button></div><div data-sm-body></div>';
            document.body.appendChild(dialog);
            find('[data-sm-close]').onclick=()=>{if(!saving)dialog.close();};
            dialog.addEventListener('cancel',event=>{event.preventDefault();if(!saving)dialog.close();});
            dialog.addEventListener('close',()=>{++addSeq;find('[data-sm-body]').innerHTML='';
                (opener?.isConnected?opener:document.querySelector?.('[data-sp-heading]'))?.focus();});
        }
        function error(message){const node=find('[data-sm-error]');node.hidden=false;node.textContent=message;node.focus();}
        async function submit(){
            if(saving||blocked||!dialog.open)return;
            const form=find('[data-sm-form]'),frozen=choice.member.status==='frozen';
            const until=frozen?'':form.elements.until.value,reason=frozen?'':form.elements.reason.value.trim();
            if(!frozen&&(!reason||reason.length>300||/[\x00-\x1f\x7f]/.test(reason)||until&&!day(until)||until&&until<data.today)){
                error('Sabab yoki tugash sanasini tekshiring.');return;
            }
            const action=frozen?'unfreeze':'freeze';
            if(!confirm(`${choice.group.name||choice.group.id} a’zoligi ${frozen?'muzlatishdan chiqariladi':'bugundan muzlatiladi'}. Davom etasizmi?`))return;
            saving=true;find('[data-sm-close]').disabled=true;
            form.querySelectorAll('input,textarea,button').forEach(el=>{el.disabled=true;});
            try{
                const result=await request(`/api/groups/${encodeURIComponent(choice.group.id)}/members/${encodeURIComponent(choice.member.id)}/${action}`,
                    {method:'POST',headers:{'X-Client-Version':version},body:JSON.stringify(frozen?{}:{from:data.today,until,reason})});
                if(result?.ok!==true||result.member?.id!==choice.member.id||result.member?.studentId!==studentId
                    ||result.member?.status!==(frozen?'active':'frozen'))throw Error('Tasdiq mos kelmadi');
                dialog.close();Promise.resolve().then(()=>onSaved(studentId)).catch(()=>{});
            }catch(err){blocked=true;unknown.add(`${studentId}:${choice.member.id}`);
                error(err.status===403?'Bu amal uchun ruxsat yo‘q. Profilni yangilang.':
                    'Amal natijasi noma’lum. Qayta yubormang; profil sahifasini yangilab tekshiring.');
            }finally{saving=false;find('[data-sm-close]').disabled=false;}
        }
        async function submitAdd(){
            if(saving||blocked||!dialog.open)return;
            const form=find('[data-sm-add-form]'),groupId=form.elements.groupId.value,startDate=form.elements.startDate.value;
            const group=addAvailable.find(g=>g.id===groupId),bounds=addDateBounds(data.today,group);
            if(!group||!day(startDate)||startDate<bounds.min||bounds.max&&startDate>bounds.max){error('Guruh yoki boshlanish sanasini tekshiring.');return;}
            if(!confirm(`${group.name} guruhiga ${startDate} sanadan qo‘shiladi. Davom etasizmi?`))return;
            const ask=typeof window!=='undefined'&&window.MavrPrice?.ask,monthlyPrice=ask?await ask({text:'Bu o‘quvchi oyiga qancha to‘laydi?'}):undefined;
            if(monthlyPrice===null)return;
            saving=true;find('[data-sm-close]').disabled=true;
            form.querySelectorAll('input,select,button').forEach(el=>{el.disabled=true;});
            try{
                const result=await request(`/api/groups/${encodeURIComponent(groupId)}/members`,{method:'POST',
                    headers:{'X-Client-Version':version},body:JSON.stringify({studentId,startDate,...(monthlyPrice===undefined?{}:{monthlyPrice})})});
                if(result?.ok!==true||result.member?.studentId!==studentId||result.member?.groupId!==groupId
                    ||result.member?.status!=='active')throw Error('Tasdiq mos kelmadi');
                dialog.close();Promise.resolve().then(()=>onSaved(studentId)).catch(()=>{});
            }catch(err){blocked=true;unknown.add(`${studentId}:add`);
                error(err.status===403?'Bu amal uchun ruxsat yo‘q. Profilni yangilang.':
                    'Qo‘shish natijasi noma’lum. Qayta yubormang; profil sahifasini yangilab tekshiring.');
            }finally{saving=false;find('[data-sm-close]').disabled=false;}
        }
        function open(idValue,profile,groupId,memberId,trigger=document.activeElement){
            const found=target(profile,idValue,groupId,memberId);
            if(!found||saving)return;
            ensure();choice=found;data=profile;studentId=idValue;opener=trigger;blocked=false;
            find('#sm-title').textContent=found.member.status==='frozen'?'Muzlatishdan chiqarish':'Guruh a’zoligini muzlatish';
            if(!/^[a-f0-9]{8}$/.test(version)||unknown.has(`${studentId}:${memberId}`)){
                if(!dialog.open)dialog.showModal();find('[data-sm-body]').innerHTML='<p role="alert">Natija yoki sahifa versiyasi noma’lum. Profil sahifasini yangilang.</p>';return;
            }
            find('[data-sm-body]').innerHTML=freezeForm(profile,found);
            find('[data-sm-form]').onsubmit=event=>{event.preventDefault();submit();};
            if(!dialog.open)dialog.showModal();
            (find('textarea[name="reason"]')||find('[data-sm-form] button'))?.focus();
        }
        async function openAdd(idValue,profile,trigger=document.activeElement){
            if(!id(idValue)||profile?.student?.id!==idValue||profile.permissions?.canManage!==true||!day(profile.today)||saving)return;
            ensure();studentId=idValue;data=profile;opener=trigger;blocked=false;addAvailable=[];
            find('#sm-title').textContent='Talabani guruhga qo‘shish';
            if(!dialog.open)dialog.showModal();
            if(!/^[a-f0-9]{8}$/.test(version)||unknown.has(`${studentId}:add`)){
                find('[data-sm-body]').innerHTML='<p role="alert">Natija yoki sahifa versiyasi noma’lum. Profil sahifasini yangilang.</p>';return;
            }
            find('[data-sm-body]').innerHTML='<p role="status">Guruhlar yuklanmoqda…</p>';
            const seq=++addSeq;
            try{
                const result=await request('/api/groups',{method:'GET'});
                if(seq!==addSeq||!dialog.open)return;
                addAvailable=addChoices(profile,result?.groups);
                if(!addAvailable.length){find('[data-sm-body]').innerHTML='<p>Qo‘shish mumkin bo‘lgan guruh topilmadi.</p>';return;}
                find('[data-sm-body]').innerHTML=addForm(profile,addAvailable);
                find('[data-sm-add-form]').onsubmit=event=>{event.preventDefault();submitAdd();};
                const select=find('select[name="groupId"]');
                select.onchange=()=>{
                    const group=addAvailable.find(g=>g.id===select.value),bounds=addDateBounds(profile.today,group);
                    const dateInput=find('input[name="startDate"]');dateInput.min=bounds.min;dateInput.max=bounds.max;
                    if(dateInput.value<bounds.min||bounds.max&&dateInput.value>bounds.max)dateInput.value=bounds.min;
                };
                select.focus();
            }catch(err){if(seq===addSeq&&dialog.open)find('[data-sm-body]').innerHTML=`<p role="alert">Guruhlarni yuklab bo‘lmadi. ${esc(err.message||'Profilni yangilang.')}</p>`;}
        }
        function clear(){unknown.clear();if(dialog?.open&&!saving)dialog.close();}
        return {open,openAdd,clear};
    }
    return {target,freezeForm,addChoices,addForm,createController};
});
