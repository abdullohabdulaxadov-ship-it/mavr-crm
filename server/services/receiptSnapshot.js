'use strict';
const { createHash } = require('node:crypto');

function normalized(value) {
    if (Array.isArray(value)) return value.map(normalized);
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        return Object.fromEntries(Object.keys(value).sort().map(key => [key, normalized(value[key])]));
    }
    return value;
}
const canonicalJson = value => JSON.stringify(normalized(value));
const digest = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
module.exports = { canonicalJson, digest };
