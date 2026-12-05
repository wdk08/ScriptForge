import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,createElement,meaningfulContent} from '../js/document.js';
import {parseFountain} from '../js/fountain.js';
import {parseInline} from '../js/inline.js';
import {fountainForSaving,FOUNTAIN_LAYOUT_WARNING} from '../js/session.js';
import {encodeProject,decodeProject} from '../js/cloud-fountain.js';
import {layoutUnits,paginate} from '../js/pagination.js';
const el=createElement;
const unicode='café e\u0301 “你好”—مرحبا 👩🏽‍💻 👨‍👩‍👧‍👦';
function exported(document){const warnings=[],diagnostics=[],before=structuredClone(document),source=fountainForSaving(document,{onWarning:w=>warnings.push(w),onDiagnostics:rows=>diagnostics.push(...rows)});assert.deepEqual(document,before);return {source,warnings,diagnostics,parsed:parseFountain(source)};}

test('standard speech separators after Character and Parenthetical are not custom formatting and add no Dialogue text',()=>{
 for(const previous of ['character','parenthetical'])for(const space of ['\n','\n\n','\r\n','\t\n']){
  const doc=createDocument({elements:[el('character','JOSÉ'),...(previous==='parenthetical'?[el('parenthetical','(quietly)')]:[]),el('whitespace',space),el('dialogue',`Hello, **${unicode}**.`)]});
  const {warnings,parsed,source}=exported(doc);assert.deepEqual(warnings,[]);assert.deepEqual(meaningfulContent(parsed),meaningfulContent(doc));
  assert.ok(!source.includes('\n  \n'));assert.equal(parsed.elements.find(e=>e.type==='dialogue').text,doc.elements.at(-1).text);
 }
});
test('separators around parentheticals and lyrics preserve standard speech types and real manual spacing',()=>{
 const doc=createDocument({elements:[el('scene','INT. ROOM - DAY'),el('action','  She waits.\n    Still waiting.'),el('character','JOSÉ'),el('whitespace','\n'),el('parenthetical','(quietly)'),el('whitespace','\n\n'),el('dialogue',`**Hello** *again* _${unicode}_.\n\nGoodbye.  `),el('whitespace','\n'),el('lyric','A song.'),el('whitespace','\n'),el('parenthetical','(leaving)'),el('dialogue','Last words.'),el('transition','CUT TO:'),el('action','Next scene.')]});
 const result=exported(doc);assert.deepEqual(result.warnings,[]);assert.deepEqual(meaningfulContent(result.parsed),meaningfulContent(doc));
 const expected=doc.elements.find(e=>e.type==='dialogue'),actual=result.parsed.elements.find(e=>e.type==='dialogue');assert.deepEqual(parseInline(actual.text),parseInline(expected.text));assert.ok(result.source.includes('\n  \nGoodbye.  '));
 // A second ordinary export/reimport must be stable as well.
 assert.deepEqual(meaningfulContent(exported(result.parsed).parsed),meaningfulContent(doc));
});
test('structural separator removal matches pagination while manual Dialogue blanks retain their height',()=>{
 const measure=element=>element.text.split('\n').map((text,n)=>({start:n,end:n+text.length,height:16}));
 const doc=createDocument({elements:[el('character','JOSÉ'),el('whitespace','\n\n'),el('parenthetical','(quietly)'),el('whitespace','\n'),el('dialogue','One.\n\nTwo.')]});
 const parsed=exported(doc).parsed,layout=d=>paginate(layoutUnits(d,measure)).map(page=>({used:page.used,lines:page.items.flatMap(item=>item.columns.map(c=>c.length))}));
 assert.deepEqual(layout(parsed),layout(doc));
});
test('genuinely orphaned speech still warns while equivalent adjacent speech boundaries do not',()=>{
 const orphan=exported(createDocument({elements:[el('dialogue',unicode)]}));assert.deepEqual(orphan.warnings,[FOUNTAIN_LAYOUT_WARNING]);assert.equal(orphan.parsed.elements.find(e=>e.type==='action').text,unicode);
 const joined=exported(createDocument({elements:[el('character','JOSÉ'),el('dialogue','First **words**.'),el('whitespace','\n'),el('dialogue',unicode)]}));
 assert.deepEqual(joined.warnings,[]);assert.equal(joined.parsed.elements.find(e=>e.type==='dialogue').text,'First **words**.\n\n'+unicode);assert.ok(!joined.source.includes('!First'));
});
test('cloud synchronization retains exact original separators, emphasis, Unicode and formatting metadata; downloaded export is corrected',()=>{
 const doc=createDocument({elements:[el('character','JOSÉ'),el('whitespace','\n\n'),el('parenthetical','(quietly)'),el('whitespace','\n'),el('dialogue',`**${unicode}**\n\nLast line.`)]});doc.settings={sceneNumbers:true,boldSceneHeadings:false};
 const before=structuredClone(doc),restored=decodeProject(encodeProject(doc));assert.deepEqual(restored,before);assert.deepEqual(doc,before);
 const result=exported(restored);assert.deepEqual(result.warnings,[]);assert.deepEqual(meaningfulContent(result.parsed),meaningfulContent(doc));
});

test('emphasized parentheticals are standard Fountain, both already typed and embedded inside imported Dialogue',()=>{
 for(const text of ['*(in Arabic)*','**(quietly)**','_(a beat)_','(普通话 👩🏽‍💻)']){
  const standard=createDocument({elements:[el('character','AMIR'),el('parenthetical',text),el('dialogue','She survived.')]});
  const normal=exported(standard);assert.deepEqual(normal.warnings,[]);assert.deepEqual(meaningfulContent(normal.parsed),meaningfulContent(standard));
  const document=createDocument({elements:[el('character','AMIR'),el('dialogue',text+'\nShe survived.')]}),before=structuredClone(document),details=[],warnings=[];
  const source=fountainForSaving(document,{onDiagnostics:rows=>details.push(...rows),onWarning:warning=>warnings.push(warning)}),parsed=parseFountain(source);
  assert.deepEqual(warnings,[]);
  assert.deepEqual(meaningfulContent(parsed),meaningfulContent(standard));assert.deepEqual(document,before);
  assert.equal(details[0].kind,'embedded-parenthetical');assert.equal(details[0].elementId,document.elements[1].id);assert.equal(details[0].line,1);
  const again=exported(parsed);assert.deepEqual(again.warnings,[]);assert.deepEqual(meaningfulContent(again.parsed),meaningfulContent(parsed));
 }
});
test('a two-space blank Dialogue line exports as a standard manual blank without converting speech to Action',()=>{
 const document=createDocument({elements:[el('character','AMIR'),el('dialogue','Where are you going?\n  '),el('character','AVA'),el('dialogue','Are you leaving?')]});
 const before=structuredClone(document),result=exported(document),speech=result.parsed.elements.find(e=>e.type==='dialogue');
 assert.equal(speech.text,'Where are you going?\n');assert.ok(!result.parsed.elements.some(e=>e.type==='action'));assert.match(result.warnings[0],/two-space Dialogue line/);assert.deepEqual(document,before);
 assert.deepEqual(decodeProject(encodeProject(document)),before);
});
test('formatted forced syntax inside Action remains literal Action instead of failing export',()=>{
 const document=createDocument({elements:[el('action','Opening.\n**@AVA**\n*~A song*\nClosing.')]}),before=structuredClone(document),result=exported(document);
 assert.deepEqual(result.parsed.elements.filter(e=>e.type!=='whitespace').map(e=>e.type),['action','action','action','action']);
 assert.equal(result.parsed.elements.filter(e=>e.type==='action').map(e=>e.text).join('\n'),document.elements[0].text);assert.deepEqual(document,before);assert.match(result.warnings[0],/literal text/);
});
