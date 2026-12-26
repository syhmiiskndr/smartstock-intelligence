import assert from 'node:assert/strict';
import { special } from '../voiceIntent.js';

const is = (s, want) => assert.deepEqual(special(s), want, s);
is('receive order 12', { k: 'receivePO', no: 12 });
is('terima order 12', { k: 'receivePO', no: 12 });
is('cancel order 12', { k: 'cancelPO', no: 12 });
is('batalkan order 12', { k: 'cancelPO', no: 12 });
is('where is my guava order', { k: 'orderStatus' });
is('order jambu dah sampai mana', { k: 'orderStatus' });
is('show order activity', { k: 'activity', filter: 'orders' });
is('who received stock today', { k: 'activity', filter: 'stock' });
is('set ordering to auto order', { k: 'autonomy', level: 'auto' });
is('tukar kepada auto order', { k: 'autonomy', level: 'auto' });
is('turn off low stock alerts', { k: 'rule', rule: 'lowAlert', on: false });
is('matikan amaran stok rendah', { k: 'rule', rule: 'lowAlert', on: false });
is('set expiry warning to 5 days', { k: 'expDays', days: 5 });
is('tukar amaran luput 5 hari', { k: 'expDays', days: 5 });
is('let admins see cost', { k: 'rule', rule: 'adminFinance', on: true });
is('jangan benarkan admin tengok kos', { k: 'rule', rule: 'adminFinance', on: false });
is('log out', { k: 'logout' });
is('log keluar', { k: 'logout' });
is('mula kamera', { k: 'startCamera' });
is('how much is guava per kilo', { k: 'itemPrice' });
is('berapa harga jambu', { k: 'itemPrice' });
is('berapa kos jambu', { k: 'itemCost' });
is('when does guava expire', { k: 'itemExpiry' });
is('bila jambu luput', { k: 'itemExpiry' });
// ordinary commands must still reach the normal rules
for (const s of ['order 20 kg guava', 'order 20 kilo jambu', 'what should i order', 'we used 2 kg guava', 'receive 10 kg guava', 'waste 1 kg guava',
  'why did costs rise', 'how much is the cost today', 'how much guava is left', 'when will guava run out', 'open activity', 'receive stock', 'set guava price to 6 ringgit', 'scan this fruit'])
  is(s, null);
console.log('voiceIntent ok');
