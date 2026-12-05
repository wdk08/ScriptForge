import {ELEMENT_TYPES,validateDocument} from './document.js';

export const SNAPSHOT_LIMIT=750000,CHUNK_BYTES=100000,MAX_CHUNKS=8;
const utf8=new TextEncoder();
export const byteSize=text=>utf8.encode(text).byteLength;
function splitUTF8(text){
 const parts=[];let start=0,bytes=0,at=0;
 for(const char of text){const code=char.codePointAt(0),size=code<128?1:code<2048?2:code<65536?3:4;if(bytes+size>CHUNK_BYTES){parts.push(text.slice(start,at));start=at;bytes=0;}bytes+=size;at+=char.length;}
 parts.push(text.slice(start));return parts;
}
/** Text exists only in Fountain. Compact range metadata restores draft boundaries,
 * exact whitespace, element identities and settings that ordinary Fountain lacks.
 * Ranges are UTF-16 offsets (JS strings), never byte offsets or normalized text. */
export function projectSnapshot(document){
 validateDocument(document);
 const {elements,source,diagnostics,...properties}=document;
 let fountain='';const rows=[];
 const append=text=>{const start=fountain.length;fountain+=text;return [start,text.length];};
 for(const element of elements){
  const {text,source:provenance,...attrs}=element;
  const type=ELEMENT_TYPES.indexOf(attrs.type);delete attrs.type;const id=attrs.id;delete attrs.id;
  const spans=[];
  // Structural Fountain markers are outside the text ranges, so Unicode, draft
  // fragments and literal syntax remain recoverable without a JSON text copy.
  if(element.type==='titleField'){
   append(element.key+':\n');
   for(const line of text.split(/(?<=\n)/)){append('    ');spans.push(append(line));}
  }else{
   const prefix={scene:'.',action:'!',character:'@',transition:'>',centered:'>',lyric:'~',synopsis:'= ',note:'[[',boneyard:'/*',pageBreak:'==='}[element.type]??(element.type==='section'?'#'.repeat(element.depth)+' ':'');
   append(prefix);spans.push(append(text));
   append(element.type==='scene'&&element.sceneNumber?' #'+element.sceneNumber+'#':element.type==='character'&&element.dual?' ^':({centered:'<',note:']]',boneyard:'*/'}[element.type]??''));
  }
  rows.push([id,type,spans,...(Object.keys(attrs).length?[attrs]:[])]);
  const next=elements[rows.length];
  const attached=next&&(['dialogue','parenthetical','lyric'].includes(next.type)&&['character','dialogue','parenthetical','lyric','note'].includes(element.type)||next.type==='titleField'&&element.type==='titleField');
  append(attached?'\n':'\n\n');
 }
 const metadata=JSON.stringify({properties,rows});
 const meta=splitUTF8(metadata),body=splitUTF8(fountain);
 const header=JSON.stringify({format:'scriptforge-fountain',schema:1,encoding:'UTF-8',metadataParts:meta.length});
 const chunks=[header,...meta,...body],sizes={fountainBytes:byteSize(fountain),metadataBytes:byteSize(metadata),snapshotBytes:chunks.reduce((sum,chunk)=>sum+byteSize(chunk),0),chunkCount:chunks.length};
 return {fountain,metadata,chunks,...sizes};
}
export function encodeProject(document){
 const snapshot=projectSnapshot(document);
 if(/[\uD800-\uDFFF]/u.test(snapshot.fountain))throw Object.assign(new Error('Cloud text contains an incomplete Unicode character. The original text is preserved locally; correct it before retrying.'),{code:'invalid-unicode'});
 if(snapshot.snapshotBytes>SNAPSHOT_LIMIT||snapshot.chunkCount>MAX_CHUNKS)throw Object.assign(new Error(`Cloud snapshot is ${snapshot.snapshotBytes.toLocaleString()} UTF-8 bytes (${snapshot.fountainBytes.toLocaleString()} Fountain + metadata); the supported limit is 750,000 bytes in eight chunks. Your complete screenplay remains saved locally. Export Fountain or retry after reducing project size.`),{code:'snapshot-too-large'});
 return snapshot.chunks;
}
export function isLegacyProject(chunks){return chunks?.[0]?.startsWith('{"format":"scriptforge-project"');}
export function decodeProject(chunks){
 if(!Array.isArray(chunks)||!chunks.length||chunks.length>MAX_CHUNKS||chunks.some(x=>typeof x!=='string'||byteSize(x)>400000))throw new Error('Invalid cloud screenplay.');
 if(isLegacyProject(chunks)){
  const old=JSON.parse(chunks.join(''));if(old.schema!==1)throw new Error('Unsupported cloud project format.');return validateDocument(old.document);
 }
 let header;try{header=JSON.parse(chunks[0]);}catch{throw new Error('Unsupported cloud project format.');}
 if(header.format!=='scriptforge-fountain'||header.schema!==1||header.encoding!=='UTF-8'||!Number.isInteger(header.metadataParts)||header.metadataParts<1||header.metadataParts>=chunks.length-1)throw new Error('Unsupported cloud project format.');
 const {properties,rows}=JSON.parse(chunks.slice(1,header.metadataParts+1).join(''));
 if(!Array.isArray(rows)||!properties)throw new Error('Invalid cloud metadata.');
 const fountain=chunks.slice(header.metadataParts+1).join('');let previous=0;
 const elements=rows.map(([id,type,spans,attrs={}])=>{
  if(!ELEMENT_TYPES[type]||!Array.isArray(spans))throw new Error('Invalid cloud element metadata.');
  const text=spans.map(([start,length])=>{
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(length)||start<previous||length<0||start+length>fountain.length)throw new Error('Invalid cloud text range.');
   previous=start+length;return fountain.slice(start,start+length);
  }).join('');
  return {...attrs,id,type:ELEMENT_TYPES[type],text};
 });
 const document=validateDocument({...properties,elements,diagnostics:[]});
 if(projectSnapshot(document).fountain!==fountain)throw new Error('Cloud Fountain and metadata do not match. Local recovery has not been changed.');
 return document;
}
