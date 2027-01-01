import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_THEMES } from '../src/hooks/useTheme.ts';

const read = file => readFileSync(file, 'utf8');
function checkIcon(path, width) {
  const png = readFileSync(path);
  assert.equal(png.readUInt32BE(16), width, path);
  assert.equal(png.readUInt32BE(20), width, path);
  assert.equal(png[25], 2, path + ' must be opaque RGB');
}
const alternatives = [...ALL_THEMES.filter(id => id !== 'saf'), 'book'];
assert.equal(JSON.parse(read('brand.json')).icon, 'saf');
for (const id of ALL_THEMES) {
  const art = readFileSync('public/brand/themes/' + id + '.webp');
  assert.equal(art.toString('ascii', 8, 12), 'WEBP');
}
const project = read('ios/App/App.xcodeproj/project.pbxproj');
const builds = [...project.matchAll(/ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = "([^"]+)";/g)];
assert.equal(builds.length, 2, 'Alternate app icons for Debug & Release');
for (const [,names] of builds) assert.deepEqual(names.split(' ').sort(), [...alternatives].sort());
const android = 'android/app/src/main/';
const manifest = read(android + 'AndroidManifest.xml');
assert.equal(manifest.match(/android.intent.category.LAUNCHER/g).length, ALL_THEMES.length + 1);
checkIcon('logo.png', 1024);
checkIcon('public/icons/icon-180.png', 180);
assert.deepEqual(readFileSync('assets/icon.png'),readFileSync('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'));
for (const [density, size] of Object.entries({ldpi:81, mdpi:108, hdpi:162, xhdpi:216, xxhdpi:324, xxxhdpi:432})) {
  const base = android + 'res/mipmap-' + density + '/ic_launcher_';
  checkIcon(base + 'background.png', size);
  const primary = readFileSync(base + 'foreground.png');
  assert.equal(primary.readUInt32BE(16), size);
  assert.equal(primary.readUInt32BE(20), size);
  assert.equal(primary[25], 6, 'Primary foreground needs alpha');
}
for (const id of ['AppIcon', ...alternatives]) {
  const catalog = 'ios/App/App/Assets.xcassets/' + id + '.appiconset/';
  checkIcon(catalog + JSON.parse(read(catalog + 'Contents.json')).images[0].filename, 1024);
  const alias = manifest.split('<activity-alias').slice(1).map(s => s.split('</activity-alias>')[0])
    .find(s => s.includes('android:name=".launcher.' + id + '"'));
  assert.ok(alias?.includes('android:enabled="' + (id === 'AppIcon') + '"'), id);
  assert.match(alias, /android:targetActivity=".MainActivity"/);
  if (id === 'AppIcon') {
    assert.ok(alias.includes('@mipmap/ic_launcher"'));
    continue;
  }
  checkIcon('public/app-icons/' + id + '.png', 180);
  assert.ok(alias.includes('@mipmap/launcher_' + id + '"'));
  checkIcon(android + 'res/mipmap-xxxhdpi/launcher_' + id + '.png',192);
  const xml = read(android + 'res/mipmap-anydpi-v26/launcher_' + id + '.xml');
  assert.ok(xml.includes('@drawable/icon_' + id + '"'));
  assert.ok(xml.includes('@drawable/mark_' + id + '"'));
  const foreground = readFileSync(android + 'res/drawable-xxxhdpi/mark_' + id + '.png');
  assert.equal(foreground.readUInt32BE(16), 432);
  assert.equal(foreground.readUInt32BE(20), 432);
  assert.equal(foreground[25], 6, 'Adaptive mask needs alpha');
  checkIcon(android + 'res/drawable-xxxhdpi/icon_' + id + '.png',432);
}
console.log('Verified default + ' + ALL_THEMES.length + ' iOS, Android and preview icon sets');
