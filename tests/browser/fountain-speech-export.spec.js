import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('standard speech with structural separators exports without a false warning or added lines and reimports losslessly',async({page})=>{
 await page.goto('/');
 const doc=await page.evaluate(async()=>{
  const {createDocument,createElement:el}=await import('/js/document.js'),{draftRecord}=await import('/js/session.js'),{libraryRepository}=await import('/js/managed-library.js');
  const document=createDocument({title:'Speech export regression',elements:[el('scene','INT. ROOM - DAY'),el('action','  A quiet room.'),el('character','JOSÉ'),el('parenthetical','(quietly)'),el('whitespace','\n'),el('dialogue','**Hello** café 👩🏽‍💻 e\u0301.\n\n_Goodbye._  '),el('action','A pause.'),el('character','AVA'),el('whitespace','\n'),el('dialogue','“你好”—مرحبا.'),el('action','Another pause.'),el('character','小明'),el('whitespace','\n'),el('dialogue','Last words.') ]});
  await libraryRepository.put(draftRecord(document));return document;
 });
 await page.goto('/editor.html?id='+doc.id);await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 const before=await page.evaluate(()=>window.scriptForge.getDocument());
 await page.locator('#export').click();const download=page.waitForEvent('download');await page.locator('#export-fountain').click();
 const source=await readFile(await (await download).path(),'utf8');
 await expect(page.locator('#notice')).toContainText('Fountain download started.');expect(await page.evaluate(()=>window.scriptForge.getDocument())).toEqual(before);
 const result=await page.evaluate(async({source,before})=>{
  const {parseFountain}=await import('/js/fountain.js'),{meaningfulContent}=await import('/js/document.js'),{createMeasurer,layoutUnits,paginate}=await import('/js/pagination.js');
  const parsed=parseFountain(source),container=document.createElement('div');container.style.cssText='position:absolute;left:-10000px;top:0';document.body.append(container);const measure=createMeasurer(container),geometry=doc=>paginate(layoutUnits(doc,measure)).map(page=>({used:page.used,lines:page.items.flatMap(item=>item.columns.map(column=>column.length))}));
  const result={expected:meaningfulContent(before),actual:meaningfulContent(parsed),oldLayout:geometry(before),newLayout:geometry(parsed)};container.remove();return result;
 },{source,before});
 expect(result.actual).toEqual(result.expected);expect(result.newLayout).toEqual(result.oldLayout);
});

for(const manualBlank of [false,true])test(`Export and actual file reimport preserve emphasized parentheticals (${manualBlank?'with':'without'} literal-space loss) without mutating the editor`,async({page})=>{
 await page.goto('/');const original=await page.evaluate(async(manualBlank)=>{
  const {createDocument,createElement:el}=await import('/js/document.js'),{draftRecord}=await import('/js/session.js'),{libraryRepository}=await import('/js/managed-library.js');
  const doc=createDocument({title:'Fountain syntax edge cases',elements:[el('scene','INT. ROOM - NIGHT'),el('character','AMIR'),el('dialogue','*(in Arabic)*\nShe survived. café 👩🏽‍💻\n'+(manualBlank?'  ':'')+'\n**Next line.**')]});await libraryRepository.put(draftRecord(doc));return doc;
 },manualBlank);
 await page.goto('/editor.html?id='+original.id);await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 const before=await page.evaluate(()=>window.scriptForge.getDocument()),download=page.waitForEvent('download');await page.locator('#export').click();await page.locator('#export-fountain').click();const file=await download,path=await file.path();
 expect(await page.evaluate(()=>window.scriptForge.getDocument())).toEqual(before);
 const diagnostics=await page.evaluate(()=>window.scriptForge.getLastFountainExport());expect(diagnostics.status).toBe('exported');expect(diagnostics.diagnostics.map(row=>row.kind)).toEqual(manualBlank?['manual-blank','embedded-parenthetical']:['embedded-parenthetical']);
 if(manualBlank){expect(diagnostics.warning).toContain('two-space Dialogue line');expect(diagnostics.warning).not.toContain('parenthetical-only');}else{expect(diagnostics.warning).toBeNull();await expect(page.locator('#notice')).toContainText('Fountain download started.');}
 const source=await readFile(path,'utf8');expect(source).toContain('*(in Arabic)*');expect(source).not.toContain('!*(in Arabic)*');
 const chooser=page.waitForEvent('filechooser');await page.locator('.file-menu summary').click();await page.locator('#open-file').click();await (await chooser).setFiles({name:file.suggestedFilename(),mimeType:'text/plain',buffer:Buffer.from(source,'utf8')});
 await page.waitForFunction(id=>{if(document.querySelector('#pages')?.contentEditable!=='true'||!window.scriptForge)return false;try{return window.scriptForge.getDocument().id!==id;}catch{return false;}},original.id);
 const imported=await page.evaluate(()=>window.scriptForge.getDocument());expect(imported.elements.filter(el=>el.type==='parenthetical').map(el=>el.text)).toEqual(['*(in Arabic)*']);expect(imported.elements.find(el=>el.type==='dialogue').text).toBe('She survived. café 👩🏽‍💻\n\n**Next line.**');
 const next=page.waitForEvent('download');await page.locator('#export').click();await page.locator('#export-fountain').click();await next;expect((await page.evaluate(()=>window.scriptForge.getLastFountainExport())).warning).toBeNull();
});
