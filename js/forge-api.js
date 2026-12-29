import {byteSize,MAX_CHUNKS} from './cloud-fountain.js';
import {isDesktop} from './desktop.js';
import {forgeEnvironment} from './forge-config.js';
let pending;
export async function forgeAPI() {
 if(!pending)pending=initialize().catch(error=>{pending=null;throw error;});
 return pending;
}
async function initialize() {
 const sdk=await import('../vendor/firebase/sdk.mjs');
 const environment=forgeEnvironment(),app=sdk.initializeApp(environment.config,'scriptforge-'+environment.mode);
 const auth=isDesktop()?sdk.initializeAuth(app,{persistence:[sdk.indexedDBLocalPersistence,sdk.browserLocalPersistence,sdk.inMemoryPersistence]}):sdk.getAuth(app);
 const db=sdk.getFirestore(app),functions=sdk.getFunctions(app,'us-central1');
 if(environment.emulator) {
  sdk.connectAuthEmulator(auth,`http://127.0.0.1:${environment.ports.auth}`,{disableWarnings:true});
  sdk.connectFirestoreEmulator(db,'127.0.0.1',environment.ports.firestore);
  sdk.connectFunctionsEmulator(functions,'127.0.0.1',environment.ports.functions);
 }
 // Lite Firestore avoids a persistent private read cache and background listeners.
 const call=async(name,data={})=>(await sdk.httpsCallable(functions,name)(JSON.parse(JSON.stringify(data)))).data;
 const get=async path=>{const snap=await sdk.getDoc(sdk.doc(db,path));return snap.exists()?{...snap.data(),id:snap.id}:null;};
 const page=async(path,filters=[],cursor=null,size=20)=>{
  const constraints=[...filters,...(cursor?[sdk.startAfter(cursor)]:[]),sdk.limit(Math.min(50,size))];
  const result=await sdk.getDocs(sdk.query(sdk.collection(db,path),...constraints));
  return {items:result.docs.map(s=>({...s.data(),id:s.id})),cursor:result.size===Math.min(50,size)?result.docs.at(-1):null};
 };
 let flagCache,settingsCache,settingsReadGeneration=0;
 const flags=async(force=false)=>{if(force||!flagCache||flagCache.until<Date.now())flagCache={value:await get('config/client')??{},until:Date.now()+60000};return flagCache.value;};
 const requireUser=uid=>{if(!auth.currentUser||auth.currentUser.uid!==uid)throw new Error('Sign in to the account that owns this cloud project.');};
 const cloudSettings=async(force=false)=>{
  const uid=auth.currentUser?.uid;requireUser(uid);
  if(force||!settingsCache||settingsCache.uid!==uid||settingsCache.until<Date.now()){
   const generation=++settingsReadGeneration;let value=await get('users/'+uid);
   if(!value){await call('initializeAccount');value=await get('users/'+uid);}
   requireUser(uid);if(generation===settingsReadGeneration)settingsCache={uid,until:Date.now()+60000,value};return value;
  }
  return settingsCache.value;
 };
 const setScriptForgeSync=async(enabled,{resolveLegacy=false}={})=>{
  const uid=auth.currentUser?.uid;requireUser(uid);
  ++settingsReadGeneration;settingsCache=null;
  try{const preference=await call('setScriptForgeSync',{enabled,...(resolveLegacy?{resolveLegacy:true}:{})});requireUser(uid);return preference;}finally{++settingsReadGeneration;settingsCache=null;}
 };
 const saveProject=async({uid,id,title,expectedRevision,chunks,baseChunks=[]})=>{
  requireUser(uid);
  if(!Array.isArray(chunks)||!chunks.length||chunks.length>MAX_CHUNKS||chunks.some(text=>typeof text!=='string'||byteSize(text)>100000))throw new Error('Invalid UTF-8 cloud snapshot chunks. Your local screenplay is preserved.');
  if(!title.trim()||title.length>160)throw new Error('Cloud screenplay titles must contain 1–160 characters.');
  const preference=(await cloudSettings())?.settings?.scriptForgeSync;
  if(preference?.version!==1||preference.enabled!==true)throw new Error('Cloud saving is paused in Account settings. Changes remain saved locally.');
  if(!(await flags()).cloudSyncEnabled)throw new Error('Cloud saving is currently disabled. Changes remain saved locally.');
  if(expectedRevision===0){
   if(chunks.length>8)throw new Error('Cloud snapshot exceeds eight chunks.');
   const batch=sdk.writeBatch(db),ref=sdk.doc(db,'projects',id),stamp=sdk.serverTimestamp();
   batch.set(ref,{ownerUid:uid,app:'scriptforge',title,schemaVersion:1,revision:1,createdAt:stamp,updatedAt:stamp});
   chunks.forEach((text,i)=>batch.set(sdk.doc(ref,'content',`part-${String(i).padStart(3,'0')}`),{text,position:i,revision:1,createdAt:stamp,updatedAt:stamp}));
   await batch.commit();return 1;
  }
  return sdk.runTransaction(db,async tx=>{
   requireUser(uid);
   const ref=sdk.doc(db,'projects',id),project=await tx.get(ref);
   const actual=project.exists()?project.data().revision:0;
   if(actual!==expectedRevision)throw Object.assign(new Error('The cloud screenplay changed. Reconciling with your preserved local edits.'),{code:'conflict'});
   if(project.exists()&&(project.data().ownerUid!==uid||project.data().app!=='scriptforge'))throw new Error('Cloud project is unavailable.');
   // Stable positional chunks. Read every changed/deleted chunk before writing.
   const changes=Array.from({length:Math.max(chunks.length,baseChunks.length)},(_,i)=>i).filter(i=>chunks[i]!==baseChunks[i]);
   if(changes.length>8)throw new Error('Too many changed chunks. Export a local copy; cloud snapshots support up to eight chunks per save.');
   const snapshots=await Promise.all(changes.map(i=>tx.get(sdk.doc(ref,'content',`part-${String(i).padStart(3,'0')}`))));
   const stamp=sdk.serverTimestamp();
   if(!project.exists())tx.set(ref,{ownerUid:uid,app:'scriptforge',title,schemaVersion:1,revision:1,createdAt:stamp,updatedAt:stamp});
   else tx.update(ref,{title,revision:actual+1,updatedAt:stamp});
   changes.forEach((i,n)=>{
    const path=snapshots[n].ref;
    if(chunks[i]===undefined){if(snapshots[n].exists())tx.delete(path);return;}
    const previous=snapshots[n].data();
    tx.set(path,{text:chunks[i],position:i,revision:(previous?.revision??0)+1,createdAt:previous?.createdAt??stamp,updatedAt:stamp});
   });
   return actual+1;
  });
 };
 const loadProject=async(uid,id)=>{
  requireUser(uid);
  // Check the parent again after reading chunks to avoid mixing revisions.
  for(let attempt=0;attempt<3;attempt++) {
   const before=await get(`projects/${id}`);
   if(!before||before.ownerUid!==uid||before.app!=='scriptforge'||before.deletedAt)throw new Error('Cloud screenplay is unavailable.');
   const {items,cursor}=await page(`projects/${id}/content`,[sdk.orderBy('position')],null,10);
   if(cursor||items.length>8)throw new Error('This project exceeds the supported ScriptForge snapshot size.');
   const after=await get(`projects/${id}`);
   if(after?.revision===before.revision)return {project:after,chunks:items.map(x=>x.text)};
  }
  throw Object.assign(new Error('The cloud screenplay is changing. Retrying safely.'),{code:'merge-retry'});
 };
 async function upload(blob,kind,parentId,slot,status=()=>{}) {
  const sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');
  status('Reserving upload…');
  const reservation=await call('reserveUpload',{kind,parentId,slot,bytes:blob.size,contentType:blob.type,sha256});
  if(!reservation.reused){
   const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
   status('Uploading…');await call('uploadReserved',{reservationId:reservation.reservationId,data});
  }
  return reservation.fileId;
 }
 const base=environment.emulator?`http://127.0.0.1:${environment.ports.functions}/demo-forgestudios/us-central1/`:'https://us-central1-forge-62b54.cloudfunctions.net/';
 const managed=async fileId=>{
  const user=auth.currentUser;if(!user)throw new Error('Sign in to load this file.');
  const response=await fetch(base+'downloadManaged?fileId='+encodeURIComponent(fileId),{cache:'no-store',headers:{Authorization:'Bearer '+await user.getIdToken()}});
  requireUser(user.uid);if(!response.ok)throw new Error('The file is unavailable.');return response.blob();
 };
 return {sdk,auth,db,environment,call,get,page,flags,cloudSettings,setScriptForgeSync,saveProject,loadProject,upload,managed,requireUser,clear:()=>{flagCache=null;settingsCache=null;++settingsReadGeneration;}};
}
