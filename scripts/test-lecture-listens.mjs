import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
const files = new Map();
globalThis.window = new EventTarget();
globalThis.localStorage = {
  getItem: (k) => files.get(k) ?? null,
  setItem: (k, v) => files.set(k, v),
  removeItem: (k) => files.delete(k),
};
let ms = 0;
globalThis.performance = { now: () => ms };
Date.now = () => Date.parse('2026-12-29T09:00Z') + ms;
let tries = [];
globalThis.fetch = async (url, options) => {
  if (options.method === 'POST') {
    tries.push(JSON.parse(options.body));
    throw Error('offline');
  }
  throw Error('unexpected request');
};
const app = await import('../src/lib/lectureListens.ts');
const a = {
  currentTime: 300,
  playbackRate: 1,
  volume: 1,
  paused: false,
  muted: false,
  seeking: false,
  readyState: 4,
};
const one = 'abcdefghijk',
  two = 'bcdefghijkl';
function tick(seconds, id = one) {
  a.currentTime += seconds * a.playbackRate;
  ms += seconds * 1000;
  app.tickListen(id, a);
}
tick(0);
tick(10);
a.seeking = true;
tick(31);
a.seeking = false;
tick(0);
a.currentTime = 500;
tick(1);
tick(5);
a.muted = true;
tick(90);
a.muted = false;
tick(0);
a.paused = true;
tick(50);
a.paused = false;
tick(0);
a.readyState = 1;
tick(90);
a.readyState = 4;
tick(0);
app.breakListen();
tick(0, two);
tick(15, two);
app.breakListen();
tick(0);
tick(14);
assert.equal(tries.length, 0);
tick(1);
await setImmediate();
assert.equal(tries.length, 1);
assert.equal(tries[0].lesson, one);
assert.deepEqual(Object.keys(tries[0]).sort(), ['day', 'event', 'lesson']);
app.breakListen();
tick(0, two);
tick(15, two);
await setImmediate();
assert.equal(tries[0].event, tries[1].event);
const pending = () => JSON.parse(files.get('lectures.listens.v1') || '{}').pending;
assert.equal(pending().length, 2);
assert.equal(pending()[1].lesson, two);
const next = await import('../src/lib/lectureListens.ts?reloaded');
next.tickListen(two, a);
ms += 40000;
a.currentTime += 40;
next.tickListen(two, a);
assert.equal(pending().length, 2);
next.setCountEnabled(false);
assert.equal(pending(), undefined);
next.tickListen(one, a);
ms += 3000000;
a.currentTime += 3000;
next.tickListen(one, a);
assert.equal(tries.length, 2);
assert.equal(next.countEnabled(), false);
console.log('Integration OK: pause, mute, buffer, jump, 2 lesson IDs, retry ID, reload, privacy opt-out');

const local = await import('../src/lib/lectureInterests.ts');
local.creditInterest(one,119);
assert.equal(local.interests().history[one].seconds,119);
local.creditInterest(one,1);
assert.equal(JSON.parse(files.get('lectures.interests.v1')).history[one].seconds,120);
local.creditInterest(one,0,true,600);
assert.equal(local.interests().history[one].done,true);
local.creditInterest(two,0,true,600);
assert.equal(local.interests().history[two],undefined);
local.hideLecture(one,true);
assert.equal(local.homeVisit(),1);
assert.equal(local.homeVisit(),1);
window.dispatchEvent(new Event('podcast-reset'));
assert.equal(files.get('lectures.interests.v1'),undefined);
assert.deepEqual(local.interests(),{history:{},hidden:[]});
assert.equal(tries.length,2);
console.log('PASS local interest threshold, completion, jump, daily visit and reset');
