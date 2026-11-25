(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentRefundView') : root.StudentRefundView,
        typeof module === 'object' && module.exports ? require('./studentRefundIntent') : root.StudentRefundIntent);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else {
        root.StudentRefunds = api.createController({ document:root.document,
            version:root.document.querySelector('meta[name="crm-client-version"]')?.content || '',
            storage:{getItem:k=>root.sessionStorage.getItem(k),setItem:(k,v)=>root.sessionStorage.setItem(k,v),
                removeItem:k=>root.sessionStorage.removeItem(k)},
            request:(url,options)=>apiFetch(url,options),onSaved:id=>{
                if(root.location.pathname===`/students/${encodeURIComponent(id)}`)
                    return root.StudentProfiles.loadProfile(id,new URLSearchParams(root.location.search).get('month')||'');
            } });
        root.addEventListener('pagehide',()=>root.StudentRefunds.clear());
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (view, intents) {
    'use strict';
    function createController({ document,version,storage,newKey,request,onSaved = () => {} }) {
        let dialog,studentId,opener,sequence=0,saving=false,blocked=false,data,requestStore,decisionStore;
        let requestPending=null,decisionPending=null,selectedRequest=null,decision='approve',page=1,requestPage=1,notice='';
        const find = selector => dialog.querySelector(selector);
        const token = () => ({'X-Client-Version':version,'X-Cash-Actor-Id':data.actorId});
        function close() { if (!saving) dialog.close(); }
        function ensure() {
            if (dialog) return;
            dialog=document.createElement('dialog');dialog.className='sp-quick sr-dialog sc-dialog rf-dialog';
            dialog.setAttribute('aria-labelledby','rf-title');
            dialog.innerHTML='<div class="sp-dialog-head"><h2 id="rf-title">To‘lovni qaytarish</h2><button type="button" class="sp-close" data-rf-close aria-label="Qaytarish oynasini yopish">✕</button></div><div data-rf-body></div>';
            document.body.appendChild(dialog);find('[data-rf-close]').onclick=close;
            dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
            dialog.addEventListener('close',()=>{
                ++sequence;data=null;requestStore=null;decisionStore=null;requestPending=null;decisionPending=null;notice='';
                find('[data-rf-body]').innerHTML='';
                (opener?.isConnected?opener:document.querySelector?.('[data-sp-refund]')||document.querySelector?.('[data-sp-heading]'))?.focus();
            });
        }
        function busy(value) {
            for (const selector of ['[data-rf-request-fields]','[data-rf-decision-fields]']) {
                const field=find(selector);if(field)field.disabled=value || (selector.includes('request')?!!requestPending:!!decisionPending);
            }
            const req=find('[data-rf-request-submit]'),dec=find('[data-rf-decision-submit]');
            if(req)req.disabled=value||blocked||(!requestPending&&!data.payments.some(p=>p.remaining>0));
            if(dec)dec.disabled=value||blocked;
            find('[data-rf-close]').disabled=value;
        }
        function paint() {
            find('[data-rf-body]').innerHTML=view.render(data,{selectedRequest,decision,pendingRequest:requestPending,pendingDecision:decisionPending});
            if(notice){const status=find('[data-rf-notice]');if(status)status.textContent=notice;}
            const requestForm=find('[data-rf-request-form]');
            requestForm.onsubmit=event=>{event.preventDefault();submit('request');};
            if(requestPending){
                find('[name="originalPaymentId"]').value=requestPending.body.originalPaymentId;
                find('[name="amount"]').value=String(requestPending.body.amount);
                find('[name="reason"]').value=requestPending.body.reason;
                find('[data-rf-request-submit]').textContent='Oldingi so‘rovni tekshirish';
                find('[data-rf-request-status]').textContent='Natija noma’lum. Ayni kalit bilan qayta tekshiring.';
            }
            const decisionForm=find('[data-rf-decision-form]');
            if(decisionForm){
                decisionForm.onsubmit=event=>{event.preventDefault();submit('decision');};
                if(decisionPending){
                    find('[name="decisionReason"]').value=decisionPending.body.reason;
                    const radio=find(`[name="method"][value="${decisionPending.body.method}"]`);if(radio)radio.checked=true;
                    find('[data-rf-decision-submit]').textContent='Oldingi qarorni tekshirish';
                    find('[data-rf-decision-status]').textContent='Qaror natijasi noma’lum. Ayni kalit bilan tekshiring.';
                }
            }
            find('[data-rf-body]').querySelectorAll('[data-rf-select]').forEach(button=>{
                button.onclick=()=>{
                    if(saving||requestPending||decisionPending)return;
                    selectedRequest=button.dataset.rfSelect;decision=button.dataset.rfAction;
                    paint();find('[name="decisionReason"]')?.focus();
                };
            });
            for(const [selector,type] of [['[data-rf-payments-page]','payment'],['[data-rf-requests-page]','request']]){
                find('[data-rf-body]').querySelectorAll(selector).forEach(button=>{
                    button.onclick=()=>{
                        if(saving)return;
                        const delta=(type==='payment'?button.dataset.rfPaymentsPage:button.dataset.rfRequestsPage)==='next'?1:-1;
                        if(type==='payment')page+=delta;else requestPage+=delta;
                        load();
                    };
                });
            }
            if(decisionPending&&!decisionForm){
                const holder=document.createElement('p');holder.setAttribute('role','alert');
                holder.textContent='Oldingi qaror joriy sahifada ko‘rinmayapti. Uni ayni kalit bilan tekshiring.';
                const retry=document.createElement('button');retry.type='button';retry.className='sp-primary';
                retry.textContent='Oldingi qarorni tekshirish';retry.onclick=()=>submit('decision');
                find('[data-rf-body]').append(holder,retry);
            }
            busy(false);
        }
        async function load() {
            const seq=++sequence;
            find('[data-rf-body]').innerHTML='<p role="status" class="sp-loading">Qaytarish ma’lumotlari yuklanmoqda…</p>';
            try{
                const result=await request(`/api/students/${encodeURIComponent(studentId)}/refund-options?page=${page}&requestPage=${requestPage}&pageSize=25`);
                if(seq!==sequence||!dialog.open)return;
                if(!view.valid(result,studentId))throw Error('Qaytarish ma’lumotlari mos kelmadi.');
                data=result;
                requestStore=intents.createStore({storage,actorId:result.actorId,studentId,operation:'request',...(newKey?{newKey}:{})});
                decisionStore=intents.createStore({storage,actorId:result.actorId,studentId,operation:'decision',...(newKey?{newKey}:{})});
                requestPending=requestStore.load();decisionPending=decisionStore.load();
                if(decisionPending){selectedRequest=decisionPending.body.requestId;decision=decisionPending.body.decision;}
                paint();find(requestPending?'[data-rf-request-submit]':'[name="amount"]')?.focus();
            }catch(err){
                if(seq!==sequence||!dialog.open)return;
                find('[data-rf-body]').innerHTML=`<p role="alert">${view.esc(err.message||'Ma’lumot yuklanmadi.')}</p>${[401,403].includes(err.status)?'':'<button type="button" class="sp-primary" data-rf-reload>Qayta yuklash</button>'}`;
                const reload=find('[data-rf-reload]');if(reload)reload.onclick=load;
            }
        }
        async function open(id,trigger=document.activeElement) {
            if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id)||saving)return;
            ensure();studentId=id;opener=trigger;page=1;requestPage=1;selectedRequest=null;decision='approve';blocked=false;notice='';
            find('[data-rf-close]').disabled=false;
            if(!dialog.open)dialog.showModal();find('[data-rf-close]').focus();
            if(!/^[a-f0-9]{8}$/.test(version)){
                find('[data-rf-body]').innerHTML='<p role="alert">Sahifa versiyasi aniqlanmadi. Sahifani yangilang.</p>';return;
            }
            await load();
        }
        function input(operation) {
            if(operation==='request'){
                const originalPaymentId=find('[name="originalPaymentId"]').value;
                const paid=data.payments.find(p=>p.id===originalPaymentId);
                const raw=find('[name="amount"]').value.replace(/[ \u00a0\u202f]/g,'');
                if(!paid||paid.remaining<1||!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)>paid.remaining)
                    throw Error('Asl to‘lov va qolgan summani tekshiring.');
                return {originalPaymentId,amount:Number(raw),reason:find('[name="reason"]').value};
            }
            const pending=data.requests.find(r=>r.id===selectedRequest&&r.state==='pending');
            if(!data.canApprove||!pending)throw Error('Qaror uchun vakolat yoki so‘rov topilmadi.');
            if(decision==='approve'&&!find('[name="confirmed"]').checked)throw Error('Asl to‘lov va summani tasdiqlang.');
            return {requestId:pending.id,decision,expectedRevision:pending.revision,
                reason:find('[name="decisionReason"]').value,
                ...(decision==='approve'?{method:find('[name="method"]:checked')?.value}:{})};
        }
        async function submit(operation) {
            if(!data||saving||blocked||!dialog.open)return;
            const seq=sequence,id=studentId,store=operation==='request'?requestStore:decisionStore;
            let pending=operation==='request'?requestPending:decisionPending;
            try{
                if(!pending){pending=store.begin(input(operation));if(operation==='request')requestPending=pending;else decisionPending=pending;}
            }catch(err){
                const target=find(operation==='request'?'[data-rf-request-error]':'[data-rf-decision-error]');
                if(target){target.hidden=false;target.textContent=err.message;target.focus();}return;
            }
            saving=true;busy(true);
            const body=operation==='request'?pending.body:{decision:pending.body.decision,expectedRevision:pending.body.expectedRevision,
                reason:pending.body.reason,...(pending.body.method?{method:pending.body.method}:{})};
            const url=operation==='request'?`/api/students/${encodeURIComponent(id)}/refund-requests`
                :`/api/students/${encodeURIComponent(id)}/refund-requests/${encodeURIComponent(pending.body.requestId)}/decision`;
            try{
                const response=await request(url,{method:'POST',headers:{...token(),'Idempotency-Key':pending.intentKey},body:JSON.stringify(body)});
                if(seq!==sequence||!dialog.open)return;
                store.complete(response);
                if(operation==='request')requestPending=null;else decisionPending=null;
                saving=false;find('[data-rf-close]').disabled=false;
                const outcome=operation==='request'?'Qaytarish so‘rovi yuborildi. Tasdiqlashgacha pul chiqimi yo‘q.'
                    :response.state==='approved'?'Qaytarish tasdiqlandi va kassa chiqimi qayd etildi.':'Qaytarish so‘rovi rad etildi.';
                notice=outcome;
                await load();
                Promise.resolve().then(()=>onSaved(id)).catch(()=>{
                    if(dialog.open&&seq<=sequence){notice=outcome+' Profilni yangilang; so‘rovni takrorlamang.';
                        const status=find('[data-rf-notice]');if(status)status.textContent=notice;}
                });
            }catch(err){
                if(seq!==sequence||!dialog.open)return;
                if(err.status===400){try{store.releaseInvalid(pending.intentKey,400);
                    if(operation==='request')requestPending=null;else decisionPending=null;}catch{}}
                blocked=[401,403].includes(err.status)||['CLIENT_OUTDATED','CASH_ACTOR_CHANGED'].includes(err.code);
                const target=find(operation==='request'?'[data-rf-request-error]':'[data-rf-decision-error]');
                if(target){target.hidden=false;target.textContent=err.message||'Natija noma’lum. Shu so‘rovni tekshiring.';target.focus();}
                if((operation==='request'?requestPending:decisionPending)&&target){
                    const submit=find(operation==='request'?'[data-rf-request-submit]':'[data-rf-decision-submit]');
                    if(submit)submit.textContent='Oldingi so‘rovni tekshirish';
                }
            }finally{if(seq===sequence){saving=false;busy(false);}}
        }
        function clear(){++sequence;saving=false;data=null;requestPending=null;decisionPending=null;if(dialog?.open)dialog.close();}
        return {open,clear};
    }
    return {createController};
});
