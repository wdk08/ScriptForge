import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,createElement} from '../js/document.js';
import {caret,editDocument,EditorHistory,selectedText} from '../js/editing.js';
import {encodeProject,decodeProject} from '../js/forge-sync.js';
import {forgeEnvironment,productionConfig} from '../js/forge-config.js';

test('manual lowercase replacement survives typing, undo, redo and recovery without disabling other new-line capitalization',()=>{
 for(const type of ['action','dialogue']){
  const element=createElement(type),doc=createDocument({elements:[element]}),history=new EditorHistory(doc,caret(element.id));
  let state=history.apply(caret(element.id),{type:'insert',text:'for'},0);
  assert.equal(state.document.elements[0].text,'For');
  state=history.apply(caret(element.id,1),{type:'backspace'},1000);
  state=history.apply(caret(element.id),{type:'insert',text:'f'},2000);
  assert.equal(state.document.elements[0].text,'for');
  state=history.apply(caret(element.id,3),{type:'insert',text:'ever'},3000);
  assert.equal(state.document.elements[0].text,'forever');
  const restored=decodeProject(encodeProject(state.document));assert.deepEqual(restored,state.document);
  history.undo();assert.equal(history.current.document.elements[0].text,'for');
  history.redo();assert.equal(history.current.document.elements[0].text,'forever');
  state=editDocument(restored,caret(element.id,7),{type:'lineBreak'});
  state=editDocument(state.document,state.selection,{type:'insert',text:'another'});
  assert.match(state.document.elements[0].text,/\nAnother$/);
 }
});
test('Tab divides dialogue around a new parenthetical in one undoable transaction',()=>{
 const cue=createElement('character','SOPHIA'),speech=createElement('dialogue','Hello. Please sit down.'),doc=createDocument({elements:[cue,speech]});
 const history=new EditorHistory(doc,caret(speech.id,7));const result=history.apply(caret(speech.id,7),{type:'tab'});
 assert.deepEqual(result.document.elements.map(x=>[x.type,x.text]),[['character','SOPHIA'],['dialogue','Hello. '],['parenthetical','()'],['dialogue','Please sit down.']]);
 assert.equal(result.selection.focus.offset,1);assert.equal(result.selection.focus.id,result.document.elements[2].id);
 history.undo();assert.deepEqual(history.current.document,doc);history.redo();assert.equal(history.current.document.elements.length,4);
});
test('clipboard copies speech structure and manual newlines without pagination whitespace',()=>{
 const elements=[createElement('character','SOPHIA'),createElement('parenthetical','(quietly)'),createElement('dialogue','Hello.\nAgain.'),createElement('action','She leaves.')];
 const doc=createDocument({elements});
 const forward={anchor:{id:elements[0].id,offset:0},focus:{id:elements[3].id,offset:elements[3].text.length}};
 assert.equal(selectedText(doc,forward),'SOPHIA\n(quietly)\nHello.\nAgain.\n\nShe leaves.');
 assert.equal(selectedText(doc,{anchor:forward.focus,focus:forward.anchor}),selectedText(doc,forward));
 assert.equal(selectedText(doc,{anchor:{id:elements[1].id,offset:2},focus:{id:elements[2].id,offset:6}}),'uietly)\nHello.');
});
test('cloud envelopes retain settings and Unicode at chunk boundaries and reject oversized or foreign formats',()=>{
 const doc=createDocument({elements:[createElement('action','abc😎'.repeat(40000))]});doc.settings={sceneNumbers:true,boldSceneHeadings:false};
 const chunks=encodeProject(doc);assert.deepEqual(decodeProject(chunks),doc);
 for(let i=0;i<chunks.length-1;i++)assert.ok(!/[\uD800-\uDBFF]$/.test(chunks[i]));
 assert.throws(()=>decodeProject(['{}']),/Unsupported/);
 assert.throws(()=>encodeProject({...doc,elements:[createElement('action','a'.repeat(800000))]}),/750,000/);
 assert.equal(forgeEnvironment().config.projectId,'demo-forgestudios');
 assert.equal(forgeEnvironment('production').config.appId,productionConfig.appId);
 assert.equal(forgeEnvironment('live').live,true);assert.equal(forgeEnvironment('production').live,false);
});

test('public Firebase key recognition does not exempt other files or other credentials',async()=>{
 const {credentialScanSource}=await import('../scripts/audit-public.mjs');
 const key=productionConfig.apiKey;
 assert.ok(!credentialScanSource('js/forge-config.js',key).includes(key));
 assert.equal(credentialScanSource('js/unrelated.js',key),key);
 const unreviewed='sk-'+'x'.repeat(30);
 assert.ok(credentialScanSource('js/forge-config.js',key+' '+unreviewed).includes(unreviewed));
});

test('Tab inside emphasized dialogue preserves emphasis in both surviving speech elements',()=>{
 const cue=createElement('character','SOPHIA'),speech=createElement('dialogue','**Hello world**');
 const doc=createDocument({elements:[cue,speech]});
 const result=editDocument(doc,caret(speech.id,8),{type:'tab'});
 assert.deepEqual(result.document.elements.slice(1).map(element=>[element.type,element.text]),[['dialogue','**Hello** '],['parenthetical','()'],['dialogue','**world**']]);
});
