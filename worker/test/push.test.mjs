import assert from 'node:assert';
import { webcrypto as c, createECDH, randomBytes } from 'node:crypto';
import { cleanMessages, sameSecret, sendAll } from '../push.js';

const b64 = (b) => Buffer.from(b).toString('base64url');
const pair = () => { const e = createECDH('prime256v1'); e.generateKeys(); return e; };
const v = pair(), phone = pair();
const good = { endpoint: 'https://web.push.apple.com/abc', p256dh: b64(phone.getPublicKey()), auth: b64(randomBytes(16)), title: 'Hi', body: 'x', url: '/stock' };

assert.equal(cleanMessages({ messages: [good, { ...good, endpoint: 'https://evil.com/x' }, { ...good, title: '' }] }).length, 1);
assert.equal(cleanMessages({ messages: [{ ...good, url: 'https://evil.com' }] })[0].url, '/');
assert.equal(await sameSecret('abc', 'abc'), true);
assert.equal(await sameSecret('abd', 'abc'), false);
assert.equal(await sameSecret('', ''), false);

const sent = [];
const env = { VAPID_PUBLIC_KEY: b64(v.getPublicKey()), VAPID_PRIVATE_KEY: b64(v.getPrivateKey()), VAPID_SUBJECT: 'https://example.com' };
const n = await sendAll([good], env, async (url, req) => { sent.push({ url, req }); return { ok: true }; });
assert.equal(n, 1);
assert.equal(sent[0].req.headers['content-encoding'], 'aes128gcm');
assert.match(sent[0].req.headers.authorization, /^(vapid|WebPush) /i);
console.log('push worker OK');
