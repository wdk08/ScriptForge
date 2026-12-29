import {createDocument,createElement,validateDocument} from './document.js';
import {redoSceneNumbers,screenplaySettings} from './screenplay-settings.js';
import {fountainForSaving} from './session.js';
const editable=el=>!['whitespace','pageBreak','titleField'].includes(el.type);
export function sceneRange(document,id){
 const start=document.elements.findIndex(el=>el.id===id&&el.type==='scene');
 if(start<0)throw new Error('This scene is no longer available.');
 let end=start+1;while(end<document.elements.length&&document.elements[end].type!=='scene')end++;
 return {start,end,elements:document.elements.slice(start,end)};
}
export function sceneSelection(document,id){const {elements}=sceneRange(document,id),last=elements.findLast(editable);return {anchor:{id,offset:0},focus:{id:last.id,offset:last.text.length}};}
export function sceneFountain(document,id){return fountainForSaving(createDocument({title:document.title,elements:sceneRange(document,id).elements}));}
export function editScene(document,selection,command){
 const doc={...document,elements:document.elements.map(el=>({...el}))},range=sceneRange(doc,command.id);let next=structuredClone(selection);
 if(command.action==='heading'){
  if(typeof command.text!=='string'||!command.text.trim()||/[\r\n]/.test(command.text))throw new Error('Enter a single scene heading.');
  doc.elements[range.start]={...doc.elements[range.start],text:command.text.toUpperCase()};
 }else if(command.action==='delete'){
  doc.elements.splice(range.start,range.end-range.start);
  if(!doc.elements.some(editable))doc.elements.push(createElement('action',''));
  for(const key of ['anchor','focus'])if(!doc.elements.some(el=>el.id===next[key].id)){const el=doc.elements.slice(range.start).find(editable)??doc.elements.findLast(editable);next[key]={id:el.id,offset:0};}
 }else if(command.action==='move'){
  if(command.target===command.id)return {document,selection:next};
  sceneRange(doc,command.target);doc.elements.splice(range.start,range.end-range.start);
  const target=sceneRange(doc,command.target),at=command.position==='after'?target.end:target.start;
  doc.elements.splice(at,0,...range.elements);
 }else throw new Error('Unknown scene action.');
 if(screenplaySettings(doc).sceneNumbers)redoSceneNumbers(doc);
 for(const key of ['anchor','focus']){const el=doc.elements.find(el=>el.id===next[key].id);next[key].offset=Math.min(next[key].offset,el.text.length);}
 return {document:validateDocument(doc),selection:next};
}
