(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.StudyParents=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const canManage=()=>['admin','boshliq','boshqaruvchi','administrator'].includes(getCurrentUser()?.role);
    function bodyHtml(member,status) {
        return `<p><b>${esc(member.name)}</b> · ota-ona raqami: ${esc(member.parentPhone||'Kiritilmagan')}</p>
            <p role="status">Telegram: <b id="grpParentStatus">${status.linked?'Tasdiqlangan':status.pending?'Tasdiqlash kutilmoqda':'Ulanmagan'}</b></p>
            <p class="grp-hint">Havola 15 daqiqa amal qiladi va bir marta ishlatiladi. Ota-ona botda o‘z kontaktini yuboradi; raqam CRMdagi ota-ona raqamiga mos kelishi shart. Xodim/o'quvchining mavjud bot hisobi o'zgarmaydi.</p>
            <p class="grp-hint">Raqam o'zgartirilsa eski Telegram ulanishi va havolalar avtomatik bekor bo'ladi. SMS faqat ota-ona raqamiga yuboriladi. Avtomatik xabar kanallari «Kurslar va xonalar»da alohida yoqiladi.</p>
            <div class="form-group"><label for="grpParentInviteUrl">Bir martalik havola (faqat ota-onaga yuboring)</label><input class="form-control" id="grpParentInviteUrl" data-parent-secret readonly value="" autocomplete="off"></div>
            <button type="button" class="btn-ghost" id="grpParentCopy" disabled>Nusxalash</button>
            <p class="grp-hint" id="grpParentMessage" aria-live="polite"></p>`;
    }
    async function open(member,restoreFocus=null) {
        if(!canManage())return;
        const groupId=_groupsView.groupId;
        const base=`/${encodeURIComponent(groupId)}/members/${encodeURIComponent(member.id)}`;
        try {
            const status=await groupsApi('GET',base+'/parent-link');
            openModal('Ota-ona Telegram ulanishi',bodyHtml(member,status),
                `<button type="button" class="btn-ghost" id="grpParentRevoke"${status.linked||status.pending?'':' disabled'}>Ulanishni bekor qilish</button><button type="button" class="btn-primary-sm" id="grpParentCreate"${member.parentPhone?'':' disabled'}>Yangi havola</button>`,{groupDialog:true,restoreFocus});
            const field=document.getElementById('grpParentInviteUrl'),copy=document.getElementById('grpParentCopy'),notice=document.getElementById('grpParentMessage');
            const current=()=>document.getElementById('modalOverlay')?.style.display!=='none'&&document.getElementById('grpParentInviteUrl')===field;
            document.getElementById('grpParentCreate').onclick=async()=>{
                if(status.linked&&!confirm('Yangi ota-ona tasdiqlanguncha eski tasdiqlangan ulanish saqlanadi. Yangi havola yaratilsinmi?'))return;
                const button=document.getElementById('grpParentCreate');button.disabled=true;
                try {
                    const invite=await groupsApi('POST',base+'/parent-invite',{});
                    if(!current())return;
                    if(!/^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=parent_[A-Za-z0-9_-]{43}$/.test(invite.url||''))throw Error('Havola tekshiruvdan o‘tmadi');
                    field.value=invite.url;copy.disabled=false;
                    status.pending=true;
                    document.getElementById('grpParentRevoke').disabled=false;
                    document.getElementById('grpParentStatus').textContent=status.linked?'Tasdiqlangan; yangi tasdiqlash kutilmoqda':'Tasdiqlash kutilmoqda';
                    notice.textContent='Havola tayyor. Faqat ota-onaga shaxsiy xabarda yuboring; botda o‘z kontaktini tasdiqlasin.';
                } catch(err){if(current())notice.textContent=err.message;}
                finally{if(current())button.disabled=false;}
            };
            copy.onclick=async()=>{
                try{await navigator.clipboard.writeText(field.value);notice.textContent='Nusxalandi. Faqat ota-onaga yuboring.';}
                catch{field.focus();field.select();notice.textContent='Havolani qo‘lda nusxalang.';}
            };
            document.getElementById('grpParentRevoke').onclick=async()=>{
                if(!confirm('Ota-ona Telegram ulanishi va barcha kutilayotgan havolalar bekor qilinsinmi? SMS sozlamasi o‘zgarmaydi.'))return;
                try{await groupsApi('DELETE',base+'/parent-link');if(current())await open(member,restoreFocus);}
                catch(err){if(current())notice.textContent=err.message;}
            };
            document.getElementById('grpParentCreate').focus();
        }catch(err){showMiniToast(err.message,4000);}
    }
    return{canManage,bodyHtml,open};
});
