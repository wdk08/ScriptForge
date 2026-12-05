import {validateDocument,newId} from './document.js';
import {draftRecord} from './session.js';
import {createRepository} from './storage.js';
import {forgeEnvironment} from './forge-config.js';

// A versioned JSON envelope preserves the exact structured screenplay, including
// settings and element IDs. It never contains local handles, paths, or credentials.
export function encodeProject(document) {
 validateDocument(document);
 const source=JSON.stringify({format:'scriptforge-project',schema:1,document});
 if(new TextEncoder().encode(source).length>750000)throw new Error('Cloud screenplay exceeds the 750 KB snapshot limit. Export it locally.');
 // 100k UTF-16 units stays within the backend chunk limit. JSON is joined before parsing.
 const chunks=[];
 for(let start=0;start<source.length;){let end=Math.min(start+100000,source.length);if(end<source.length&&/[\uD800-\uDBFF]/.test(source[end-1]))end--;chunks.push(source.slice(start,end));start=end;}
 return chunks;
}
export function decodeProject(chunks) {
 if(!Array.isArray(chunks)||chunks.length>8||chunks.some(x=>typeof x!=='string'||x.length>100000))throw new Error('Invalid cloud screenplay.');
 const data=JSON.parse(chunks.join(''));
 if(data.format!=='scriptforge-project'||data.schema!==1)throw new Error('Unsupported cloud project format.');
 return validateDocument(data.document);
}
export function createCloudSync({store,api,uid,onState=()=>{},delay=2000,maxWait=30000,online=()=>globalThis.navigator?.onLine!==false}) {
 let timer,maxTimer,running=false,stopped=false,queue=Promise.resolve(),backoff=2000;
 const changed=new Set();
 const emit=(id,status,error)=>onState({id,status,error});
 const repository={...store,
  put(record,revision=null) {
   const operation=queue.then(async()=>{
    const prior=await store.get(record.id);
    const cloud=prior?.cloud??record.cloud;
    if(!cloud)throw new Error('Cloud association is missing.');
    const saved=await store.put({...record,cloud:{...cloud,pending:true}},revision);
    changed.add(saved.id);schedule(saved.id);return saved;
   });queue=operation.catch(()=>{});return operation;
  }
 };
 function schedule(id) {
  if(stopped)return;changed.add(id);emit(id,online()?'Saved locally':'Offline');
  clearTimeout(timer);timer=setTimeout(flush,delay);
  if(!maxTimer)maxTimer=setTimeout(flush,maxWait);
 }
 async function flush() {
  clearTimeout(timer);clearTimeout(maxTimer);maxTimer=null;
  await queue;
  if(stopped)return;
  if(running){timer=setTimeout(flush,delay);return;}
  if(!online()){for(const id of changed)emit(id,'Offline');return;}
  running=true;
  try {
   for(const id of [...changed]) {
    if(stopped)break;
    const record=await store.get(id);
    if(!record?.cloud?.pending){changed.delete(id);continue;}
    try {
     api.requireUser(uid);
     const chunks=encodeProject(record.recovery.document),cloud=record.cloud;
     const unchanged=JSON.stringify(chunks)===JSON.stringify(cloud.chunks)&&record.title===cloud.title;
     emit(id,'Saving to cloud');
     const revision=unchanged?cloud.revision:await api.saveProject({uid,id:cloud.id,title:record.title,expectedRevision:cloud.revision,chunks,baseChunks:cloud.chunks});
     // Record the confirmed base even if typing continued during the request.
     await queue;
     const latest=await store.get(id);
     const pending=JSON.stringify(encodeProject(latest.recovery.document))!==JSON.stringify(chunks)||latest.title!==record.title;
     await store.setPreference('cloud-base:'+id,{...latest.cloud,revision,chunks,title:record.title,pending,savedLocalRevision:pending?record.revision:latest.revision});
     if(pending)schedule(id);else changed.delete(id);
     backoff=2000;emit(id,pending?'Saved locally':'Synced');
    } catch(error) {
     emit(id,error.code==='conflict'?'Conflict detected':'Sync failed',error);
     // Conflicts and disabled/quota errors need an explicit user decision.
     if(error.code==='conflict')changed.delete(id);
     else if(!stopped&&['unavailable','deadline-exceeded','functions/unavailable'].includes(error.code)){
      clearTimeout(timer);timer=setTimeout(flush,backoff);backoff=Math.min(backoff*2,60000);
     }
    }
   }
  } finally {running=false;}
 }
 return {repository,flush,schedule,
  async resume(){for(const item of await store.list())if(item.cloud?.pending)changed.add(item.id);if(changed.size)schedule([...changed][0]);},
  stop(){stopped=true;clearTimeout(timer);clearTimeout(maxTimer);},
  async fork(id){
   const record=await store.get(id),doc={...record.recovery.document,id:newId(),title:record.title+' (local changes)'};
   const next={...draftRecord(doc),cloud:{id:newId(),ownerUid:uid,revision:0,chunks:[],pending:true}};
   return repository.put(next);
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
   return base?{...record,cloud:{...base,pending:base.pending||record.revision!==base.savedLocalRevision}}:record;
  };
  stores.set(key,{...raw,get:async id=>merge(await raw.get(id)),list:async()=>Promise.all((await raw.list()).map(merge))});
 }
 return stores.get(key);
}
