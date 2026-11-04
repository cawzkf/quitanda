import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
const doc = await getDocument({data:new Uint8Array(fs.readFileSync('C:/Users/camil/Downloads/Quitanda Telas.pdf')),useSystemFonts:true}).promise;
for(const n of [5,7,8,31,32,52,56]) { const p=await doc.getPage(n); const v=p.getViewport({scale:1}); const c=createCanvas(Math.ceil(v.width),Math.ceil(v.height)); await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise; fs.writeFileSync(`test-results/design/page-${n}.png`,c.toBuffer('image/png')); }
