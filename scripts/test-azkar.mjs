import assert from 'node:assert/strict';
import { readDay, completed, changeCount } from '../src/lib/azkarDay.ts';
import { isTap, insidePad, loadTasbih, looks, lookLabels, storageKey } from '../src/lib/tasbih.ts';

const db = new Map();
let full = false;
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: k => db.get(k) ?? null,
  setItem(k, v) {
    if (full) throw new Error('QuotaExceededError');
    db.set(k, v);
  },
}});
const entry = { id:'test', recommended_count:3 };
const dayKey = 'azkar.day.v1';
changeCount(entry);
db.set(dayKey, JSON.stringify({date:'yesterday', counts:{test:2}}));
assert.deepEqual(readDay().counts, {});
assert.equal(changeCount(entry).counts.test, 1);
full = true;
assert.equal(changeCount(entry).counts.test, 2);
assert.equal(readDay().counts.test, 2);
assert.equal(completed(entry, changeCount(entry).counts), true);
full = false;
assert.equal(changeCount(entry).counts.test, 3);
assert.equal(completed(entry, changeCount(entry, true).counts), false);
db.set(storageKey, JSON.stringify({count:22, vibration:false, goal:99}));
assert.deepEqual(loadTasbih(), {count:22, vibration:false, look:'jade'});
db.set(storageKey, JSON.stringify({count:36, vibration:false, look:'girih'}));
assert.deepEqual(loadTasbih(), {count:36, vibration:false, look:'jade'});
assert.deepEqual(looks, ['jade', 'jade-night', 'water', 'lanterns', 'astrolabe', 'ink', 'chronometer', 'steel', 'pearl', 'eclipse', 'polar', 'forge', 'jellyfish']);
assert.equal(new Set(looks.map(look => lookLabels[look])).size, 13);
for (const look of looks) {
  const state = {count: 87, vibration: false, look};
  db.set(storageKey, JSON.stringify(state));
  assert.deepEqual(loadTasbih(), state);
}
db.set(storageKey, JSON.stringify({count:100, vibration:false, look:'water'}));
assert.deepEqual(loadTasbih(), {count:100, vibration:false, look:'water'});
db.set(storageKey, JSON.stringify({count:-2, look:"invalid"}));
assert.deepEqual(loadTasbih(), {count:0, vibration:true, look:"jade"});
const start = {id:1, x:100, y:100, time:42};
assert.ok(isTap(start, 104, 101, 160));
assert.ok(!isTap(start, 130, 100, 120));
assert.ok(!isTap(start, 100, 100, 760));
assert.ok(!insidePad(20, 100, {left:0,top:0,right:400,bottom:600},400,600));
console.log('Azkar daily counts, failed writes, tasbih settings and tap guards passed');
