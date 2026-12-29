import test from 'node:test';import assert from 'node:assert/strict';import {inlineUnits,inlinePlain,serializeUnits,insertInline,toggleInline} from '../js/inline-layout.js';
const key=u=>[u.text,!!u.bold,!!u.italic,!!u.underline];
test('reported italic typing then full-line bold produces one combined span without escaped stars',()=>{let source='',at=0;for(const char of "Hey, i'm william"){const r=insertInline(source,at,at,char,{italic:true});source=r.text;at=r.offset;}assert.equal(source,"*Hey, i'm william*");const bold=toggleInline(source,0,source.length,'bold');assert.equal(bold.text,"***Hey, i'm william***");assert.equal(toggleInline(bold.text,0,bold.text.length,'bold').text,source);});
test('all 512 mixed bold/italic/underline combinations retain visible text and individual styles through Fountain parsing',()=>{for(let a=0;a<8;a++)for(let b=0;b<8;b++)for(let c=0;c<8;c++){const units=[a,b,c].map((v,i)=>({text:'abc'[i],bold:!!(v&1),italic:!!(v&2),underline:!!(v&4)})),source=serializeUnits(units).source;assert.deepEqual(inlineUnits(source).map(key),units.map(key),source);}});
test('partial toggles preserve literal escaped asterisks, Unicode and other emphasis',()=>{let source='*Hello \\*literal\\* café 👩🏽‍💻*';const units=inlineUnits(source),from=units.find(u=>u.text==='l').start,to=units.find(u=>u.text===' ').start;const result=toggleInline(source,from,source.length-1,'bold');assert.equal(inlinePlain(result.text),inlinePlain(source));assert.ok(result.text.includes('\\*literal\\*'));const underline=toggleInline(result.text,0,result.text.length,'underline');assert.equal(inlinePlain(underline.text),inlinePlain(source));assert.ok(inlineUnits(underline.text).filter(u=>u.text.trim()).every(u=>u.underline));});

test('typing styles across word boundaries never opens a marker on whitespace',()=>{
 let source='Hello world.',offset=source.length;
 for(const [text,styles]of [[' Bold',{bold:true}],[' both',{bold:true,italic:true}],[' italic',{italic:true}],[' plain',{}]])for(const char of text){const r=insertInline(source,offset,offset,char,styles);source=r.text;offset=r.offset;}
 assert.equal(inlinePlain(source),'Hello world. Bold both italic plain');const units=inlineUnits(source);assert.equal(units.find(u=>u.text==='B').bold,true);assert.equal(units.find(u=>u.text==='b').italic,true);
});

test('all 512 word-separated mixed style combinations remain balanced across whitespace',()=>{
 for(let a=0;a<8;a++)for(let b=0;b<8;b++)for(let c=0;c<8;c++){
  const units=[a,b,c].flatMap((v,i)=>[...(i?[{text:' '}]:[]),...['A','b'].map(text=>({text,bold:!!(v&1),italic:!!(v&2),underline:!!(v&4)}))]),source=serializeUnits(units).source;
  assert.equal(inlinePlain(source),'Ab Ab Ab',source);assert.deepEqual(inlineUnits(source).filter(u=>u.text.trim()).map(key),units.filter(u=>u.text.trim()).map(key),source);
 }
});
