(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentTrialSelection = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const isDate = value => {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(`${value}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    const courseMatches = (options, group, lang) => (options.courses || []).some(course =>
        course.id === group.courseId && course.lang === lang);
    const scheduled = group => !group.archived && /^([01]\d|2[0-3]):[0-5]\d$/.test(group.timeStart || '')
        && Array.isArray(group.weekdays) && group.weekdays.some(day => Number.isInteger(day) && day >= 0 && day <= 6);
    const withinWindow = (group, today) => !group.endDate || group.endDate >= today;
    function eligibleGroups(options, lang, today) {
        return (options.groups || []).filter(group => courseMatches(options, group, lang)
            && scheduled(group) && withinWindow(group, today));
    }
    function findSalesGroup(options, lang, number, today = '0000-01-01') {
        const matches = eligibleGroups(options, lang, today).filter(group => group.salesLang === lang
            && Number.isInteger(Number(group.salesNumber)) && Number(group.salesNumber) === Number(number));
        return matches.length === 1 ? matches[0] : null;
    }
    function dateAllowed(group, date, today) {
        if (!isDate(date) || !isDate(today) || !scheduled(group) || date < today
            || group.startDate && date < group.startDate || group.endDate && date > group.endDate) return false;
        const dateValue = new Date(`${date}T00:00:00Z`);
        const todayValue = new Date(`${today}T00:00:00Z`);
        return dateValue.getTime() - todayValue.getTime() <= 365 * 86400000
            && group.weekdays.includes(dateValue.getUTCDay());
    }
    return { eligibleGroups, findSalesGroup, dateAllowed };
});
