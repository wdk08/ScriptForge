import {decodeProject,encodeProject} from './cloud-fountain.js';
import {mergeScreenplay,mergeProjection} from './merge-screenplay.js';
import {same} from './merge-json.js';
import {flushOpenScreenplay,lockOpenScreenplay,applyOpenScreenplay} from './open-screenplay.js';
const fail=(code,message)=>Object.assign(new Error(message),{code});
export async function resolveCloudMerge({store,api,uid,id,choices,active=()=>api.requireUser(uid)}){
 active();await flushOpenScreenplay(id,uid);active();
 let record=await store.get(id);active();if(!record||record.cloud?.ownerUid!==uid)throw fail('incompatible','This screenplay is unavailable to the current account.');
 const root=api.get?await api.get('projects/'+record.cloud.id):null;active();
 if(root?.deletedAt){
  const key=`merge-recovery:${id}:${record.revision}:deleted-${root.revision}`;
  await store.setPreference(key,{at:Date.now(),local:record.recovery.document,cloudDeleted:true,cloudRevision:root.revision});active();
  await store.setPreference('merge-review:'+id,{localRevision:record.revision,remoteRevision:root.revision,deleted:true,conflicts:[],recovery:key});
  throw fail('remote-deleted','This screenplay was deleted on another device. Your local changes are preserved; review recovery before restoring it.');
 }
 const snapshot=await api.loadProject(uid,record.cloud.id);active();
 const remote=decodeProject(snapshot.chunks);remote.title=snapshot.project.title;
 const release=await lockOpenScreenplay(id,uid,{review:Boolean(choices)});
 try{
  await flushOpenScreenplay(id,uid);active();record=await store.get(id);active();
  if(!record||record.cloud?.ownerUid!==uid||record.cloud.id!==snapshot.project.id)throw fail('merge-retry','The local project association changed; retrying safely.');
  const review=await store.getPreference('merge-review:'+id,null);active();
  if(choices&&(!review||review.localRevision!==record.revision||review.remoteRevision!==snapshot.project.revision))throw fail('merge-retry','A newer edit arrived. Refresh the review before choosing.');
  let base=null;try{if(record.cloud.chunks?.length)base=decodeProject(record.cloud.chunks);}catch{}
  const local={...record.recovery.document,title:record.title},result=mergeScreenplay(base,local,remote,{choices});
  const key=`merge-recovery:${id}:${record.revision}:${snapshot.project.revision}`;
  if(!await store.getPreference(key,null)){
   active();await store.setPreference(key,{at:Date.now(),local,cloud:remote,base,localRevision:record.revision,remoteRevision:snapshot.project.revision});active();
   const index=await store.getPreference('merge-recoveries:'+id,[]);active();await store.setPreference('merge-recoveries:'+id,[...new Set([...index,key])]);active();
  }
  if(record.deletedAt)throw fail('delete-conflict','This device removed a screenplay that changed elsewhere. Undo the deletion to review it; both versions remain in recovery.');
  if(result.conflicts.length){
   await store.setPreference('merge-review:'+id,{localRevision:record.revision,remoteRevision:snapshot.project.revision,conflicts:result.conflicts,recovery:key});active();
   throw fail('merge-conflict','Some changes overlap and need review. Both complete versions are preserved on this device.');
  }
  const pending=!same(mergeProjection(result.document),mergeProjection({...remote,id:record.id}));
  // CAS protects against any local write arriving during snapshot/recovery I/O.
  const latest=await store.get(id);active();if(latest.revision!==record.revision)throw fail('merge-retry','A local save arrived; retrying safely.');
  const cloud={...record.cloud,revision:snapshot.project.revision,chunks:snapshot.chunks,title:snapshot.project.title,pending};
  let saved=record;
  if(!same(mergeProjection(local),mergeProjection(result.document))||record.cloud.revision!==cloud.revision){
   active();saved=await store.put({...record,title:result.document.title,recovery:{...record.recovery,document:result.document,at:Date.now()},cloud},record.revision);active();
  }
  await store.setPreference('cloud-base:'+id,{...cloud,savedLocalRevision:saved.revision});active();
  await store.setPreference('merge-review:'+id,null);active();
  saved=await store.get(id);active();await applyOpenScreenplay(id,uid,saved);active();
  return {pending,record:saved,recovery:key};
 }catch(error){if(error.name==='StorageConflictError')throw fail('merge-retry','Another local save arrived; retrying safely.');throw error;}
 finally{release();}
}
