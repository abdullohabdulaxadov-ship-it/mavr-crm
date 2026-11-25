(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentLeadIdentity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    function linkedIndex(students, leadId) {
        if (!Array.isArray(students) || typeof leadId !== 'string' || !leadId) return -1;
        return students.findIndex(student => student?.leadRef?.id === leadId);
    }
    function conversionAction(lead) {
        if (!lead?.activeStudentId) return 'promote';
        return lead.activeSelection?.groupId ? 'cash' : 'review';
    }
    return { linkedIndex, conversionAction };
});
