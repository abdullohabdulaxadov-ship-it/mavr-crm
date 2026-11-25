(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.StudyDeliveries=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const canManage=()=>['admin','boshliq','boshqaruvchi'].includes(getCurrentUser()?.role)&&getCurrentUser()?.realRole!=='administrator';
    function queueHtml(data){return `<p class="grp-hint">Bu yerda provayder natijasi noma’lum urinishlar turadi (eng yangi 200 ta). Ular avtomatik qayta yuborilmaydi. Provayder qabul qilgani tasdiqlansa qayd eting; dalil bo‘lmasa takror yubormasdan yoping. Qabul qilingan xabarni keyin bekor qilib bo‘lmaydi.</p>${data.rows.length?data.rows.map(r=>`<section class="grp-report-teacher"><h4>${esc(r.channel)} · ${esc(r.status)}</h4><p>${esc(r.createdAt)} · Guruh: ${esc(r.groupId)} · O‘quvchi: ${esc(r.studentId)}</p><p>Xabar: ${esc(r.deliveryKey)}<br>Urinish: ${esc(r.attemptId||'eski yozuv')}<br>Provayder ID: ${esc(r.providerId||'Javob olinmagan')}</p><button type="button" class="btn-ghost" data-delivery-review="${esc(r.id)}">Tekshiruvni qayd etish</button></section>`).join(''):'<p class="grp-empty">Noma’lum yuborishlar yo‘q.</p>'}`;}
    async function openQueue(){
        if(!canManage())return;
        try{
            const data=await groupsApi('GET','/deliveries');
            openModal('Ota-ona xabarlari — yuborish nazorati',queueHtml(data),'<button type="button" class="btn-ghost" id="grpDeliveryRefresh">Yangilash</button>',{wide:true,groupDialog:true});
            document.getElementById('grpDeliveryRefresh').onclick=openQueue;
            document.querySelectorAll('[data-delivery-review]').forEach(btn=>btn.onclick=()=>openResolution(data.rows.find(r=>r.id===btn.dataset.deliveryReview)));
        }catch(err){showMiniToast(err.message,4000);}
    }
    function openResolution(row){
        openModal('Xabar tekshiruvi',`<p class="grp-hint">${esc(row.channel)} · ${esc(row.attemptId)}. Qayta yuborish yo‘q. Ushbu qayd kim tasdiqlagani bilan tarixda saqlanadi.</p>
            <div class="form-group"><label for="grpDeliveryStatus">Tekshiruv natijasi</label><select class="form-select" id="grpDeliveryStatus"><option value="suppressed">Dalil yo‘q — takror yubormasdan yopish</option><option value="accepted">Provayder qabul qilgani tekshirildi</option></select></div>
            <div class="form-group"><label for="grpDeliveryReason">Tekshiruv manbasi va izoh (kamida 10 belgi)</label><textarea class="form-control" id="grpDeliveryReason" maxlength="500"></textarea></div><p class="grp-error" id="grpDeliveryError" role="alert"></p>`,
            '<button type="button" class="btn-primary-sm" id="grpDeliverySave">Qaydni saqlash</button>',{groupDialog:true});
        const button=document.getElementById('grpDeliverySave'),error=document.getElementById('grpDeliveryError');
        button.onclick=async()=>{
            button.disabled=true;
            try{await groupsApi('POST','/deliveries/resolve',{eventId:row.id,status:document.getElementById('grpDeliveryStatus').value,reason:document.getElementById('grpDeliveryReason').value});await openQueue();}
            catch(err){if(error.isConnected){error.textContent=err.message;button.disabled=false;}}
        };
    }
    return {queueHtml,canManage,openQueue};
});
