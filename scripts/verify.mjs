import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const errors = [];

function walk(dir) {
    const out = [];
    for (const entry of readdirSync(dir)) {
        if (entry === '.git' || entry === 'node_modules') continue;
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) out.push(...walk(full));
        else out.push(full);
    }
    return out;
}

const files = walk(root);
const jsFiles = files.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const cssFiles = files.filter((f) => f.endsWith('.css'));

// 1. Syntax check every JS/MJS file
for (const file of jsFiles) {
    try {
        execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
        errors.push(`Syntax error in ${relative(root, file)}: ${err.stderr?.toString() || err.message}`);
    }
}

// 2. Security & hygiene checks on application JS (exclude scripts/verify.mjs and tests/)
for (const file of jsFiles) {
    const rel = relative(root, file).replace(/\\/g, '/');
    if (rel.startsWith('scripts/') || rel.startsWith('tests/')) continue;
    const code = readFileSync(file, 'utf8');
    if (code.includes('innerHTML')) errors.push(`${rel}: forbidden innerHTML usage`);
    if (code.includes('outerHTML')) errors.push(`${rel}: forbidden outerHTML usage`);
    if (code.includes('document.write')) errors.push(`${rel}: forbidden document.write usage`);
    if (/\balert\s*\(/.test(code)) errors.push(`${rel}: forbidden blocking alert()`);
    if (/\bconfirm\s*\(/.test(code)) errors.push(`${rel}: forbidden blocking confirm()`);
    if (/\bprompt\s*\(/.test(code)) errors.push(`${rel}: forbidden blocking prompt()`);
    if (code.includes('localStorage.clear')) errors.push(`${rel}: forbidden localStorage.clear()`);
    if (code.includes('pushState')) errors.push(`${rel}: forbidden history.pushState trap`);
    if (/\beval\s*\(/.test(code) || /\bnew\s+Function\s*\(/.test(code)) errors.push(`${rel}: forbidden dynamic code execution`);
}

// 3. HTML checks (no inline onclick, all <label for> valid, module script present, toggle aria-label)
for (const file of htmlFiles) {
    const rel = relative(root, file).replace(/\\/g, '/');
    const html = readFileSync(file, 'utf8');
    if (/\bonclick\s*=/i.test(html)) errors.push(`${rel}: inline onclick handler found`);
    if (!html.includes('type="module"') || !html.includes('js/main.js')) {
        errors.push(`${rel}: missing ES module script js/main.js`);
    }
    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/<label\b[^>]*>/gi)) {
        const forMatch = m[0].match(/\bfor="([^"]+)"/i);
        if (!forMatch) {
            errors.push(`${rel}: <label> missing for attribute: ${m[0]}`);
        } else if (!ids.has(forMatch[1])) {
            errors.push(`${rel}: <label for="${forMatch[1]}"> has no matching id`);
        }
    }
    if (rel !== 'index.html' && !html.includes('aria-label="Toggle navigation sidebar"')) {
        errors.push(`${rel}: sidebar toggle missing aria-label`);
    }
}

// 4. CSS print check
for (const file of cssFiles) {
    const rel = relative(root, file).replace(/\\/g, '/');
    const css = readFileSync(file, 'utf8');
    if (!css.includes('@media print')) errors.push(`${rel}: missing @media print rules`);
}

if (errors.length > 0) {
    console.error('Verification FAILED:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
}

console.log(`Verification PASSED (${jsFiles.length} JS/MJS, ${htmlFiles.length} HTML, ${cssFiles.length} CSS files).`);
