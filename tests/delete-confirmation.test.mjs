import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The platform delete confirmation must be a modal. When it was rendered inline
// after the lists, tapping the button on a long list put the confirmation below the
// fold and the button looked dead (production 1794880105, 12 buildings).
const view = await readFile(new URL('../src/components/MoreView.tsx', import.meta.url), 'utf8');

test('the delete confirmation is rendered in the app destructive dialog', () => {
  assert.match(view, /import \{ DestructiveActionDialog \} from '\.\/DestructiveActionDialog';/);
  assert.match(view, /<DestructiveActionDialog/);
  assert.match(view, /title=\{deleteTarget\.kind === 'building'/);
  // the phrase input lives inside that dialog
  const dialogStart = view.indexOf('<DestructiveActionDialog');
  const inputAt = view.indexOf('aria-label="تأكيد الحذف"');
  assert.ok(dialogStart > -1 && inputAt > dialogStart, 'the confirmation input is outside the dialog');
});

test('no inline confirmation card is left in the list flow', () => {
  // The old markup opened a plain <div> with the same input; it must not come back.
  assert.ok(!/deleteTarget && <div className="space-y-2 rounded-xl border border-red-300/.test(view));
});

test('the row buttons open the dialog for the exact row', () => {
  assert.match(view, /onClick=\{\(\) => openDelete\('building', b\.id, b\.name\)\}/);
  assert.match(view, /onClick=\{\(\) => openDelete\('account', row\.user_id, row\.full_name \|\| row\.email\)\}/);
});

test('the result message is not left at the bottom of the list either', () => {
  // It was a plain paragraph after the lists; now it is a fixed banner.
  assert.match(view, /deleteMessage && <div role="status" className="fixed/);
});
