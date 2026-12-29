import {mergeScreenplay} from './merge-screenplay.js';
import {libraryRepository as localLibrary} from './managed-library.js';
import {cloudStore,decodeProject} from './forge-sync.js';
import {encodeProject,isLegacyProject} from './cloud-fountain.js';
import {account,observeAccount,observeSync,waitForAccount} from './forge-account.js';
import {StorageConflictError} from './storage.js';
import {draftRecord} from './session.js';
import {newId} from './document.js';

// Originals stay intact. Associations are committed BEFORE copying/uploading, so
// interrupted migration reuses the same local and remote IDs on every restart.
export function createUnifiedLibrary({local,context,storeFor,onChange=()=>{}}){
 const claimed=id=>'cloud-association:'+id,associationBase=id=>'cloud-association-base:'+id;
 const mirrorError=message=>Object.assign(new Error(message),{code:'merge-conflict'});

  const signature=doc=>{const {id,source,diagnostics,...data}=doc;return JSON.stringify({...data,elements:data.elements.map(({source,...element})=>element)});};
  const hash=async doc=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature(doc))))).map(n=>n.toString(16).padStart(2,'0')).join('');

 let work=Promise.resolve();
 const own=()=>{const state=context();return state.user&&state.profile?state.user.uid:null;};
 const writable=()=>Boolean(own()&&context().autoSync&&context().sync);
 async function association(id){return local.getPreference(claimed(id),null);}
 async function mergeMirror(record,link,cached,choices){
  const uid=own(),store=storeFor(uid);let base=await local.getPreference(associationBase(record.id),null);
  if(!base&&cached.cloud.chunks?.length){try{const candidate=decodeProject(cached.cloud.chunks);if(await hash(candidate)===link.sourceSignature)base=candidate;}catch{}}
  const left={...record.recovery.document,id:cached.id,title:record.title},right={...cached.recovery.document,title:cached.title},result=mergeScreenplay(base,left,right,{choices});
  const key=`merge-recovery:${cached.id}:mirror-${record.revision}:${cached.revision}`;
  await store.setPreference(key,{at:Date.now(),local:left,cloud:right,base,originalId:record.id,originalRevision:record.revision,mirrorRevision:cached.revision});
  const index=await store.getPreference('merge-recoveries:'+cached.id,[]);await store.setPreference('merge-recoveries:'+cached.id,[...new Set([...index,key])]);
  if(own()!==uid)throw new Error('The account changed.');
  if(result.conflicts.length){
   await store.setPreference('merge-review:'+cached.id,{origin:'local-mirror',originalId:record.id,originalRevision:record.revision,localRevision:cached.revision,remoteRevision:cached.cloud.revision,conflicts:result.conflicts,recovery:key});
   const error=mirrorError('The original local tab and its cloud mirror contain overlapping edits. Both are preserved in synchronization recovery.');await context().sync.block(cached.id,error);throw error;
  }
  if((await local.get(record.id)).revision!==record.revision)throw mirrorError('The original local tab changed again. Retry synchronization.');
  const saved=await context().sync.repository.put({...cached,title:result.document.title,recovery:{...cached.recovery,document:result.document}},cached.revision);
  await local.setPreference(claimed(record.id),{...link,sourceRevision:record.revision,sourceSignature:await hash(record.recovery.document)});
  await local.setPreference(associationBase(record.id),record.recovery.document);await store.setPreference('merge-review:'+cached.id,null);await context().sync.retry(cached.id);return saved;
 }
 async function claim(record){
  const uid=own();if(!uid||!writable()||record.deletedAt||record.developmentCopy?.localOnly)return record;
  let link=await association(record.id);
  if(record.cloud?.ownerUid&&record.cloud.ownerUid!==uid)return null;
  if(link&&link.ownerUid!==uid)return null;
  const store=storeFor(uid);
  const sourceSignature=await hash(record.recovery.document);
  if(link){
   const cached=await store.get(link.localId??record.id);
   if(cached){
    if(cached.deletedAt||link.sourceRevision===undefined||record.revision===link.sourceRevision)return cached;
    if(await hash(cached.recovery.document)===link.sourceSignature){
     const saved=await context().sync.repository.put({...cached,title:record.title,recovery:{...record.recovery,document:{...record.recovery.document,id:cached.id}}},cached.revision);
     await local.setPreference(claimed(record.id),{...link,sourceRevision:record.revision,sourceSignature});await local.setPreference(associationBase(record.id),record.recovery.document);return saved;
    }
    // Reconcile the original tab against its last mirrored state. Never fork
    // an extra cloud project merely because migration and editing overlapped.
    return mergeMirror(record,link,cached);
   }
  }
  // Match legacy Save-to-cloud clones using stable element identities and all
  // semantic settings, never just a title or coincidentally identical prose.
  const exact=(await store.list()).find(r=>!r.deletedAt&&signature(r.recovery.document)===signature(record.recovery.document));
  link??={ownerUid:uid,id:record.cloud?.id??exact?.cloud?.id??record.id,localId:exact?.id??record.id};
  link={...link,sourceRevision:record.revision,sourceSignature};
  await local.setPreference(claimed(record.id),link);
  await local.setPreference(associationBase(record.id),record.recovery.document);
  if(exact)return exact;
  const existing=await store.get(link.localId);
  if(existing)return existing;
  const saved=await context().sync.repository.put({...record,id:link.localId,recovery:{...record.recovery,document:{...record.recovery.document,id:link.localId}},cloud:{id:link.id,ownerUid:uid,revision:record.cloud?.revision??0,chunks:record.cloud?.chunks??[],pending:true}},null);
  onChange();return saved;
 }
 async function migrate(){
  const run=work.then(async()=>{
   if(!writable())return;
   const uid=own();
   const failures=[];
   for(const record of await local.list()){
    if(own()!==uid||!writable())break;
    try{await claim(record);}catch(error){failures.push(error);onChange(error);}
    // Bound migration memory and let editing/rendering run between documents.
    await new Promise(resolve=>setTimeout(resolve,0));
   }
   if(failures.length)throw new Error(`${failures.length} screenplay(s) still need migration: ${failures[0].message}`);
  });work=run.catch(()=>{});return run;
 }
 async function get(id){
  const uid=own(),link=await association(id);
  if(link&&link.ownerUid!==uid)return null;
  if(uid){const cached=await storeFor(uid).get(link?.localId??id);if(cached&&cached.cloud?.ownerUid===uid)return uid!==own()||cached.deletedAt?null:cached;}
  const record=await local.get(id);if(record?.cloud?.ownerUid&&record.cloud.ownerUid!==uid)return null;
  return uid===own()?record:null;
 }
 async function list(){
  const uid=own(),merged=new Map();
  for(const record of await local.list()){
   const link=await association(record.id);
   if(link&&link.ownerUid!==uid||record.cloud?.ownerUid&&record.cloud.ownerUid!==uid)continue;
   if(link&&uid&&await storeFor(uid).get(link.localId??record.id))continue;
   merged.set(record.id,record);
  }
  if(uid)for(const record of await storeFor(uid).list())if(record.cloud?.ownerUid===uid)merged.set(record.id,record);
  if(uid!==own())return [];
  return [...merged.values()].filter(r=>!r.deletedAt).sort((a,b)=>b.modifiedAt-a.modifiedAt);
 }
 const repository={...local,get,list,
  async put(record,revision=null){
   const uid=own(),link=await association(record.id);
   if(link&&link.ownerUid!==uid||record.cloud?.ownerUid&&record.cloud.ownerUid!==uid)throw new Error('This screenplay belongs to another account.');
   if(uid&&record.cloud){return context().sync.repository.put(record,revision);}
   if(uid&&!link&&!await local.get(record.id))await local.setPreference(claimed(record.id),{ownerUid:uid,id:record.id,localId:record.id});
   const saved=await local.put(record,revision);
   if(writable()){const run=work.then(()=>claim(saved));work=run.catch(onChange);void run.then(()=>onChange()).catch(()=>{});}
   return saved;
  },
  async archive(id,revision){const record=await get(id);if(record?.cloud)return context().sync.repository.archive(record.id,revision);return local.archive(id,revision);},
  async restore(id,revision){const uid=own();if(uid&&await storeFor(uid).get(id))return context().sync.repository.restore(id,revision);return local.restore(id,revision);}
 };
 return {repository,migrate,
  async resolveMirror(id,choices){
   const uid=own(),store=storeFor(uid),review=await store.getPreference('merge-review:'+id,null),cached=await store.get(id);
   if(review?.origin!=='local-mirror')throw new Error('The local mirror review is no longer available.');
   const original=await local.get(review.originalId),link=await association(review.originalId);
   if(original.revision!==review.originalRevision||cached.revision!==review.localRevision||link.ownerUid!==uid)throw new Error('A newer edit arrived. Retry synchronization and reopen the review.');
   return mergeMirror(original,link,cached,choices);
  },
  async acceptMirror(id,mirror,revision){
   const uid=own(),link=await association(id);if(!uid||link?.ownerUid!==uid||(link.localId??id)!==mirror.id)throw new Error('Cloud association changed.');
   const original=await local.get(id);if(original.revision!==revision)throw new StorageConflictError();
   const document={...mirror.recovery.document,id},saved=await local.put({...original,title:mirror.title,recovery:{...original.recovery,document,at:Date.now()}},revision);
   await local.setPreference(claimed(id),{...link,sourceRevision:saved.revision,sourceSignature:await hash(document)});await local.setPreference(associationBase(id),document);return saved;
  },
  claim(record){const run=work.then(()=>claim(record));work=run.catch(()=>{});return run;}};
}
const listeners=new Set();
let cloudUnsubscribe=()=>{},generation=0,discovery=null,lastDiscovery=0,observedOwner=null;
export let librarySyncError=null;
const changed=error=>{if(error)librarySyncError=error;for(const listener of listeners)listener();};
export const unifiedLibrary=createUnifiedLibrary({local:localLibrary,context:()=>account,storeFor:cloudStore,onChange:changed});
export const unifiedRepository={...unifiedLibrary.repository,subscribe(listener){listeners.add(listener);const off=localLibrary.subscribe(listener);return()=>{listeners.delete(listener);off();};}};

async function acceptRemote(remote,uid,token){
 const store=cloudStore(uid),rows=await store.list();
 let local=rows.find(r=>r.cloud?.id===remote.id);
 // get() also sees archived records; never resurrect a local pending deletion.
 if(!local)local=await store.get(remote.id);
 if(token!==generation||account.user?.uid!==uid)return;
 if(remote.deletedAt){
  if(local&&!local.deletedAt){
   const open=globalThis.window?.scriptForge?.getFileState();
   if(local.cloud.pending||open?.id===local.id&&open.dirty){try{await account.sync.reconcile(local.id);}catch(error){if(!['remote-deleted','merge-conflict','merge-retry'].includes(error.code))throw error;}return;}
   const archived=await store.put({...local,deletedAt:Date.now(),cloud:{...local.cloud,deleted:true,pending:false}},local.revision);
   await store.setPreference('cloud-base:'+local.id,{...archived.cloud,pending:false,savedLocalRevision:archived.revision});
   const current=globalThis.window?.scriptForge?.getFileState();if(current?.id===local.id){if(current.dirty)await account.sync.block(local.id,{code:'conflict',message:'This screenplay was deleted on another device. Your current edits remain in recovery.'});else window.dispatchEvent(new CustomEvent('scriptforge-cloud-deleted',{detail:{id:local.id}}));}
  }return;
 }
 if(local?.deletedAt)return;
 // Resolve against the confirmed base, including open editors. The worker's
 // bridge flushes/locks only the short CAS/application step and keeps undo.
 if(local&&remote.revision!==local.cloud.revision){
  try{await account.sync.reconcile(local.id);}catch(error){if(error.code==='merge-retry')return false;if(!['merge-conflict','remote-deleted','delete-conflict','incompatible'].includes(error.code))throw error;}
  return;
 }
 if(local?.cloud.revision===remote.revision){if(isLegacyProject(local.cloud.chunks)&&account.autoSync)await account.sync.repository.put(local,local.revision);return;}
 const snapshot=await account.api.loadProject(uid,remote.id);
 if(token!==generation||account.user?.uid!==uid)return;
 const document=decodeProject(snapshot.chunks);document.title=snapshot.project.title;
 let id=local?.id??document.id;
 const collision=await store.get(id);if(collision&&collision.cloud?.id!==remote.id)id=newId();document.id=id;
 const cloud={id:remote.id,ownerUid:uid,revision:snapshot.project.revision,chunks:snapshot.chunks,title:document.title,pending:false};
 // A local write that races the download wins via compare-and-swap.
 const saved=await store.put({...draftRecord(document),cloud},local?.revision??null);
 await store.setPreference('cloud-base:'+id,{...cloud,savedLocalRevision:saved.revision});
 await store.setPreference('cloud-state:'+id,{id,status:'Synced',lastSyncedAt:Date.now()});
 if(isLegacyProject(snapshot.chunks)&&account.autoSync)await account.sync.repository.put(saved,saved.revision);
}
export async function synchronizeLibrary({force=false}={}){
 if(discovery)return discovery;
 if(!account.user||!account.profile||!account.sync||!account.autoSync)return;
 const uid=account.user.uid,token=generation;
 discovery=(async()=>{
  if(globalThis.navigator?.onLine===false){await unifiedLibrary.migrate();return;}
  if(!force&&Date.now()-lastDiscovery<30000){await unifiedLibrary.migrate();return;}
  const seenRemote=new Set();
  let deferred=false,cursor=null,watermark=await cloudStore(uid).getPreference('discovery-watermark',null),nextWatermark=watermark;
  do{
   account.api.requireUser(uid);if(token!==generation||!account.autoSync)return;
   const api=account.api,filters=[api.sdk.where('ownerUid','==',uid),api.sdk.orderBy('updatedAt','desc')];
   if(watermark)filters.push(api.sdk.where('updatedAt','>=',new api.sdk.Timestamp(watermark.seconds,watermark.nanoseconds)));
   const page=await api.page('projects',filters,cursor,20);
   const stamp=page.items[0]?.updatedAt;if(stamp&&(!nextWatermark||stamp.seconds>nextWatermark.seconds||stamp.seconds===nextWatermark.seconds&&stamp.nanoseconds>nextWatermark.nanoseconds))nextWatermark={seconds:stamp.seconds,nanoseconds:stamp.nanoseconds};
   cursor=page.cursor;
   for(const remote of page.items){if(token!==generation||!account.autoSync)return;if(remote.app==='scriptforge'||remote.deletedByUid===uid)try{seenRemote.add(remote.id);if(await acceptRemote(remote,uid,token)===false)deferred=true;}catch(error){if(!(error instanceof StorageConflictError)&&error.name!=='StorageConflictError')throw error;deferred=true;}}
  }while(cursor);
  if(token===generation&&account.autoSync){
   // Pre-contract deletion markers have no owner/timestamp index fields. Check
   // only known cached IDs once, never infer deletion from query absence.
   const checked=await cloudStore(uid).getPreference('legacy-tombstones-v1',{});
   for(const record of await cloudStore(uid).list()){
    if(token!==generation||!account.autoSync)return;
    const id=record.cloud?.id;if(!id||checked[id]||record.cloud.revision===0)continue;
    if(seenRemote.has(id)){checked[id]=true;continue;}
    let remote;try{remote=await account.api.get('projects/'+id);}catch(error){if(error.code==='permission-denied'){checked[id]=true;continue;}throw error;}
    if(remote?.deletedAt&&remote.deletedByUid===uid)await acceptRemote(remote,uid,token);
    checked[id]=true;
   }
   await cloudStore(uid).setPreference('legacy-tombstones-v1',checked);
   await unifiedLibrary.migrate();if(nextWatermark&&!deferred)await cloudStore(uid).setPreference('discovery-watermark',nextWatermark);lastDiscovery=Date.now();librarySyncError=null;changed();}
 })().catch(error=>{librarySyncError=error;changed();}).finally(()=>{discovery=null;if(token!==generation)void synchronizeLibrary({force:true});});
 return discovery;
}
export async function prepareLibrary(){await waitForAccount();await synchronizeLibrary({force:true});if(account.autoSync)await unifiedLibrary.migrate().catch(changed);return unifiedRepository;}
export function localEditorRepository(){
 const uid=account.user?.uid??null;
 return {...localLibrary,async put(record,revision=null){
  if(uid&&!await localLibrary.get(record.id)&&!await localLibrary.getPreference('cloud-association:'+record.id,null))await localLibrary.setPreference('cloud-association:'+record.id,{ownerUid:uid,id:record.id,localId:record.id});
  const saved=await localLibrary.put(record,revision);
  // The local editor retains its original CAS revision/history. Mirroring is
  // serialized with migration and never waits for Firebase or blocks typing.
  if(uid===account.user?.uid&&account.autoSync)void unifiedLibrary.claim(saved).then(()=>changed()).catch(changed);
  return saved;
 }};
}
observeSync(()=>changed());
observeAccount(()=>{
 const owner=account.user?.uid??null;if(owner!==observedOwner){generation++;lastDiscovery=0;observedOwner=owner;}cloudUnsubscribe();cloudUnsubscribe=account.user?cloudStore(account.user.uid).subscribe(()=>changed()):()=>{};
 changed();if(!account.loading)void synchronizeLibrary({force:true});
});
if(typeof window!=='undefined'){
 window.addEventListener('online',()=>void synchronizeLibrary({force:true}));
 window.addEventListener('focus',()=>void synchronizeLibrary());
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void synchronizeLibrary();});
}
