// Regenerate the primary master, adaptive layers and themed icons with Node 22,
// --experimental-strip-types and Playwright Chromium (PLAYWRIGHT_CORE, CHROME_PATH).
// Then run npm run brand:generate for the launch screens and primary sizes.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ALL_THEMES } from '../../src/hooks/useTheme.ts';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const write = (file, data) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};
const source = file => 'data:image/' + (file.endsWith('.svg') ? 'svg+xml' : file.split('.').pop()) +
  ';base64,' + readFileSync(file).toString('base64');
const brand = JSON.parse(readFileSync('brand.json','utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({viewport: {width:1024, height:1024}});
  await page.setContent('<style>body{margin:0}canvas{display:block}</style><canvas width="1024" height="1024"></canvas>');
  const res = 'android/app/src/main/res';
  async function alternative(page,selector,id,png) {
    const catalog = 'ios/App/App/Assets.xcassets/' + id + '.appiconset/';
    write(catalog + id + '.png',png);
    write(catalog + 'Contents.json',JSON.stringify({
      images:[{idiom:'universal',size:'1024x1024',filename:id+'.png',platform:'ios'}],
      info:{author:'xcode',version:1},
    },null,2)+'\n');
    for (const size of [180,192]) {
      await page.locator(selector).evaluate((c,size) => { c.style.width = c.style.height = size + 'px'; }, size);
      write(size===180?'public/app-icons/'+id+'.png':res+'/mipmap-xxxhdpi/launcher_'+id+'.png',
        await page.screenshot({clip:{x:0,y:0,width:size,height:size}}));
    }
    await page.locator(selector).evaluate(c => { c.style.width = c.style.height = ''; });
    write(res+'/mipmap-anydpi-v26/launcher_'+id+'.xml',
      '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
      '    <background android:drawable="@drawable/icon_'+id+'" />\n' +
      '    <foreground android:drawable="@drawable/mark_'+id+'" />\n</adaptive-icon>\n');
  }

  // The standalone book remains available separately from the theme set.
  {
    // The 72dp visible area of a 108dp adaptive layer matches the square master.
    const book = await browser.newPage({ viewport: {width:1024, height:1024} });
    await book.setContent('<style>body{margin:0}svg{display:block}</style>' +
      readFileSync('scripts/brand/book.svg','utf8'));
    await alternative(book,'svg','book',await book.screenshot());
    await book.locator('svg').evaluate(svg => svg.setAttribute('viewBox','-256 -256 1536 1536'));
    for (const part of ['background','foreground']) {
      await book.evaluate(part => {
        document.getElementById('background').style.display = part === 'background' ? '' : 'none';
        document.getElementById('foreground').style.display = part === 'foreground' ? '' : 'none';
        // Extend the radial gradient through the parallax margin.
        const rect = document.getElementById('background');
        for (const key of ['x','y']) rect.setAttribute(key,'-256');
        for (const key of ['width','height']) rect.setAttribute(key,'1536');
        const gradient = document.getElementById('ink');
        gradient.setAttribute('gradientUnits','userSpaceOnUse');
        gradient.setAttribute('cx','327.68');
        gradient.setAttribute('cy','0');
        gradient.setAttribute('r','1085.44');
      },part);
      const file = part === 'foreground' ? 'mark_book' : 'icon_book';
      await book.setViewportSize({width:432,height:432});
      await book.locator('svg').evaluate(el => { el.style.width = el.style.height = '432px'; });
      write(res+'/drawable-xxxhdpi/'+file+'.png',await book.screenshot({
        omitBackground: part === 'foreground',
      }));
    }
    await book.close();
  }
  for (const id of ALL_THEMES) {
    const textile = ['carpet','suzani'].includes(id);
    const layers = await page.evaluate(async ({id, logo, art, centerY, textile}) => {
      const load = async url => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
      };
      const canvas = document.querySelector('canvas');
      const ctx = canvas.getContext('2d');
      const palette = {
        light:   ['#ffffff','#edeff2','#191b22','#ac7932'],
        dark:    ['#323237','#07080b','#ffffff','#a3a7b3'],
        aurora:  ['#fff6df','#dcbc8a','#39251b','#9c5b21'],
        aurora2: ['#092e30','#040c17','#effffc','#66ffca'],
        cosmos:  ['#4b367d','#0c0a25','#fff2ff','#c9a1ff'],
        neon:    ['#052a28','#050a16','#e5fff7','#3bffad'],
        pixels:  ['#195a7a','#0a1636','#efffff','#76ffe0'],
        tokyo:   ['#ef8ca3','#341438','#fff9ed','#ffb8d2'],
        titan:   ['#292e3c','#080a11','#f6f8ff','#ff4959'],
        grove:   ['#305444','#091817','#fff8de','#dfcd84'],
        saf:     ['#45342d','#0f0b0a','#fff9f2','#efbb75'],
        tide:    ['#112f62','#020b23','#eef6ff','#8bd9ff'],
        carpet:  ['#9a242f','#3d081a','#fff3cf','#ffc262'],
        suzani:  ['#163c3a','#072327','#fff6d9','#ff876f'],
      }[id];
      const [top,bottom,ink,accent] = palette;
      const grad = ctx.createLinearGradient(256,0,768,1024);
      grad.addColorStop(0,top);
      grad.addColorStop(1,bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0,0,1024,1024);
      const path = (d, color, width = 0) => {
        if (width) {
          ctx.lineWidth = width;
          ctx.strokeStyle = color;
          ctx.stroke(new Path2D(d));
        } else {
          ctx.fillStyle = color;
          ctx.fill(new Path2D(d));
        }
      };
      const ellipse = (x,y,a,b,rotation,color,width = 0) => {
        ctx.beginPath();
        ctx.ellipse(x,y,a,b,rotation,0,2*Math.PI);
        ctx.lineWidth = width;
        ctx.fillStyle = ctx.strokeStyle = color;
        if (width) ctx.stroke(); else ctx.fill();
      };
      if (id === 'carpet' || id === 'suzani') {
        const pattern = await load(art);
        for (let k=0; k<2; k++) {
          ctx.drawImage(pattern,-50,-94,1124,337);
          ctx.translate(1024,1024);
          ctx.rotate(Math.PI);
        }
        ctx.resetTransform();
      } else if (id === 'saf') {
        const rows = await load(art);
        const size = 1024 / Math.min(rows.width,rows.height);
        ctx.drawImage(rows,(1024-rows.width*size)/2,(1024-rows.height*size)/2,rows.width*size,rows.height*size);
        ctx.fillStyle = '#240f0a52';
        ctx.fillRect(0,0,1024,1024);
      } else if (id === 'aurora') {
        ctx.fillStyle = '#75451049';
        for(let i=16; i<1024; i+=32) for(let j=16; j<1024; j+=32) ctx.fillRect(i,j,4,4);
        for(const r of [438,456]) ellipse(512,512,r,r,0,'#a0642866',3);
      } else if (id === 'cosmos') {
        for(const r of [620,674,717]) ellipse(512,512,r,r*.47,-.56,'#c7a3ff88',4);
        ellipse(760,146,36,36,0,'#ecceff');
        ellipse(200,902,18,18,0,'#bc97f8');
      } else if (id === 'aurora2') {
        for (let i=0; i<130; i++) {
          ctx.globalAlpha = .33 * (1-i/130);
          path('M-20 '+(390-i*3)+' C240 450 550 '+(-160-i*2)+' 1040 '+(165-i*3),i<50 ? '#50ffc6' : '#51aaff',6);
          path('M0 '+(1010-i*2)+' Q420 '+(670+i*2)+' 1050 '+(842-i*3),'#259eec',5);
        }
        ctx.globalAlpha = 1;
      } else if (id === 'grove') {
        for(let k=0;k<2;k++){
          path('M-30 670 Q-30 70 776 0','#b5c887',8);
          for (let i=0; i<6; i++) {
            const t=i/6;
            const x=-30+806*t*t, y=670*(1-t)**2+140*t*(1-t);
            for(const dir of [-1,1]) {
              ctx.save();
              ctx.translate(x,y);
              ctx.rotate(-1.5+1.5*t+.65*dir);
              path('M0 0Q64 -79 176 0Q78 53 0 0',i%2?'#72966a':'#9fae6c');
              ctx.restore();
            }
          }
          ctx.translate(1024,1024);
          ctx.rotate(Math.PI);
        }
        ctx.resetTransform();
      } else if (id === 'titan' || id === 'tokyo') {
        const tokyo = id === 'tokyo';
        ellipse(512,535,423,423,0,tokyo?'#eb465e':'#f42b44',tokyo?0:25);
        path('M-50 418 L150 342 302 404 481 263 685 396 933 205 1080 273V1050H-50Z',tokyo?'#731f49':'#363d4e');
        path('M-50 505 L327 303 500 438 860 316 1070 520V1050H-50Z',tokyo?'#371332':'#12151f');
        for(let i=0;i<7;i++) path('M-5 '+(914+i*30)+' L1028 '+(720+i*45),accent+'77',6);
      } else if (id === 'tide') {
        for(let i=0;i<32;i++){
          path('M-5 '+(617+i*16)+' C315 '+(1100+i*2)+' 745 '+(532+i*20)+' 1030 '+(730+i*7), i%6 ? '#5998e8aa':'#baf1ff',i%6?4:7);
          path('M-5 '+(240-i*11)+' Q460 '+(-40+i*8)+' 1030 '+(259-i*17),'#58baff52',3);
        }
      } else if (id === 'pixels') {
        for(let i=0;i<16;i++) for(let j=0;j<16;j++){
          if (Math.abs(7.5-j)<5 && i>1 && i<14) continue;
          ctx.fillStyle=['#33c4bd','#2888bc','#124671','#93ffe4','#2e6796'][(i*5+j*2+i*j)%5];
          ctx.fillRect(i*64,j*64,63,63);
        }
      } else if (id === 'neon') {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 28;
        for(let i=0;i<3;i++) {
          ctx.beginPath();
          ctx.roundRect(70+i*25,70+i*25,884-i*50,884-i*50,224-i*25);
          ctx.strokeStyle = i ? '#43ffbb70' : accent;
          ctx.lineWidth = i ? 4 : 14;
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
      }
      const background = canvas.toDataURL('image/webp',.92);
      // The master uses two inks. Preserve the antialiased crossing of the scripts.
      const original = await load(logo);
      const mark = document.createElement('canvas');
      mark.width = original.width;
      mark.height = original.height;
      const m = mark.getContext('2d');
      m.drawImage(original,0,0);
      const pixels = m.getImageData(0,0,mark.width,mark.height);
      const data = pixels.data;
      for (let i=0; i<data.length; i+=4) {
        const f = Math.min(1,Math.max(0,(data[i]-data[i+2]-26)/126));
        for(let j=0;j<3;j++){
          const channel = c => parseInt(c.slice(1+2*j,3+2*j),16);
          data[i+j] = channel(ink)*(1-f)+channel(accent)*f;
        }
      }
      m.putImageData(pixels,0,0);
      const draw = (target,width) => {
        const h = width * mark.height / mark.width;
        // QALB capitals occupy rows 339–938. The tall Arabic stroke stays attached.
        target.drawImage(mark,(target.canvas.width-width)/2,target.canvas.height/2-h*centerY,width,h);
      };
      draw(ctx,textile ? 604 : 656);
      const foreground = document.createElement('canvas');
      foreground.width = foreground.height = 432;
      draw(foreground.getContext('2d'),textile ? 170 : 184);
      return {background,foreground:foreground.toDataURL()};
    },{id,textile,centerY:brand.wordmarkCenterY ?? .5,logo:source('logo-wordmark.png'),art:textile?source('src/assets/'+id+'.svg'):id==='saf'?source('src/assets/saf.jpg'):null});
    const primary = id === brand.icon;
    const png = await page.screenshot();
    if (primary) write('logo.png', png);
    else await alternative(page,'canvas',id,png);
    const decode = data => Buffer.from(data.split(',')[1],'base64');
    const layerPath = part => primary
      ? 'scripts/brand/source/'+id+'-'+part+'.png'
      : res+'/drawable-xxxhdpi/'+(part === 'foreground' ? 'mark_' : 'icon_')+id+'.png';
    write(layerPath('foreground'),decode(layers.foreground));
    write('public/brand/themes/'+id+'.webp',decode(layers.background));
    await page.evaluate(async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.querySelector('canvas');
      // Adaptive icons display the central 72dp of a 108dp layer. Reflect
      // the edges into the extra area used by the launcher's parallax.
      const ctx = c.getContext('2d');
      const edge = 1024/6;
      for (const x of [-1,0,1]) for (const y of [-1,0,1]) {
        ctx.save();
        ctx.translate(edge + (x === 1 ? edge*8 : 0), edge + (y === 1 ? edge*8 : 0));
        ctx.scale(x ? -1 : 1,y ? -1 : 1);
        ctx.drawImage(img,-1,-1,edge*4+2,edge*4+2);
        ctx.restore();
      }
      c.style.width = '432px';
    },layers.background);
    write(layerPath('background'),await page.screenshot({clip:{x:0,y:0,width:432,height:432}}));
    await page.locator('canvas').evaluate(c => c.style.width = '');
  }
} finally {
  await browser.close();
}
