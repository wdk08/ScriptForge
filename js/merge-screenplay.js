import {redoSceneNumbers} from './screenplay-settings.js';
import {mergeDocuments,same} from './merge-json.js';
import {validateDocument} from './document.js';
import {inlineUnits,serializeUnits} from './inline-layout.js';
const cleanElement=({source,...element})=>element;
export function mergeProjection(document){const {source,diagnostics,...doc}=structuredClone(document);return {...doc,elements:doc.elements.map(cleanElement)};}
const token=unit=>JSON.stringify([unit.text,Boolean(unit.raw),...(!unit.text.trim()?[]:[!!unit.bold,!!unit.italic,!!unit.underline])]);
function delta(base,next){let a=0,end=0;while(a<base.length&&a<next.length&&token(base[a])===token(next[a]))a++;while(end<base.length-a&&end<next.length-a&&token(base[base.length-1-end])===token(next[next.length-1-end]))end++;return {start:a,end:base.length-end,insert:next.slice(a,next.length-end)};}
export function mergeInlineText(base,local,cloud){
 if(local===cloud)return local;if(base===local)return cloud;if(base===cloud)return local;
 const units=inlineUnits(base),left=delta(units,inlineUnits(local)),right=delta(units,inlineUnits(cloud));
 if(left.start===right.start||!(left.end<=right.start||right.end<=left.start))return undefined;
 const edits=[left,right].sort((a,b)=>b.start-a.start),merged=[...units];for(const edit of edits)merged.splice(edit.start,edit.end-edit.start,...edit.insert);
 const text=serializeUnits(merged).source;if(!same(inlineUnits(text).map(token),merged.map(token)))return undefined;return text;
}
export function mergeScreenplay(base,local,cloud,{choices={}}={}){
 const left=mergeProjection(local),right=mergeProjection({...cloud,id:local.id}),original=base?mergeProjection({...base,id:local.id}):null;
 if(['local','cloud'].includes(choices['[]']))return {document:validateDocument(choices['[]']==='cloud'?right:left),conflicts:[]};
 if(same(left,right))return {document:validateDocument(left),conflicts:[]};
 if(!original){const key='[]',chosen=choices[key];return {document:chosen==='cloud'?right:left,conflicts:chosen?[]:[{key,path:[],reason:'There is no shared synchronization baseline.',local:left,cloud:right,localExists:true,cloudExists:true}]};}
 const result=mergeDocuments(original,left,right,{localPaths:[],choices,mergeString:(a,b,c,path)=>path.at(-1)==='text'?mergeInlineText(a,b,c):undefined});
 // Element type and prose changes on opposite devices are not independent:
 // silently combining them could turn spoken text into action or vice versa.
 for(const element of original.elements){const l=left.elements.find(e=>e.id===element.id),r=right.elements.find(e=>e.id===element.id);if(!l||!r)continue;if((l.type!==element.type&&!same(r,element)&&r.type===element.type)||(r.type!==element.type&&!same(l,element)&&l.type===element.type)){
  const path=['elements',element.id],key=JSON.stringify(path),choice=choices[key];
  result.conflicts=result.conflicts.filter(item=>!(item.path.length>=2&&item.path.slice(0,2).every((v,i)=>v===path[i])));
  if(choice)result.document.elements=result.document.elements.map(e=>e.id===element.id?structuredClone(choice==='cloud'?r:l):e);
  else if(!result.conflicts.some(c=>c.key===key))result.conflicts.push({key,path,reason:'One device changed the element type while the other edited its content.',local:l,cloud:r,localExists:true,cloudExists:true});
 }}
 if(result.document.settings?.sceneNumbers){redoSceneNumbers(result.document);result.conflicts=result.conflicts.filter(item=>item.path.at(-1)!=='sceneNumber');}
 try{validateDocument(result.document);}catch(error){result.document=left;result.conflicts=[{key:'[]',path:[],reason:'The combined screenplay structure is invalid: '+error.message,local:left,cloud:right,localExists:true,cloudExists:true}];}
 return result;
}
