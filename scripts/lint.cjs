// Yengil lint: barcha server va brauzer JS fayllarining sintaksisini tekshiradi
// (eslint.config.mjs Next.js shabloni — bu loyihada eslint o'rnatilmagan).
'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['vendor', 'node_modules', 'data'].includes(e.name) ? [] : walk(p);
    return /\.(c?js)$/.test(e.name) ? [p] : [];
});
const files = [...walk(path.join(root, 'server')), ...walk(path.join(root, 'js')), ...walk(path.join(root, 'scripts'))];
let bad = 0;
for (const f of files) {
    const esm = f.includes(`${path.sep}js${path.sep}jamoa${path.sep}`);
    try {
        execFileSync(process.execPath, [...(esm ? ['--experimental-default-type=module'] : []), '--check', f], { stdio: 'pipe' });
    } catch (e) {
        bad++;
        console.error(`✗ ${path.relative(root, f)}\n${String(e.stderr || e.message).split('\n').slice(0, 6).join('\n')}`);
    }
}
console.log(`${files.length - bad}/${files.length} fayl sintaksisi to'g'ri`);
process.exit(bad ? 1 : 0);
