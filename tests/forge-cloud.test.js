import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {createDocument,createElement,ELEMENT_TYPES,meaningfulContent} from '../js/document.js';
import {parseFountain,serializeFountain} from '../js/fountain.js';
import {projectSnapshot,encodeProject,decodeProject,byteSize} from '../js/cloud-fountain.js';
import {createCloudSync} from '../js/forge-sync.js';
import {createUnifiedLibrary} from '../js/forge-library.js';
import {createRepository} from '../js/storage.js';
import {draftRecord} from '../js/session.js';
const unicode='👩🏽‍💻 👨‍👩‍👧‍👦 🏳️‍🌈 café e\u0301 “你好”—مرحبا Ελληνικά ∑';
const factory=new IDBFactory();let serial=0;
const store=()=>createRepository(factory,'cloud-test-'+(++serial));
function mergingStore(raw=store()){
 const merge=async r=>{if(!r?.cloud)return r;const base=await raw.getPreference('cloud-base:'+r.id,null);return base?{...r,cloud:{...base,pending:base.pending||r.revision!==base.savedLocalRevision}}:r;};
 return {...raw,get:async id=>merge(await raw.get(id)),list:async()=>Promise.all((await raw.list()).map(merge))};
}
function fixture(options={}){
 const records=mergingStore(),calls=[],events=[];let revision=0;
 const api={requireUser:uid=>assert.equal(uid,'writer'),saveProject:async data=>{calls.push(data);return ++revision;},call:async(...args)=>calls.push(args),...options.api};
 const {api:ignored,...settings}=options;const sync=createCloudSync({store:records,api,uid:'writer',delay:600000,maxWait:600000,onState:s=>events.push(s),...settings});
 const record={...draftRecord(createDocument({elements:[createElement('action',unicode)]})),cloud:{id:'remote-id',ownerUid:'writer',revision:0,chunks:[],pending:true}};
 return {records,api,sync,record,calls,events};
}
test('all element types retain exact Unicode, draft whitespace, settings, IDs and boundaries in Fountain with separate metadata',()=>{
 const elements=ELEMENT_TYPES.map(type=>createElement(type,type==='pageBreak'?'':` ${unicode}\r\n\t[[literal]] `,{...(type==='titleField'?{key:'Contact'}:{}),...(type==='section'?{depth:2}:{})}));
 const doc=createDocument({elements});doc.settings={sceneNumbers:true,voices:{'SOPHIA':{voiceId:'piper-test'}}};doc.contactLayout='left';
 const restored=decodeProject(encodeProject(doc));assert.deepEqual(restored,doc);
 const snapshot=projectSnapshot(doc);assert.ok(snapshot.fountain.includes(unicode));assert.ok(!snapshot.metadata.includes(unicode));assert.ok(!snapshot.metadata.includes('"text"'));
 assert.equal(snapshot.snapshotBytes,snapshot.chunks.reduce((n,s)=>n+byteSize(s),0));
});
test('normal Fountain remains readable without metadata and imports keep semantic content without redundant provenance',()=>{
 const text=`Title: Unicode\nAuthor: Zoë\n\nINT. ROOM - DAY\n\n${unicode}\n\nSOPHIA\n(quietly)\nHello ${unicode}\n\nCUT TO:\n`;
 const doc=parseFountain(text),snapshot=projectSnapshot(doc),restored=decodeProject(snapshot.chunks);
 assert.deepEqual(meaningfulContent(restored),meaningfulContent(doc));assert.ok(!restored.source);assert.ok(!restored.elements.some(e=>e.source));
 assert.ok(snapshot.fountain.includes(unicode));
 assert.deepEqual(meaningfulContent(parseFountain(snapshot.fountain)),meaningfulContent(doc));
 assert.equal(serializeFountain(doc),text);
});
test('legacy JSON remains readable, is migrated to Fountain, and invalid metadata cannot truncate content silently',()=>{
 const doc=parseFountain(`!${unicode}\n`),legacy=JSON.stringify({format:'scriptforge-project',schema:1,document:doc});
 assert.deepEqual(decodeProject([legacy]),doc);const chunks=encodeProject(decodeProject([legacy]));assert.match(chunks[0],/scriptforge-fountain/);
 const data=JSON.parse(chunks[1]);data.rows[0][2][0][1]=9999999;chunks[1]=JSON.stringify(data);assert.throws(()=>decodeProject(chunks),/range/);
});
test('UTF-8 chunks never bisect emoji, ZWJ sequences survive concatenation, oversized snapshots fail explicitly',()=>{
 const doc=createDocument({elements:[createElement('action',unicode.repeat(2500))]});
 const chunks=encodeProject(doc);assert.ok(chunks.every(s=>byteSize(s)<=100000));assert.deepEqual(decodeProject(chunks),doc);
 for(const chunk of chunks)assert.ok(!/[\uD800-\uDBFF]$/.test(chunk));
 assert.throws(()=>encodeProject(createDocument({elements:[createElement('action','x'.repeat(800000))]})),e=>e.code==='snapshot-too-large'&&/saved locally/.test(e.message));
});
test('import provenance is the reproducible legacy 750 KB failure, not Firestore per-document size',()=>{
 const source=('Action filled with detail and dialogue. '.repeat(100)+'\n\n').repeat(100),doc=parseFountain(source);
 const old=byteSize(JSON.stringify({format:'scriptforge-project',schema:1,document:doc}));
 assert.ok(old>750000);assert.ok(projectSnapshot(doc).snapshotBytes<750000);assert.deepEqual(meaningfulContent(decodeProject(encodeProject(doc))),meaningfulContent(doc));
});
test('new and changed projects upload once, unchanged saves skip writes and confirmations do not change local CAS revision',async()=>{
 const f=fixture();try{
  let saved=await f.sync.repository.put(f.record);await f.sync.flush();assert.equal(f.calls.length,1);
  let current=await f.records.get(saved.id);assert.equal(current.cloud.pending,false);assert.equal(current.revision,saved.revision);
  saved=await f.sync.repository.put(current,current.revision);await f.sync.flush();assert.equal(f.calls.length,1);
  current=await f.records.get(saved.id);current.recovery.document.elements[0].text+='!';await f.sync.repository.put(current,current.revision);await f.sync.flush();assert.equal(f.calls.length,2);
  assert.ok((await f.records.getPreference('cloud-state:'+saved.id,{})).lastSyncedAt);
 }finally{f.sync.stop();}
});
test('offline and disabled sync persist locally, then resume across worker restart',async()=>{
 let online=false,enabled=true;const f=fixture({online:()=>online,enabled:()=>enabled});
 try{
  const saved=await f.sync.repository.put(f.record);await f.sync.flush();assert.equal(f.calls.length,0);f.sync.stop();
  const restarted=createCloudSync({store:f.records,api:f.api,uid:'writer',delay:600000,maxWait:600000,online:()=>online,enabled:()=>enabled});
  try{await restarted.resume();online=true;enabled=false;await restarted.flush();assert.equal(f.calls.length,0);enabled=true;await restarted.flush();assert.equal(f.calls.length,1);assert.equal((await f.records.get(saved.id)).cloud.pending,false);}finally{restarted.stop();}
 }finally{f.sync.stop();}
});
test('permanent errors stay blocked across unrelated edits and restart until explicit retry',async()=>{
 let fail=true;const f=fixture({api:{saveProject:async()=>{if(fail)throw Object.assign(new Error('Quota exhausted'),{code:'resource-exhausted'});return 1;}}});
 const saved=await f.sync.repository.put(f.record);await f.sync.flush();assert.equal((await f.records.get(saved.id)).cloud.pending,true);f.sync.stop();
 let attempts=0;const restart=createCloudSync({store:f.records,api:{...f.api,saveProject:async()=>{attempts++;return 1;}},uid:'writer',delay:600000,maxWait:600000});
 try{await restart.resume();await restart.flush();assert.equal(attempts,0);await restart.retry(saved.id);await restart.flush();assert.equal(attempts,1);}finally{restart.stop();}
});
test('edits made while upload is in flight remain pending and do not lose text',async()=>{
 let release,started;const ready=new Promise(r=>started=r),request=new Promise(r=>release=r);let count=0;
 const f=fixture({api:{saveProject:async()=>{if(!count++){started();await request;}return count;}}});
 try{const saved=await f.sync.repository.put(f.record),flush=f.sync.flush();await ready;const newer=await f.records.get(saved.id);newer.recovery.document.elements[0].text='Newer '+unicode;await f.sync.repository.put(newer,newer.revision);release();await flush;assert.equal((await f.records.get(saved.id)).cloud.pending,true);await f.sync.flush();assert.equal((await f.records.get(saved.id)).recovery.document.elements[0].text,'Newer '+unicode);assert.equal((await f.records.get(saved.id)).cloud.pending,false);}finally{f.sync.stop();}
});
test('conflicts and foreign ownership never overwrite local text or upload another account document',async()=>{
 const f=fixture({api:{saveProject:async()=>{throw Object.assign(new Error('Remote changed'),{code:'conflict'});}}});
 try{const saved=await f.sync.repository.put(f.record);await f.sync.flush();assert.equal((await f.records.get(saved.id)).recovery.document.elements[0].text,unicode);assert.equal(f.events.at(-1).status,'Conflict detected');await assert.rejects(f.sync.repository.put({...f.record,id:'other',recovery:{document:{...f.record.recovery.document,id:'other'}},cloud:{...f.record.cloud,ownerUid:'other'}}),/another account/);}finally{f.sync.stop();}
});
test('migration is idempotent, preserves originals, and unified library hides other-account associations',async()=>{
 const local=store(),cloud=mergingStore();const f=fixture();f.sync.stop();
 const context={user:{uid:'writer'},profile:{},autoSync:true,sync:createCloudSync({store:cloud,api:f.api,uid:'writer',delay:600000,maxWait:600000})};
 const existing=await local.put(draftRecord(createDocument({elements:[createElement('action',unicode)]})));
 const unified=createUnifiedLibrary({local,context:()=>context,storeFor:()=>cloud});
 try{await unified.migrate();await unified.migrate();assert.equal((await unified.repository.list()).length,1);assert.equal((await cloud.list()).length,1);assert.deepEqual(await local.get(existing.id),existing);const id=(await cloud.list())[0].cloud.id;assert.equal(id,existing.id);context.user={uid:'other'};assert.equal((await unified.repository.list()).length,0);assert.equal(await unified.repository.get(existing.id),null);context.autoSync=false;const another=await local.put(draftRecord());await unified.migrate();assert.equal((await cloud.list()).length,1);assert.ok(await unified.repository.get(another.id));}finally{context.sync.stop();}
});
test('local delete queue survives restart and restore after acknowledged cloud delete uses a fresh remote ID',async()=>{
 const f=fixture();try{let r=await f.sync.repository.put(f.record);await f.sync.flush();r=await f.records.get(r.id);await f.sync.repository.archive(r.id,r.revision);await f.sync.flush();const archived=await f.records.get(r.id);assert.equal(archived.cloud.deleted,true);assert.equal((await f.records.getPreference('cloud-deletions',[])).length,0);await f.sync.repository.restore(r.id,archived.revision);const restored=await f.records.get(r.id);assert.notEqual(restored.cloud.id,f.record.cloud.id);assert.equal(restored.recovery.document.elements[0].text,unicode);}finally{f.sync.stop();}
});

test('a legacy tab writing after migration updates the cloud mirror without losing either local revision',async()=>{
 const local=store(),cloud=mergingStore(),f=fixture();f.sync.stop();
 const context={user:{uid:'writer'},profile:{},autoSync:true,sync:createCloudSync({store:cloud,api:f.api,uid:'writer',delay:600000,maxWait:600000})},unified=createUnifiedLibrary({local,context:()=>context,storeFor:()=>cloud});
 try{let original=await local.put(draftRecord());await unified.migrate();await context.sync.flush();original.recovery.document.elements[0].text='Late recovered edit '+unicode;original=await local.put(original,original.revision);await unified.migrate();assert.equal((await cloud.get(original.id)).recovery.document.elements[0].text,original.recovery.document.elements[0].text);assert.equal((await local.get(original.id)).revision,original.revision);await context.sync.flush();assert.equal((await cloud.get(original.id)).cloud.pending,false);}finally{context.sync.stop();}
});
test('interrupted migration resumes the same association rather than creating a duplicate',async()=>{
 const local=store(),cloud=mergingStore(),f=fixture();f.sync.stop();const sync=createCloudSync({store:cloud,api:f.api,uid:'writer',delay:600000,maxWait:600000}),put=sync.repository.put;let fail=true;
 sync.repository.put=(...args)=>{if(fail){fail=false;return Promise.reject(new Error('Storage interrupted'));}return put(...args);};
 const context={user:{uid:'writer'},profile:{},autoSync:true,sync},original=await local.put(draftRecord()),unified=createUnifiedLibrary({local,context:()=>context,storeFor:()=>cloud});
 try{await assert.rejects(unified.migrate(),/interrupted/);const link=await local.getPreference('cloud-association:'+original.id,null);await unified.migrate();assert.equal((await cloud.list()).length,1);assert.equal((await cloud.list())[0].cloud.id,link.id);assert.deepEqual(await local.get(original.id),original);}finally{sync.stop();}
});
test('mismatched range metadata and incomplete Unicode fail explicitly rather than silently discarding text',()=>{
 const doc=createDocument({elements:[createElement('action','One.'),createElement('action','Two.')]});const chunks=encodeProject(doc),data=JSON.parse(chunks[1]);data.rows.pop();chunks[1]=JSON.stringify(data);assert.throws(()=>decodeProject(chunks),/do not match/);
 assert.throws(()=>encodeProject(createDocument({elements:[createElement('action','unfinished \ud83d')]})),e=>e.code==='invalid-unicode');
});
test('new typing and manual flushes cannot bypass transient retry backoff',async()=>{
 let time=1000,attempts=0;const f=fixture({now:()=>time,api:{saveProject:async()=>{if(++attempts===1)throw Object.assign(new Error('Temporarily unavailable'),{code:'unavailable'});return 1;}}});
 try{const saved=await f.sync.repository.put(f.record);await f.sync.flush();assert.equal(attempts,1);let current=await f.records.get(saved.id);current.recovery.document.elements[0].text+=' More';await f.sync.repository.put(current,current.revision);await f.sync.flush();assert.equal(attempts,1);time=3001;await f.sync.flush();assert.equal(attempts,2);assert.equal((await f.records.get(saved.id)).cloud.pending,false);}finally{f.sync.stop();}
});

test('development copies remain local-only through automatic migration and direct cloud writes',async()=>{
 const local=store(),cloud=mergingStore(),f=fixture();f.sync.stop();const sync=createCloudSync({store:cloud,api:f.api,uid:'writer',delay:600000,maxWait:600000}),context={user:{uid:'writer'},profile:{},autoSync:true,sync};
 const copy=await local.put({...draftRecord(),developmentCopy:{localOnly:true,sourceId:'original'}}),unified=createUnifiedLibrary({local,context:()=>context,storeFor:()=>cloud});
 try{await unified.migrate();assert.equal((await cloud.list()).length,0);assert.deepEqual(await unified.repository.get(copy.id),copy);assert.equal(await local.getPreference('cloud-association:'+copy.id,null),null);await assert.rejects(sync.repository.put({...copy,cloud:{id:'remote',ownerUid:'writer',revision:0,chunks:[],pending:true}}),/local-only/);assert.equal(f.calls.length,0);}finally{sync.stop();}
});
test('a previously queued development copy cannot bypass the upload guard on restart',async()=>{
 const f=fixture();try{await f.records.put({...f.record,developmentCopy:{localOnly:true}});await f.sync.resume();await f.sync.flush();assert.equal(f.calls.length,0);assert.equal((await f.records.getPreference('cloud-state:'+f.record.id,{})).error.code,'development-local-only');}finally{f.sync.stop();}
});
test('legacy local tabs merge concurrent mirror edits without creating extra projects and preserve true overlap for review',async()=>{
 const local=store(),cloud=mergingStore(),f=fixture();f.sync.stop();const sync=createCloudSync({store:cloud,api:f.api,uid:'writer',delay:600000,maxWait:600000}),context={user:{uid:'writer'},profile:{},autoSync:true,sync},unified=createUnifiedLibrary({local,context:()=>context,storeFor:()=>cloud});
 try{
  let original=await local.put(draftRecord(createDocument({elements:[createElement('action','First.'),createElement('action','Second.')]})));await unified.migrate();
  let mirror=await cloud.get(original.id);mirror.recovery.document.elements[1].text='Mirror second';await sync.repository.put(mirror,mirror.revision);original.recovery.document.elements[0].text='Original first';original=await local.put(original,original.revision);await unified.claim(original);
  mirror=await cloud.get(original.id);assert.deepEqual(mirror.recovery.document.elements.map(e=>e.text),['Original first','Mirror second']);assert.equal((await cloud.list()).length,1);
  mirror.recovery.document.elements[0].text='Mirror overlap';await sync.repository.put(mirror,mirror.revision);original.recovery.document.elements[0].text='Original overlap';original=await local.put(original,original.revision);await assert.rejects(unified.claim(original),e=>e.code==='merge-conflict');
  const review=await cloud.getPreference('merge-review:'+original.id);assert.equal(review.origin,'local-mirror');assert.equal((await cloud.list()).length,1);const choices=Object.fromEntries(review.conflicts.map(c=>[c.key,'local']));await unified.resolveMirror(original.id,choices);assert.equal((await cloud.get(original.id)).recovery.document.elements[0].text,'Original overlap');assert.equal((await local.get(original.id)).recovery.document.elements[0].text,'Original overlap');
 }finally{sync.stop();}
});
