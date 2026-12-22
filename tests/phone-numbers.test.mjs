// Unit test for the resident-mobile normaliser that feeds wa.me.
// Run with: node tests/phone-numbers.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const out = mkdtempSync(path.join(tmpdir(), 'phone-numbers-'));
const bundle = path.join(out, 'phoneNumbers.mjs');
await build({
  entryPoints: ['src/services/phoneNumbers.ts'],
  bundle: true,
  format: 'esm',
  outfile: bundle,
});
const { normalizeEgyptianMobile, whatsappRecipient } = await import(bundle);

let passed = 0;
const check = (label, actual, expected) => {
  assert.deepEqual(actual, expected, `${label}: got ${JSON.stringify(actual)}`);
  passed += 1;
  console.log('PASS', label);
};

const ok = (e164) => ({ ok: true, e164 });
const bad = (shown) => ({ ok: false, reason: 'invalid', shown });

// The five cases the report named.
check('01280720114 → +20', normalizeEgyptianMobile('01280720114'), ok('+201280720114'));
check('1280720114 → +20', normalizeEgyptianMobile('1280720114'), ok('+201280720114'));
check('+201280720114 left alone', normalizeEgyptianMobile('+201280720114'), ok('+201280720114'));
check('00201280720114 → +20', normalizeEgyptianMobile('00201280720114'), ok('+201280720114'));
check('junk string refused', normalizeEgyptianMobile('مش رقم'), { ok: false, reason: 'invalid', shown: 'مش رقم' });

// Formatting and other shapes the field can hold.
check('spaces and dashes', normalizeEgyptianMobile('010 1234-5678'), ok('+201012345678'));
check('brackets', normalizeEgyptianMobile('(+20) 100 123 4567'), ok('+201001234567'));
check('bare 20 prefix', normalizeEgyptianMobile('201280720114'), ok('+201280720114'));
check('empty refused as missing', normalizeEgyptianMobile(''), { ok: false, reason: 'missing', shown: '' });
check('null refused as missing', normalizeEgyptianMobile(null), { ok: false, reason: 'missing', shown: '' });
check('landline refused', normalizeEgyptianMobile('0223456789'), bad('0223456789'));
check('too short refused', normalizeEgyptianMobile('0128072'), bad('0128072'));
check('foreign number refused', normalizeEgyptianMobile('+971501234567'), bad('+971501234567'));
check('letters around digits refused', normalizeEgyptianMobile('abc123'), bad('abc123'));

// The value handed to wa.me never carries the plus or a leading zero.
check('wa.me recipient', whatsappRecipient(ok('+201280720114')), '201280720114');
check('wa.me recipient for refused number', whatsappRecipient(bad('0128072')), null);

console.log(`\n${passed} assertions passed`);
