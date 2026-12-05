import {validateDocument,newId} from './document.js';
import {draftRecord} from './session.js';
import {createRepository} from './storage.js';
import {forgeEnvironment} from './forge-config.js';

export {encodeProject,decodeProject} from './cloud-fountain.js';
import {encodeProject} from './cloud-fountain.js';
export function createCloudSync({store,api,uid,onState=()=>{},delay=2000,maxWait=30000,online=()=>globalThis.navigator?.onLine!==false,enabled=()=>true,now=()=>Date.now()}) {
 let timer,maxTimer,running=false,stopped=false,queue=Promise.resolve(),backoff=2000;
 const changed=new Set(),blocked=new Set(),nextAttempts=new Map();
 const emit=async(id,status,error,details={})=>{
  const previous=await store.getPreference('cloud-state:'+id,{});
  const state={...previous,...details,id,status,error:error?{code:error.code??'unknown',message:error.message}:null,...(status==='Synced'?{lastSyncedAt:Date.now()}:{} )};
  try{await store.setPreference('cloud-state:'+id,state);}catch(failure){state.status='Sync failed';state.error={code:'local-storage',message:'Could not store synchronization status: '+failure.message};}if(!stopped)onState(state);
 };
 const repository={...store,
  put(record,revision=null) {
   const operation=queue.then(async()=>{
    const prior=await store.get(record.id);
    if(record.developmentCopy?.localOnly||prior?.developmentCopy?.localOnly)throw new Error('Development test copies are local-only and cannot be uploaded.');
    const cloud=prior?.deletedAt&&!record.deletedAt&&prior.cloud?.deleted?record.cloud:prior?.cloud??record.cloud;
    if(!cloud||cloud.ownerUid!==uid)throw new Error('This screenplay belongs to another account.');
    const saved=await store.put({...record,cloud:{...cloud,pending:true}},revision);
    schedule(saved.id);return saved;
   });queue=operation.catch(()=>{});return operation;
  },
  async archive(id,revision){
   const record=await store.get(id);
   if(!record||record.revision!==revision)throw new Error('This screenplay changed. Reload the library before deleting.');
   // Durable queue also includes tombstones, which normal library.list excludes.
   const ids=await store.getPreference('cloud-deletions',[]);await store.setPreference('cloud-deletions',[...new Set([...ids,id])]);
   return repository.put({...record,deletedAt:Date.now()},revision);
  },
  restore(id,revision){
   const operation=queue.then(async()=>{
    const record=await store.get(id);if(!record?.deletedAt||record.revision!==revision)throw new Error('This screenplay changed. Reload before restoring.');
    if(record.cloud.deleted)record.cloud={id:newId(),ownerUid:uid,revision:0,chunks:[],pending:true};
    await store.setPreference('cloud-base:'+id,null);
    const saved=await store.put({...record,deletedAt:null,cloud:{...record.cloud,pending:true}},revision);
    schedule(id);return saved;
   });queue=operation.catch(()=>{});return operation;
  }
 };
 function tick(){void flush().catch(error=>{for(const id of changed){blocked.add(id);onState({id,status:'Sync failed',error:{code:'local-storage',message:error.message}});}});}
 function schedule(id) {
  if(stopped)return;changed.add(id);
  if(!blocked.has(id))void emit(id,enabled()?(online()?'Pending':'Offline'):'Paused');
  clearTimeout(timer);if(enabled())timer=setTimeout(tick,delay);
  if(enabled()&&!maxTimer)maxTimer=setTimeout(tick,maxWait);
 }
 async function flush() {
  clearTimeout(timer);clearTimeout(maxTimer);maxTimer=null;await queue;
  if(stopped||!enabled())return;
  if(running){timer=setTimeout(tick,delay);return;}
  if(!online()){for(const id of changed)if(!blocked.has(id))await emit(id,'Offline');return;}
  running=true;let processed=0;
  try {
   for(const id of [...changed]) {
    if(stopped||!enabled())break;
    if(blocked.has(id)||(nextAttempts.get(id)??0)>now())continue;
    if(processed++>=4){timer=setTimeout(tick,delay);break;}
    const record=await store.get(id);
    if(!record?.cloud?.pending){changed.delete(id);if(record?.cloud)await emit(id,'Synced');continue;}
    try {
     if(record.developmentCopy?.localOnly)throw Object.assign(new Error('Development test copies are local-only and cannot be uploaded.'),{code:'development-local-only'});
     api.requireUser(uid);if(record.cloud.ownerUid!==uid)throw new Error('This screenplay belongs to another account.');
     const cloud=record.cloud;
     await emit(id,'Syncing');
     if(record.deletedAt){
      if(cloud.revision&&!cloud.deleted)await api.call('deleteProject',{projectId:cloud.id,expectedRevision:cloud.revision});
      if(stopped)break;api.requireUser(uid);
      await store.setPreference('cloud-base:'+id,{...cloud,deleted:true,pending:false,savedLocalRevision:record.revision});
      const ids=await store.getPreference('cloud-deletions',[]);await store.setPreference('cloud-deletions',ids.filter(value=>value!==id));
      changed.delete(id);await emit(id,'Synced');continue;
     }
     const chunks=encodeProject(record.recovery.document);
     const unchanged=JSON.stringify(chunks)===JSON.stringify(cloud.chunks)&&record.title===cloud.title;
     const revision=unchanged?cloud.revision:await api.saveProject({uid,id:cloud.id,title:record.title,expectedRevision:cloud.revision,chunks,baseChunks:cloud.chunks});
     if(stopped)break;api.requireUser(uid);await queue;
     const latest=await store.get(id);
     const pending=latest.deletedAt||JSON.stringify(encodeProject(latest.recovery.document))!==JSON.stringify(chunks)||latest.title!==record.title;
     await store.setPreference('cloud-base:'+id,{...latest.cloud,revision,chunks,title:record.title,pending:Boolean(pending),savedLocalRevision:pending?record.revision:latest.revision});
     if(pending)schedule(id);else changed.delete(id);
     nextAttempts.delete(id);backoff=2000;await emit(id,pending?'Pending':'Synced');
    } catch(error) {
     if(stopped)break;
     const transient=['unavailable','deadline-exceeded','functions/unavailable','auth/network-request-failed'].includes(error.code);
     if(!transient)blocked.add(id);
     if(transient){nextAttempts.set(id,now()+backoff);backoff=Math.min(backoff*2,60000);}
     await emit(id,error.code==='conflict'||error.code==='functions/aborted'?'Conflict detected':'Sync failed',error,{retryAt:nextAttempts.get(id)??null});
    }
   }
  } finally {
   running=false;
   const active=[...changed].filter(id=>!blocked.has(id));
   if(!stopped&&enabled()&&online()&&active.length){clearTimeout(timer);const earliest=Math.min(...active.map(id=>nextAttempts.get(id)??0));timer=setTimeout(tick,Math.max(delay,earliest-now()));}
  }
 }
 return {repository,flush,schedule,
  async block(id,error,status='Conflict detected'){blocked.add(id);await emit(id,status,error);},
  async retry(id){blocked.delete(id);nextAttempts.delete(id);await emit(id,'Pending');schedule(id);},
  async resume(){
   const ids=new Set([...(await store.list()).filter(item=>item.cloud?.pending).map(item=>item.id),...await store.getPreference('cloud-deletions',[])]);
   for(const id of ids){const state=await store.getPreference('cloud-state:'+id,{});if(state.error&&!['unavailable','deadline-exceeded','functions/unavailable','auth/network-request-failed'].includes(state.error.code))blocked.add(id);if(state.retryAt&&state.error&&!blocked.has(id))nextAttempts.set(id,state.retryAt);changed.add(id);}
   if(changed.size)schedule([...changed][0]);
  },
  stop(){stopped=true;clearTimeout(timer);clearTimeout(maxTimer);},
  async fork(id){
   const record=await store.get(id),doc={...record.recovery.document,id:newId(),title:record.title+' (local changes)'};
   return repository.put({...draftRecord(doc),cloud:{id:newId(),ownerUid:uid,revision:0,chunks:[],pending:true}});
  }
 };
}
const stores=new Map();
export function cloudStore(uid) {
 if(!uid||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw new Error('Invalid account.');
 const key=forgeEnvironment().mode+':'+uid;
 if(!stores.has(key)){
  const raw=createRepository(undefined,'scriptforge-forge:'+key);
  const merge=async record=>{
   if(!record?.cloud)return record;
   const base=await raw.getPreference('cloud-base:'+record.id,null);
   return base&&base.id===record.cloud.id&&base.revision>=record.cloud.revision?{...record,cloud:{...base,pending:base.pending||record.revision!==base.savedLocalRevision}}:record;
  };
  stores.set(key,{...raw,get:async id=>merge(await raw.get(id)),list:async()=>Promise.all((await raw.list()).map(merge))});
 }
 return stores.get(key);
}
