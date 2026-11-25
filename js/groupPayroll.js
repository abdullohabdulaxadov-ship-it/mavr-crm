(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudyPayroll = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const labels = { hourly: 'Soatbay', lesson: 'Har yopilgan dars uchun', 'student-month': "Har o'quvchi uchun oylik", 'revenue-percent': 'Guruh kassasidan foiz', 'manual-reviewed':'Admin tekshirgan aniq summa' };
    const ruleLabels = Object.fromEntries(Object.entries(labels).filter(([id])=>id!=='manual-reviewed'));
    const hints = { hourly: "Stavka × to'liq yopilgan dars soatlari.", lesson: "Stavka × to'liq yopilgan guruh darslari.",
        'student-month': "Oylik stavka ÷ reja darslari × har o'quvchining yopilgan darslari (oylik stavkadan oshmaydi).",
        'revenue-percent': "Guruhning shu oydagi haqiqiy kassa to'lovlari × foiz × yopilgan/reja darslari (ko'pi bilan 100%). Bekor qilingan to'lovlar kirmaydi; lid survey tarixlari qo'shilmaydi." };
    const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const money = v => v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))
        ? Math.round(Number(v)).toLocaleString('uz-UZ') + " so'm" : 'Tekshirish kerak';
    const canManage = () => ['admin','boshliq','boshqaruvchi'].includes(getCurrentUser()?.role) && getCurrentUser()?.realRole !== 'administrator';
    function reviewHtml(reviews,details=false) {
        return reviews.map(r=>`<p class="${r.state==='pending'?'grp-error':'grp-hint'}">${r.state==='pending'
            ? 'Qaytarim maosh tekshiruvi ochiq: yangi tasdiq to‘xtatilgan.'
            : 'Qaytarim maosh tekshiruvi yakunlangan.'} ${esc(r.earningMonth)}${details
            ? ` · Tekshiruv ${esc(r.id)} · Asl to‘lov ${esc(r.originalPaymentId||'')} · Qaytarim ${esc(r.refundEntryId||'')}` : ''}</p>`).join('');
    }
    function reportHtml(data, teacherName) {
        return `<p class="grp-hint">Bu guruh darslari uchun alohida hisob. Eski individual davomat maoshiga avtomatik qo'shilmaydi; bir darsni ikki manbadan to'lamang.</p>
            <p><b>${data.unconfigured.length ? "Sozlangan stavkalar bo'yicha jami" : 'Jami'}: ${data.total === null ? 'Tekshirish kerak' : money(data.total)}</b></p>
            ${data.rows.map(r=>`<section class="grp-report-teacher"><h4>${esc(teacherName(r.teacherId))} · ${esc(r.groupName)}</h4><p>${esc(labels[r.mode]||r.mode)}${r.rate===undefined?'':`: ${esc(r.rate)}${r.mode==='revenue-percent'?'%':" so'm"}`} · ${r.closed||0} yopilgan dars · ${r.hours||0} soat</p><b>${r.amount===null?'Tekshirish kerak':money(r.amount)}</b>${r.settlementId?`<p class="grp-hint">Oy tasdiqlangan (${r.settlementSource==='manual-reviewed'?'qo‘lda tekshirilgan':'stavka asosida'}). ${esc(r.approvedBy)} · ${esc(r.approvedAt)}. Keyingi o‘zgarishlar bu nusxani almashtirmaydi.</p>`:'<p class="grp-hint">Jonli hisob — hali tasdiqlanmagan.</p>'}${r.issue?`<p class="grp-error">${r.issue==='teacher-assignment-review'?'Guruh ustozi almashgan. Bu oy ulushlarini admin tekshirishi kerak; eski va yangi ustozga bir dars avtomatik ikki marta hisoblanmaydi.':'Qaytarim yoki manba ma’lumotlarini tekshiring.'}</p>`:''}</section>`).join('')}
            ${data.unconfigured.map(r=>`<p class="grp-hint">${esc(r.groupName)} · ${esc(teacherName(r.teacherId))}: <b>Stavka kiritilmagan</b> (0 maosh degani emas).</p>`).join('')}
            ${reviewHtml(data.reviews||[])}`;
    }
    async function openReport(month = groupToday().slice(0,7)) {
        try {
            const data = await groupsApi('GET', `/payroll/report?month=${encodeURIComponent(month)}`);
            openModal(`Guruhlar maoshi — ${groupMonthLabel(month)}`,
                `<div class="form-group"><label for="grpPayMonth">Hisobot oyi</label><input class="form-control" id="grpPayMonth" type="month" value="${esc(month)}"></div>${reportHtml(data,groupTeacherName)}
                ${canManage()&&month<=groupToday().slice(0,7)?[...new Map([...data.rows,...data.unconfigured].map(r=>[r.groupId,r])).values()].map(r=>`<button type="button" class="btn-ghost" data-pay-confirm="${esc(r.groupId)}">${esc(r.groupName)} — oyni tekshirish/tasdiqlash</button>`).join(''):''}`,
                canManage()?'<button type="button" class="btn-primary-sm" id="grpPayConfig">Stavkalarni boshqarish</button>':'',{wide:true,groupDialog:true});
            document.getElementById('grpPayMonth').onchange = e=>openReport(e.target.value);
            const btn = document.getElementById('grpPayConfig'); if(btn)btn.onclick=()=>openRules();
            document.querySelectorAll('[data-pay-confirm]').forEach(btn=>btn.onclick=()=>openConfirmation(btn.dataset.payConfirm,month));
        } catch(err) { showMiniToast(err.message,4000); }
    }
    async function openRules() {
        if(!canManage())return;
        try {
            if(!_groupsData)_groupsData=await groupsApi('GET','');
            const config = await groupsApi('GET','/payroll/config');
            openModal('Guruh ustozlari — maosh stavkalari',
                `<p class="grp-hint">Stavka kiritilmaguncha tizim maoshni taxmin qilmaydi. O'zgarishlar kelgusi oydan yangi versiya sifatida qo'shiladi; eski stavka saqlanadi.</p>
                ${config.rules.length?config.rules.map(r=>`<section class="grp-report-teacher"><h4>${esc((_groupsData?.groups||[]).find(g=>g.id===r.groupId)?.name||r.groupId)} · ${esc(groupTeacherName(r.teacherId))}</h4><p>${esc(labels[r.mode])}: ${esc(r.rate)}${r.mode==='revenue-percent'?'%':" so'm"} · ${esc(r.fromMonth)} — ${esc(r.untilMonth||'davom etadi')}${r.cancelledAt?' · Boshlanmasdan bekor qilingan':''}</p>${r.cancelledAt?'':`<button type="button" class="btn-ghost" data-pay-replace="${esc(r.id)}">Kelgusi stavkani almashtirish</button> <button type="button" class="btn-ghost" data-pay-retire="${esc(r.id)}">Stavkani tugatish</button>`}</section>`).join(''):'<p class="grp-empty">Hali stavka kiritilmagan.</p>'}`,
                '<button type="button" class="btn-primary-sm" id="grpPayAdd">+ Stavka qo‘shish</button>',{wide:true,groupDialog:true});
            document.getElementById('grpPayAdd').onclick=()=>openForm(config);
            document.querySelectorAll('[data-pay-replace]').forEach(btn=>btn.onclick=()=>openForm(config,config.rules.find(r=>r.id===btn.dataset.payReplace)));
            document.querySelectorAll('[data-pay-retire]').forEach(btn=>btn.onclick=()=>openRetirement(config,config.rules.find(r=>r.id===btn.dataset.payRetire)));
        } catch(err){showMiniToast(err.message,4000);}
    }
    function openRetirement(config,rule) {
        openModal('Maosh stavkasini tugatish',
            `<p class="grp-hint">Oldingi oylar stavkasi va tarixi o'chmaydi. Sobiq ustozning stavkasini ham kelgusi oydan tugatish mumkin. Ustoz almashgan oyning ulushlarini admin alohida tekshiradi.</p><div class="form-group"><label for="grpPayRetireMonth">Qaysi oydan hisoblanmasin</label><input class="form-control" type="month" id="grpPayRetireMonth" value="${groupShiftMonth(groupToday().slice(0,7),1)}"></div><p id="grpPayRetireError" class="grp-error" role="alert"></p>`,
            '<button type="button" class="btn-primary-sm" id="grpPayRetireSave">Tasdiqlash</button>',{groupDialog:true});
        const button=document.getElementById('grpPayRetireSave'),field=document.getElementById('grpPayRetireMonth'),error=document.getElementById('grpPayRetireError');
        button.onclick=async()=>{
            button.disabled=true;
            try{await groupsApi('POST','/payroll/rules/retire',{revision:config.revision,ruleId:rule.id,fromMonth:field.value});if(document.getElementById('grpPayRetireMonth')===field)await openRules();}
            catch(err){error.textContent=err.message;button.disabled=false;}
        };
    }
    function openForm(config, previous = null) {
        const list = _groupsData?.groups || [];
        const next = groupShiftMonth(groupToday().slice(0,7),1);
        openModal(previous?'Kelgusi stavka':'Yangi maosh stavkasi',
            `<div class="form-group"><label for="grpPayGroup">Guruh</label><select class="form-select" id="grpPayGroup"${previous?' disabled':''}>${list.map(g=>`<option value="${esc(g.id)}"${g.id===previous?.groupId?' selected':''}>${esc(g.name)}</option>`).join('')}</select></div>
            <div class="form-group"><label for="grpPayTeacher">Ustoz</label><select class="form-select" id="grpPayTeacher"${previous?' disabled':''}></select></div>
            <div class="form-group"><label for="grpPayMode">Hisoblash turi</label><select class="form-select" id="grpPayMode">${Object.entries(ruleLabels).map(([id,name])=>`<option value="${id}"${id===previous?.mode?' selected':''}>${esc(name)}</option>`).join('')}</select></div>
            <p class="grp-hint" id="grpPayHint"></p>
            <div class="grp-form-grid"><div class="form-group"><label for="grpPayRate">Stavka (so'm yoki %)</label><input class="form-control" id="grpPayRate" type="number" min="0" max="100000000" step="0.0001" value="${previous?esc(previous.rate):''}" required></div>
            <div class="form-group"><label for="grpPayLessons">Bir oydagi reja darslari</label><input class="form-control" id="grpPayLessons" type="number" min="1" max="31" value="${esc(previous?.expectedLessons||12)}"></div>
            <div class="form-group"><label for="grpPayFrom">Qaysi oydan</label><input class="form-control" id="grpPayFrom" type="month" value="${next}"></div>
            <div class="form-group"><label for="grpPayUntil">Qaysi oygacha (ixtiyoriy)</label><input class="form-control" id="grpPayUntil" type="month"></div></div>
            <p class="grp-hint">Har bir asosiy/ikkinchi ustoz uchun alohida qoida kiriting. 0 — aniq nol stavka. Tushum ulushlari jami 100% dan oshmasligi kerak.</p><p id="grpPayError" class="grp-error" role="alert"></p>`,
            '<button type="button" class="btn-primary-sm" id="grpPaySave">Saqlash</button>',{wide:true,groupDialog:true});
        const groupEl=document.getElementById('grpPayGroup'),teacherEl=document.getElementById('grpPayTeacher'),modeEl=document.getElementById('grpPayMode');
        const teachers=()=>{const g=list.find(g=>g.id===groupEl.value);teacherEl.innerHTML=[...new Set([g?.teacherId,g?.secondTeacherId].filter(Boolean))].map(id=>`<option value="${esc(id)}"${id===previous?.teacherId?' selected':''}>${esc(groupTeacherName(id))}</option>`).join('');};
        const hint=()=>{document.getElementById('grpPayHint').textContent=hints[modeEl.value];document.getElementById('grpPayLessons').disabled=['hourly','lesson'].includes(modeEl.value);};
        groupEl.onchange=teachers;modeEl.onchange=hint;teachers();hint();
        document.getElementById('grpPaySave').onclick=async()=>{
            const btn=document.getElementById('grpPaySave');btn.disabled=true;
            try {
                await groupsApi('POST','/payroll/rules',{revision:config.revision,replaceId:previous?.id||'',rule:{groupId:groupEl.value,teacherId:teacherEl.value,mode:modeEl.value,
                    rate:document.getElementById('grpPayRate').value,expectedLessons:document.getElementById('grpPayLessons').value,
                    fromMonth:document.getElementById('grpPayFrom').value,untilMonth:document.getElementById('grpPayUntil').value}});
                await openRules();showMiniToast('Stavka saqlandi');
            } catch(err){document.getElementById('grpPayError').textContent=err.message;btn.disabled=false;}
        };
        groupEl.focus();
    }
    async function openConfirmation(groupId,month) {
        try{
            const p=await groupsApi('GET',`/payroll/preview?groupId=${encodeURIComponent(groupId)}&month=${encodeURIComponent(month)}`);
            openModal(`${p.groupName} — ${groupMonthLabel(month)} tasdig‘i`,
                `<p class="grp-hint">Bu ish haqi to‘lovi emas, tekshirilgan hisob nusxasi. Oldingi versiya o‘chmaydi. Yakka darslar maoshiga avtomatik qo‘shilmaydi. Joriy oy hali tugamagan bo‘lsa, keyingi darslar uchun qayta tasdiqlash kerak.</p>
                <p>${p.closed} yopilgan dars · ${p.hours} soat</p>
                ${reviewHtml(p.reviews||[],true)}
                ${(p.pendingReviews||[]).map(r=>`<button type="button" class="btn-ghost" data-pay-review="${esc(r.id)}">${esc(r.earningMonth)} qaytarim tekshiruvini ochish</button>`).join('')}
                <div class="form-group"><label for="grpPayConfirmMode">Tasdiqlash turi</label><select class="form-select" id="grpPayConfirmMode">${p.canCalculate?'<option value="calculated">Stavkalar bo‘yicha hisob</option>':''}<option value="manual">Admin tekshirgan summalar (butun guruh/oy hisobini almashtiradi)</option></select></div>
                <div id="grpPayManualRows"><p class="grp-hint">HR ro‘yxatidan faqat shu oyda ushbu guruhda ishlagan xodimlarga aniq summa kiriting. Bo‘sh xodim ushbu hisobga kirmaydi; 0 — tasdiqlangan nol. Butun guruh/oy natijasi almashtiriladi.</p>${p.teachers.map(t=>`<div class="form-group"><label for="payAmount-${esc(t.id)}">${esc(t.name)} — tekshirilgan summa</label><input class="form-control" id="payAmount-${esc(t.id)}" data-pay-teacher="${esc(t.id)}" type="number" min="0" max="1000000000" step="1"></div>`).join('')}</div>
                <div class="form-group"><label for="grpPayConfirmReason">Tekshiruv sababi/manbasi</label><textarea class="form-control" id="grpPayConfirmReason" minlength="10" maxlength="500"></textarea></div><p id="grpPayConfirmError" class="grp-error" role="alert"></p>`,
                '<button type="button" class="btn-ghost" id="grpPayConfirmRefresh">Qayta yuklash</button><button type="button" class="btn-primary-sm" id="grpPayConfirmSave">Hisobni tasdiqlash</button>',{wide:true,groupDialog:true});
            const mode=document.getElementById('grpPayConfirmMode'),error=document.getElementById('grpPayConfirmError'),save=document.getElementById('grpPayConfirmSave');
            if(p.pendingReviews?.length){save.disabled=true;error.textContent='Avval qaytarimning asl oy maoshi bo‘yicha tekshiruvini yakunlang.';}
            document.querySelectorAll('[data-pay-review]').forEach(btn=>btn.onclick=()=>openRefundReview(p,p.pendingReviews.find(r=>r.id===btn.dataset.payReview)));
            const update=()=>{document.getElementById('grpPayManualRows').hidden=mode.value!=='manual';};mode.onchange=update;update();
            document.getElementById('grpPayConfirmRefresh').onclick=()=>openConfirmation(groupId,month);
            save.onclick=async()=>{
                save.disabled=true;
                const body={groupId,month,basis:p.basis,previousId:p.previousId,reason:document.getElementById('grpPayConfirmReason').value};
                if(mode.value==='manual')body.manualRows=[...document.querySelectorAll('[data-pay-teacher]')].filter(el=>el.value.trim()!=='').map(el=>({teacherId:el.dataset.payTeacher,amount:el.value}));
                try{await groupsApi('POST','/payroll/confirm',body);await openReport(month);}
                catch(err){if(error.isConnected){error.textContent=err.message;save.disabled=false;}}
            };
        }catch(err){showMiniToast(err.message,4000);}
    }
    function openRefundReview(preview,review) {
        if(!review||review.state!=='pending')return;
        const approved=Array.isArray(review.evidence?.approvedVersionIds)?review.evidence.approvedVersionIds:[];
        openModal('Asl oy maoshi — qaytarim tekshiruvi',
            `<p class="grp-hint">Qaytarim hech qaysi tasdiqlangan maosh nusxasini o‘chirmaydi yoki avtomatik kamaytirmaydi. Tekshiruv yakunlangach, shu oy uchun yangi tasdiq faqat aniq qo‘lda kiritilgan summalar bilan beriladi.</p>
            <p><b>${esc(preview.groupName)} · ${esc(review.earningMonth)}</b></p>
            <p>Asl to‘lov: ${esc(review.originalPaymentId)} · ${esc(money(review.originalAmount))}<br>Qaytarim: ${esc(review.refundEntryId)} · ${esc(money(review.refundAmount))}</p>
            <p class="grp-hint">Oldingi tasdiq nusxalari: ${approved.length?approved.map(esc).join(', '):'ko‘rsatilmagan'}.</p>
            <div class="form-group"><label for="grpPayReviewReason">Tekshiruv sababi va maoshga ta’siri</label><textarea class="form-control" id="grpPayReviewReason" minlength="10" maxlength="500" required></textarea></div>
            <p id="grpPayReviewError" class="grp-error" role="alert"></p>`,
            '<button type="button" class="btn-primary-sm" id="grpPayReviewSave">Tekshiruvni yakunlash</button>',{wide:true,groupDialog:true});
        const save=document.getElementById('grpPayReviewSave'),reason=document.getElementById('grpPayReviewReason'),error=document.getElementById('grpPayReviewError');
        save.onclick=async()=>{
            save.disabled=true;
            try{
                await groupsApi('POST','/payroll/refund-review',{reviewId:review.id,expectedRevision:review.revision,
                    outcome:'manual-reviewed',reason:reason.value});
                await openConfirmation(preview.groupId,preview.month);
            }catch(err){if(error.isConnected){error.textContent=err.message;save.disabled=false;}}
        };
        reason.focus();
    }
    async function renderSalaryBlock(container,month) {
        try{
            const data=await groupsApi('GET',`/payroll/report?month=${encodeURIComponent(month)}`);
            if(!container.isConnected)return;
            container.innerHTML=`<h3>Guruhlar — alohida maosh va KPI manbasi</h3>${reportHtml(data,groupTeacherName)}<button type="button" class="btn-ghost" data-open-group-pay>Hisobot va oylik tasdiq</button>`;
            container.querySelector('[data-open-group-pay]').onclick=()=>openReport(month);
        }catch(err){if(container.isConnected)container.textContent=`Guruh maoshi yuklanmadi: ${err.message}`;}
    }
    return {reportHtml,reviewHtml,openReport,openRules,openConfirmation,renderSalaryBlock,canManage};
});
