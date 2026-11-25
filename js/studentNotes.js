(function(root,factory){
    const api=factory(typeof module==='object'&&module.exports?require('./studentNotesView'):root.StudentNotesView);
    if(typeof module==='object'&&module.exports)module.exports=api;
    else{
        root.StudentNotes=api.createController({document:root.document,
            version:root.document.querySelector('meta[name="crm-client-version"]')?.content||'',
            storage:{getItem:k=>root.sessionStorage.getItem(k),setItem:(k,v)=>root.sessionStorage.setItem(k,v),
                removeItem:k=>root.sessionStorage.removeItem(k)},
            request:(url,options)=>apiFetch(url,options),confirm:message=>root.confirm(message),
            onSaved:id=>root.location.pathname===`/students/${encodeURIComponent(id)}`
                ?root.StudentProfiles.loadProfile(id,new URLSearchParams(root.location.search).get('month')||''):undefined});
        root.addEventListener('pagehide',()=>root.StudentNotes.clear());
    }
})(typeof globalThis!=='undefined'?globalThis:this,function(view){
    'use strict';
    const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
    function createIntentStore({storage,actorId,studentId,newKey=()=>globalThis.crypto.randomUUID()}){
        if(!view.id(actorId)||!view.id(studentId))throw Error('Eslatma akkaunti aniqlanmadi.');
        const storageKey=`mavriyat.note.pending.v1:${actorId}:${studentId}`;
        const clean=body=>{
            if(!body||typeof body.text!=='string'||!body.text.trim()||body.text.length>2000
                ||body.groupId!==null&&!view.id(body.groupId))throw Error('Eslatma ma’lumotlarini tekshiring.');
            return {text:body.text.trim(),groupId:body.groupId};
        };
        function load(){
            try{
                const raw=storage.getItem(storageKey);if(raw===null)return null;
                if(typeof raw!=='string'||raw.length>3000)throw Error('Invalid pending note');
                const parsed=JSON.parse(raw);
                if(!uuid(parsed.key)||parsed.version!==1||Object.keys(parsed).some(k=>!['version','key','body'].includes(k)))throw Error('Invalid pending note');
                return {version:1,key:parsed.key,body:clean(parsed.body)};
            }catch{throw Error('Oldingi eslatma so‘rovi o‘qilmadi. Yangi so‘rov yubormang; admin bilan tekshiring.');}
        }
        function begin(body){
            const normalized=clean(body),old=load();
            if(old){if(JSON.stringify(old.body)!==JSON.stringify(normalized))throw Error('Oldingi eslatma natijasi noma’lum. Ayni so‘rovni tekshiring.');
                return old;}
            try{
                const pending={version:1,key:newKey(),body:normalized};if(!uuid(pending.key))throw Error('UUID unavailable');
                storage.setItem(storageKey,JSON.stringify(pending));
                if(JSON.stringify(load())!==JSON.stringify(pending))throw Error('Storage failed');
                return pending;
            }catch{throw Error('Eslatma so‘rovini saqlab bo‘lmadi. U yuborilmadi.');}
        }
        function complete(response){
            const pending=load();
            if(!pending||!view.numericId(response?.id)||response.studentId!==studentId
                ||response.groupId!==pending.body.groupId||response.text!==pending.body.text)
                throw Error('Eslatma tasdig‘i mos kelmadi. Ayni so‘rovni tekshiring.');
            try{storage.removeItem(storageKey);}catch{throw Error('Eslatma tasdiqlandi, lekin qayta yuborish himoyasi tozalanmadi.');}
            return response;
        }
        function releaseInvalid(key,status){
            const pending=load();
            if(status!==400||!pending||pending.key!==key)throw Error('Noma’lum natijali eslatmani bekor qilib bo‘lmaydi.');
            storage.removeItem(storageKey);
        }
        return {load,begin,complete,releaseInvalid};
    }
    function createController({document,version,storage,newKey,request,confirm=()=>false,onSaved=()=>{}}){
        let dialog,studentId,groups=[],canGlobal=false,selectedGroup=null,opener,sequence=0,page=1;
        let data,store,pending,saving=false,notice='',blocked=false;
        const find=selector=>dialog.querySelector(selector);
        function close(){if(!saving)dialog.close();}
        function ensure(){
            if(dialog)return;
            dialog=document.createElement('dialog');dialog.className='sp-quick sr-dialog sc-dialog sn-dialog';
            dialog.setAttribute('aria-labelledby','sn-title');
            dialog.innerHTML='<div class="sp-dialog-head"><h2 id="sn-title">Talaba eslatmalari</h2><button type="button" class="sp-close" data-sn-close aria-label="Eslatmalar oynasini yopish">✕</button></div><div data-sn-body></div>';
            document.body.appendChild(dialog);
            find('[data-sn-close]').onclick=close;
            dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
            dialog.addEventListener('close',()=>{++sequence;data=null;store=null;pending=null;notice='';
                find('[data-sn-body]').innerHTML='';(opener?.isConnected?opener:document.querySelector?.('[data-sp-notes]')||document.querySelector?.('[data-sp-heading]'))?.focus();});
        }
        function busy(value){
            const field=find('[data-sn-create] fieldset');if(field)field.disabled=value||!!pending;
            const submit=find('[data-sn-create-submit]');if(submit)submit.disabled=value||blocked;
            find('[data-sn-close]').disabled=value;
        }
        function paint(){
            find('[data-sn-body]').innerHTML=view.render(data,{groups,canAdd:true,requireGroup:!canGlobal,selectedGroup});
            const status=find('[data-sn-status]');if(status)status.textContent=notice;
            const form=find('[data-sn-create]');
            form.onsubmit=event=>{event.preventDefault();create();};
            if(!canGlobal&&selectedGroup)form.elements.groupId.value=selectedGroup;
            if(pending){form.elements.groupId.value=pending.body.groupId||'';form.elements.text.value=pending.body.text;
                find('[data-sn-create-submit]').textContent='Oldingi so‘rovni tekshirish';
                status.textContent='Oldingi eslatma natijasi noma’lum. Ayni kalit bilan tekshiring.';}
            const filter=find('[data-sn-filter]');if(filter)filter.onchange=event=>{
                if(!groups.some(g=>g.id===event.target.value))return;
                selectedGroup=event.target.value;page=1;load();
            };
            find('[data-sn-body]').querySelectorAll('[data-sn-pin],[data-sn-hide]').forEach(button=>{
                button.onclick=()=>change(button);
            });
            find('[data-sn-body]').querySelectorAll('[data-sn-page]').forEach(button=>{
                button.onclick=()=>{page+=button.dataset.snPage==='next'?1:-1;load();};
            });
            busy(false);
        }
        async function load(){
            const seq=++sequence;
            find('[data-sn-body]').innerHTML='<p role="status" class="sp-loading">Eslatmalar yuklanmoqda…</p>';
            try{
                const query=new URLSearchParams({page:String(page),pageSize:'25'});
                if(!canGlobal)query.set('groupId',selectedGroup);
                const result=await request(`/api/students/${encodeURIComponent(studentId)}/notes?${query}`);
                if(seq!==sequence||!dialog.open)return;
                if(!view.valid(result,studentId))throw Error('Eslatmalar talaba bilan mos kelmadi.');
                data=result;store=createIntentStore({storage,actorId:result.actorId,studentId,...(newKey?{newKey}:{})});
                pending=store.load();paint();
            }catch(err){
                if(seq!==sequence||!dialog.open)return;
                find('[data-sn-body]').innerHTML=`<p role="alert">${view.esc(err.message||'Eslatmalar yuklanmadi.')}</p>${[401,403].includes(err.status)?'':'<button type="button" class="sp-primary" data-sn-reload>Qayta yuklash</button>'}`;
                const retry=find('[data-sn-reload]');if(retry)retry.onclick=load;
            }
        }
        async function open(id,visibleGroups=[],manager=false,trigger=document.activeElement){
            if(!view.id(id)||saving)return;
            ensure();studentId=id;groups=Array.isArray(visibleGroups)?visibleGroups.filter(g=>view.id(g.id)):[];
            canGlobal=manager===true;selectedGroup=groups[0]?.id||null;opener=trigger;page=1;blocked=false;notice='';
            if(!canGlobal&&!selectedGroup)return;
            if(!dialog.open)dialog.showModal();find('[data-sn-close]').focus();
            if(!/^[a-f0-9]{8}$/.test(version)){
                find('[data-sn-body]').innerHTML='<p role="alert">Sahifa versiyasi aniqlanmadi. Sahifani yangilang.</p>';return;
            }
            await load();
            if(dialog.open&&studentId===id)find('[data-sn-create] textarea')?.focus();
        }
        async function create(){
            if(!data||saving||blocked||!dialog.open)return;
            const seq=sequence,id=studentId,form=find('[data-sn-create]');
            try{if(!pending)pending=store.begin({text:form.elements.text.value,groupId:form.elements.groupId.value||null});}
            catch(err){const target=find('[data-sn-error]');target.hidden=false;target.textContent=err.message;target.focus();return;}
            saving=true;busy(true);
            try{
                const saved=await request(`/api/students/${encodeURIComponent(id)}/notes`,{method:'POST',
                    headers:{'X-Client-Version':version,'Idempotency-Key':pending.key},body:JSON.stringify(pending.body)});
                if(seq!==sequence||!dialog.open)return;
                store.complete(saved);const createdGroup=pending.body.groupId;
                pending=null;saving=false;notice='Eslatma saqlandi.';
                if(!canGlobal&&createdGroup)selectedGroup=createdGroup;
                page=1;await load();Promise.resolve().then(()=>onSaved(id)).catch(()=>{});
            }catch(err){
                if(seq!==sequence||!dialog.open)return;
                if(err.status===400){try{store.releaseInvalid(pending.key,400);pending=null;}catch{}}
                blocked=[401,403].includes(err.status)||err.code==='CLIENT_OUTDATED';
                const target=find('[data-sn-error]');if(target){target.hidden=false;
                    target.textContent=err.status?err.message||'Eslatma saqlanmadi.':'Natija noma’lum. Oldingi so‘rovni ayni kalit bilan tekshiring.';target.focus();}
                if(pending)find('[data-sn-create-submit]').textContent='Oldingi so‘rovni tekshirish';
            }finally{if(seq===sequence){saving=false;busy(false);}}
        }
        async function change(button){
            if(!data||saving||blocked)return;
            const id=button.dataset.snPin||button.dataset.snHide;
            const expectedRevision=Number(button.dataset.snRevision);
            if(!view.numericId(id)||!Number.isSafeInteger(expectedRevision))return;
            if(button.dataset.snHide&&!confirm('Eslatmani yashirishni tasdiqlaysizmi? Audit tarixi saqlanadi.'))return;
            const body={expectedRevision,...(button.dataset.snPin?{pinned:button.dataset.snNext==='true'}:{hidden:true})};
            saving=true;busy(true);
            try{
                const result=await request(`/api/students/${encodeURIComponent(studentId)}/notes/${encodeURIComponent(id)}`,
                    {method:'PATCH',headers:{'X-Client-Version':version},body:JSON.stringify(body)});
                if(result?.id!==id||result?.revision!==expectedRevision+1)throw Error('Eslatma tasdig‘i mos kelmadi. Ro‘yxatni tekshiring.');
                notice=button.dataset.snHide?'Eslatma yashirildi.':'Eslatma holati yangilandi.';
                saving=false;await load();Promise.resolve().then(()=>onSaved(studentId)).catch(()=>{});
            }catch(err){
                saving=false;notice=err.message||'Natija noma’lum. Ro‘yxatni tekshiring.';
                await load();
            }finally{saving=false;busy(false);}
        }
        function clear(){++sequence;saving=false;data=null;pending=null;if(dialog?.open)dialog.close();}
        return {open,clear};
    }
    return {createIntentStore,createController};
});
