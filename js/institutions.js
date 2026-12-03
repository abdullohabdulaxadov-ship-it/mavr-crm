// Muassasalar (6-bosqich): turlari va sinf/kurs oralig'i — server, desktop va Jamoa uchun yagona.
// Maktablar eski katalogda (json_data.schoolDirectory) saqlanadi; boshqa turlar — institutions jadvalida.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MAVR_INSTITUTIONS = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const TYPES = [
        { id: 'maktab', label: 'Maktab', unit: 'sinf', min: 1, max: 11 },
        { id: 'litsey', label: 'Litsey', unit: 'kurs', min: 1, max: 3 },
        { id: 'kollej', label: 'Kollej', unit: 'kurs', min: 1, max: 3 },
        { id: 'texnikum', label: 'Texnikum', unit: 'kurs', min: 1, max: 3 },
        { id: 'universitet', label: 'Universitet', unit: 'kurs', min: 1, max: 4 },
    ];
    const byId = id => TYPES.find(t => t.id === id) || null;
    const grades = id => { const t = byId(id); return t ? Array.from({ length: t.max - t.min + 1 }, (_, i) => `${t.min + i}-${t.unit}`) : []; };
    const validGrade = (id, g) => grades(id).includes(String(g));
    return { TYPES, byId, grades, validGrade };
});
