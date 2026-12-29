import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';

// Keep PDF.js and canvas lazy: opening a course need not load the renderer.
export async function portablePDF(file, mode, folder, index, recognize) {
  if (!['parse','render','rescan'].includes(mode)) throw Error('便携版暂不支持 PDF 分格和表格提取，请改用单页 PDF 或图片。');
  if (mode === 'rescan' && !recognize) throw Error('重新识别请使用完整版。');
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const resource = name => resolve('node_modules/pdfjs-dist', name).replaceAll('\\','/') + '/';
  const task = getDocument({data:new Uint8Array(readFileSync(file)), cMapUrl:resource('cmaps'), cMapPacked:true,
    standardFontDataUrl:resource('standard_fonts'), wasmUrl:resource('wasm'), iccUrl:resource('iccs'),
    isEvalSupported:false, maxImageSize:40000000, verbosity:0});
  const results = [], warnings = [];
  try {
    const doc = await task.promise;
    if (doc.numPages > 1200) throw Error('请拆分超过 1200 页的 PDF');
    if (mode !== 'parse' && (!Number.isInteger(index) || index < 1 || index > doc.numPages)) throw Error('页码无效');
    for (let i = mode === 'parse' ? 1 : index; i <= doc.numPages; i++) {
      const page = await doc.getPage(i), loc = `第 ${i} 页`;
      try {
        let text = '';
        if (mode === 'parse') {
          const {items} = await page.getTextContent();
          text = items.map(t => (t.str || '') + (t.hasEOL ? '\n' : ' ')).join('').trim();
          if (!recognize || (text.length >= 12 && !text.includes('\ufffd'))) {
            results.push({text, loc});
            if (!text) warnings.push(`${loc} 无可读文字，扫描页请使用完整版识别。`);
            continue;
          }
        }
        const {createCanvas} = await import('@napi-rs/canvas');
        const {width,height} = page.getViewport({scale:1});
        const viewport = page.getViewport({scale:Math.min(3,2400 / Math.max(width,height))});
        const canvas = createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        if (mode === 'render') {
          writeFileSync(join(folder, `${index}.png`),canvas.toBuffer('image/png'));
          return {count:doc.numPages};
        }
        const tmp = join(folder, `${randomUUID()}.png`);
        try {
          writeFileSync(tmp,canvas.toBuffer('image/png'));
          const [row] = (await recognize(tmp)).results;
          row.loc = loc;
          if (mode === 'rescan') return row;
          if (!row.text) row.text = text;
          if (!row.text) warnings.push(`${loc} 无可读文字，请核对原件。`);
          results.push(row);
        } finally { rmSync(tmp,{force:true}); }
      } catch (err) {
        if (mode !== 'parse') throw err;
        warnings.push(`${loc} 解析失败，请核对原件或拆页重试。`);
        results.push({loc,text:''});
      } finally { page.cleanup(); }
    }
    return {results,warnings,count:doc.numPages};
  } finally { await task.destroy(); }
}
