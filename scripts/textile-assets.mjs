// node --experimental-strip-types scripts/textile-assets.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { textileIcons } from '../src/lib/textile.ts';

export function* textileAssets() {
  for (const [theme, { join, weight, paths }] of Object.entries(textileIcons)) {
    for (const [tab, d] of Object.entries(paths)) {
      const name = theme + '-' + tab;
      const dir = new URL(`../ios/App/App/Assets.xcassets/${name}.imageset/`, import.meta.url);
      const filename = name + '.svg';
      const catalog = {
        images: [{ filename, idiom: 'universal' }],
        info: { author: 'xcode', version: 1 },
        properties: { 'preserves-vector-representation': true, 'template-rendering-intent': 'template' },
      };
      yield [new URL('Contents.json', dir), JSON.stringify(catalog, null, 2) + '\n'];
      yield [new URL(filename, dir), `<svg xmlns="http://www.w3.org/2000/svg" width="25" height="25" viewBox="0 0 24 24">
  <path d="${d}" fill="none" stroke="#000" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="${join}"/>
</svg>\n`];
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [file, body] of textileAssets()) {
    mkdirSync(new URL('.', file), { recursive: true });
    writeFileSync(file, body);
  }
}
