import assert from 'node:assert/strict';
import { action } from '../voiceActions.js';
import { special } from '../voiceIntent.js';
import { HELP } from '../voiceHelp.js';

const norm = (t) => t.toLowerCase().replace(/[.,!?'"“”]/g, ' ').replace(/\s+/g, ' ').trim();
assert.deepEqual(action('add a task to wipe the shelves'), { a: 'addTask', title: 'wipe the shelves' });
assert.deepEqual(action('tambah tugas lap rak'), { a: 'addTask', title: 'lap rak' });
assert.equal(action('buang tugas lap rak').a, 'delTask');
assert.deepEqual(action('tukar had tulis off 30'), { a: 'limit', key: 'limit', n: 30 });
assert.deepEqual(action('stop detecting'), { a: 'detect', on: false });
assert.deepEqual(action('show the last 30 days'), { a: 'range', n: 30 });

assert.deepEqual(action('tukar gambar profil'), { a: 'photo', kind: 'avatar' });
assert.deepEqual(action('change my cover photo'), { a: 'photo', kind: 'cover' });
assert.equal(action('upload a photo').a, 'upload');
assert.equal(action('show calendar').a, 'calendar');
assert.equal(action('change my username').a, 'editName');
assert.equal(action('tunjuk profil aina').a, 'viewProfile'); // fruit photo, not the profile

/* ordinary stock commands stay ordinary */
for (const t of ['order 20 kg guava', 'order 20 kilo jambu', 'receive 10 kg guava', 'terima 10 kilo jambu', 'waste 1 kg guava', 'buang 1 kilo jambu',
  'we used 2 kg guava', 'guna 2 kilo jambu', 'how much guava is left', 'why did costs rise', 'give me a summary', 'show low stock', 'open stock', 'buka rules',
  'what should i order', 'apa patut order', 'add 5 kg of new product guava', 'i need 500 g guava for a cake', 'mute', 'change language to malay'])
  assert.equal(action(t), null, t);

/* every example the help panel offers is understood: here, or by an older fixed intent */
const older = /^(open|buka) (stock|stok)$|^(we used|guna) 2|summary|ringkasan|left|tinggal|waiting|menunggu|^(approve|lulus|reject|tolak)$|why did costs|kenapa kos/;
for (const list of Object.values(HELP)) for (const row of list) for (const s of row.slice(0, 2)) {
  const t = norm(s.replace('{a}', 'guava'));
  assert.ok(special(t) || action(t) || older.test(t), s);
}
console.log('voiceActions ok');

/* phone notifications: this phone, or the owner's company switches */
import assert2 from 'node:assert';
assert2.deepEqual(action('turn on notifications'), { a: 'push', on: true });
assert2.deepEqual(action('matikan notifikasi'), { a: 'push', on: false });
assert2.deepEqual(action('turn off notifications for low stock'), { a: 'pushRule', key: 'pushLow', on: false });
assert2.deepEqual(action('show notifications'), { a: 'notes' });
