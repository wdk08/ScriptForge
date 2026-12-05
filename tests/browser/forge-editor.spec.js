import {test,expect} from '@playwright/test';
async function seed(page){
 await page.goto('/');
 const doc=await page.evaluate(async()=>{
  const {createDocument,createElement}=await import('/js/document.js'),{draftRecord}=await import('/js/session.js'),{libraryRepository}=await import('/js/managed-library.js');
  const doc=createDocument({elements:[createElement('action','Before.'),createElement('character',"SOPHIA (CONT'D)"),createElement('dialogue',Array(100).fill('This is a line of dialogue.').join('\n')),createElement('action','After.')]});await libraryRepository.put(draftRecord(doc));return doc;
 });
 await page.goto('/editor.html?id='+doc.id);await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');return doc;
}
async function select(page,anchor,focus){await page.evaluate(async({anchor,focus})=>{const {restoreSelection}=await import('/js/selection.js');restoreSelection(document.querySelector('#pages'),{anchor,focus});},{anchor,focus});}
test('partial, backward, cross-page and Select All highlights are confined to model text and copying preserves speech lines',async({page})=>{
 const doc=await seed(page),speech=doc.elements[2],cue=doc.elements[1];
 for(const [anchor,focus]of [
  [{id:speech.id,offset:5},{id:speech.id,offset:20}],
  [{id:speech.id,offset:20},{id:speech.id,offset:5}],
  [{id:cue.id,offset:0},{id:speech.id,offset:speech.text.length}],
 ]){
  await select(page,anchor,focus);
  await expect.poll(()=>page.evaluate(()=>CSS.highlights.get('scriptforge-selection')?.size??0)).toBeGreaterThan(0);
  const output=await page.evaluate(()=>{
   const highlight=CSS.highlights.get('scriptforge-selection');
   const valid=[...highlight].every(range=>range.startContainer===range.endContainer&&range.startContainer.nodeType===Node.TEXT_NODE&&range.startContainer.parentElement.closest('[data-element-id]'));
   const data=new DataTransfer(),event=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:data});document.querySelector('#pages').dispatchEvent(event);
   return {valid,text:data.getData('text/plain')};
  });
  expect(output.valid).toBeTruthy();
  if(anchor.id===cue.id){expect(output.text).toBe(cue.text+'\n'+speech.text);expect(output.text).not.toContain('(MORE)');}
 }
 await page.keyboard.press('ControlOrMeta+a');
 await expect.poll(()=>page.evaluate(()=>CSS.highlights.get('scriptforge-selection')?.size??0)).toBeGreaterThan(2);
});
test('manual lowercase and mid-dialogue Tab retain caret positions and undo/redo in the browser',async({page})=>{
 await seed(page);const action=await page.evaluate(()=>window.scriptForge.getDocument().elements[0]);
 await select(page,{id:action.id,offset:0},{id:action.id,offset:action.text.length});await page.keyboard.type('for');
 // Replacing an existing capitalized opening is a deliberate override. Start a fresh line to exercise auto case.
 await page.keyboard.press('Enter');await page.keyboard.type('for');
 const id=await page.evaluate(()=>window.scriptForge.getSelection().focus.id);
 await select(page,{id,offset:1},{id,offset:1});await page.keyboard.press('Backspace');await page.keyboard.type('f');
 expect(await page.evaluate(id=>window.scriptForge.getDocument().elements.find(x=>x.id===id).text,id)).toBe('for');
 const speech=await page.evaluate(()=>window.scriptForge.getDocument().elements.find(x=>x.type==='dialogue'));
 await select(page,{id:speech.id,offset:5},{id:speech.id,offset:5});await page.keyboard.press('Tab');
 const changed=await page.evaluate(()=>({doc:window.scriptForge.getDocument(),selection:window.scriptForge.getSelection()}));
 const target=changed.doc.elements.find(x=>x.id===changed.selection.focus.id);expect(target.type).toBe('parenthetical');expect(target.text).toBe('()');expect(changed.selection.focus.offset).toBe(1);
 const at=changed.doc.elements.indexOf(target);expect(changed.doc.elements[at+1].text).toBe(speech.text.slice(5));expect(changed.doc.elements.filter(x=>x.type==='character')).toHaveLength(1);
 await page.keyboard.press('ControlOrMeta+z');expect(await page.evaluate(()=>window.scriptForge.getDocument().elements.find(x=>x.type==='dialogue').text)).toBe(speech.text);
 await page.keyboard.press('ControlOrMeta+Shift+z');expect(await page.evaluate(()=>window.scriptForge.getSelection().focus.offset)).toBe(1);
});
