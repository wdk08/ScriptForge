import {account,observeAccount,observeSync} from './forge-account.js';
import {requireAccount,dialog,h,button,field,busy} from './forge-ui.js';
import {cloudStore,decodeProject} from './forge-sync.js';
import {createDocument,createElement,newId} from './document.js';
import {draftRecord,fountainForSaving} from './session.js';
import {libraryRepository} from './managed-library.js';
import {unifiedLibrary,unifiedRepository,synchronizeLibrary} from './forge-library.js';
export async function saveCloudCopy(document) {
 await requireAccount();
 if(!account.autoSync)throw new Error('Choose Automatic Cloud Sync in Account settings and acknowledge the upload notice first.');
 const local=await libraryRepository.get(document.id)??await libraryRepository.put(draftRecord(document));
 if(local.developmentCopy?.localOnly)throw new Error('Development test copies are local-only and cannot be uploaded.');
 const saved=await unifiedLibrary.claim(local);await account.sync.flush();
 const current=await cloudStore(account.user.uid).get(saved.id);
 const state=await cloudStore(account.user.uid).getPreference('cloud-state:'+saved.id,{});
 if(state.error)throw Object.assign(new Error(state.error.message),{code:state.error.code});
 return current;
}
export function openCloudEditor(record) {location.href=`./editor.html?id=${encodeURIComponent(record.id)}&cloud=1`;}
export async function importCloudProject(remoteId) {
 const uid=account.user.uid,api=account.api,store=cloudStore(uid),epoch=account.epoch;
 const existing=(await store.list()).find(r=>r.cloud?.id===remoteId&&!r.deletedAt);
 if(existing&&(existing.cloud.pending||globalThis.navigator?.onLine===false))return existing;
 const remote=await api.loadProject(uid,remoteId);
 api.requireUser(uid);if(epoch!==account.epoch)throw new Error('The signed-in account changed.');
 const doc=decodeProject(remote.chunks),id=existing?.id??doc.id;doc.id=id;doc.title=remote.project.title;
 const record={...draftRecord(doc),id,cloud:{id:remoteId,ownerUid:uid,revision:remote.project.revision,chunks:remote.chunks,title:remote.project.title,pending:false}};
 const saved=await store.put(record,existing?.revision??null);await store.setPreference('cloud-base:'+id,{...record.cloud,savedLocalRevision:saved.revision});await store.setPreference('cloud-state:'+id,{id,status:'Synced',lastSyncedAt:Date.now()});return saved;
}
export async function preserveAsLocal(record) {
 const doc={...structuredClone(record.recovery.document),id:newId()};
 if(record.cloud?.ownerUid)await libraryRepository.setPreference('cloud-association:'+doc.id,{ownerUid:record.cloud.ownerUid,id:doc.id,localId:doc.id});
 return libraryRepository.put(draftRecord(doc));
}
async function useRemoteVersion(record){
 const uid=account.user.uid,store=cloudStore(uid),remote=await account.api.loadProject(uid,record.cloud.id);account.api.requireUser(uid);
 const document=decodeProject(remote.chunks);document.id=record.id;document.title=remote.project.title;
 const cloud={id:record.cloud.id,ownerUid:uid,revision:remote.project.revision,chunks:remote.chunks,title:document.title,pending:false};
 const saved=await store.put({...record,title:document.title,modifiedAt:Date.now(),recovery:{...record.recovery,document},cloud},record.revision);
 await store.setPreference('cloud-base:'+record.id,{...cloud,savedLocalRevision:saved.revision});
 await account.sync.retry(record.id);await account.sync.flush();
}
export async function cloudConflict(id,reload){
 const modal=dialog('Cloud conflict');
 modal.body.append(h('p',{},'Your local changes are preserved. Choose which copy to continue editing.'),
  button('Keep both — save my changes separately',event=>busy(event.currentTarget,modal.status,async()=>{
   const record=await cloudStore(account.user.uid).get(id),fork=await account.sync.fork(id);
   // A durable fork exists before replacing anything. If the remote project was
   // deleted, keep the original recovery and the fork instead of guessing.
   try{await useRemoteVersion(record);}catch(error){await account.sync.flush();modal.body.append(button('Open recovered screenplay',()=>openCloudEditor(fork)));return 'Your separate recovery is preserved. The original cloud copy could not be refreshed: '+error.message;}
   await account.sync.flush();openCloudEditor(fork);
  })),button('Use cloud version — preserve a separate recovery first',event=>busy(event.currentTarget,modal.status,async()=>{
   const record=await cloudStore(account.user.uid).get(id);await preserveAsLocal(record);await useRemoteVersion(record);modal.element.close();reload();
  })));
}
export function renameScreenplay(record){
 const modal=dialog('Rename screenplay'),name=h('input',{value:record.title,required:true});modal.body.append(field('Screenplay title',name),button('Rename',event=>busy(event.currentTarget,modal.status,async()=>{
  if(!name.value.trim())throw new Error('Enter a screenplay title.');
  const latest=await unifiedRepository.get(record.id);if(!latest)throw new Error('This screenplay is no longer available.');
  const title=name.value.trim();await unifiedRepository.put({...latest,title,modifiedAt:Date.now(),recovery:{...latest.recovery,document:{...latest.recovery.document,title}}},latest.revision);modal.element.close();
 })));
}
export function syncIndicator(record){
 const indicator=button('',()=>{
  const modal=dialog('Synchronization');
  void (async()=>{
   const current=await cloudStore(record.cloud.ownerUid).get(record.id),state=await cloudStore(record.cloud.ownerUid).getPreference('cloud-state:'+record.id,{});
   modal.body.append(h('p',{},state.status??(current?.cloud.pending?'Pending':'Synced')),
    h('p',{},state.lastSyncedAt?'Last synchronized: '+new Date(state.lastSyncedAt).toLocaleString():'Not yet synchronized.'));
   if(state.error)modal.body.append(h('p',{},state.error.message));
   if(state.status==='Conflict detected')modal.body.append(button('Resolve conflict',()=>{modal.element.close();cloudConflict(record.id,()=>location.reload());}));
   else if(current?.cloud.pending)modal.body.append(button('Retry',event=>busy(event.currentTarget,modal.status,async()=>{await account.sync?.retry(record.id);await account.sync?.flush();})));
   modal.body.append(h('p',{},'Local recovery is separate from exported Fountain files, backups, and your published PDF.'));
  })().catch(error=>{modal.status.textContent=error.message;});
 });
 indicator.className='forge-sync-icon forge-sync-status';indicator.hidden=!record.cloud;
 const draw=async()=>{
  if(account.user?.uid!==record.cloud?.ownerUid){indicator.hidden=true;return;}
  const store=cloudStore(record.cloud.ownerUid),current=await store.get(record.id),state=await store.getPreference('cloud-state:'+record.id,{});
  if(!indicator.isConnected&&indicator.dataset.rendered)return;
  let status=!account.autoSync?'Paused':state.status??(current?.cloud.pending?'Pending':'Synced');
  const open=globalThis.window?.scriptForge?.getFileState();if(status==='Synced'&&open?.id===record.id&&open.dirty)status='Pending';
  indicator.dataset.state=status;indicator.dataset.rendered='true';indicator.title=status+(state.error?' — '+state.error.message:'');indicator.setAttribute('aria-label','Cloud synchronization: '+indicator.title);
  // Same inline SVG approach as the existing toolbar icons; no external assets.
  indicator.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 18a4 4 0 0 1-1-7.9A7 7 0 0 1 18.6 8a5 5 0 0 1-.6 10"/><path d="'+(status==='Synced'?'m9 16 2 2 4-5':['Sync failed','Conflict detected'].includes(status)?'M12 12v4m0 2v1':'M12 20v-8m-3 3 3-3 3 3')+'"/></svg>';
 };
 indicator.markPending=()=>{if(indicator.dataset.state!=='Synced')return;indicator.dataset.state='Pending';indicator.title='Pending local autosave';indicator.setAttribute('aria-label','Cloud synchronization: Pending local autosave');indicator.querySelector('svg path:last-child')?.setAttribute('d','M12 20v-8m-3 3 3-3 3 3');};
 void draw();const off=observeSync(state=>{if(state.id===record.id)void draw();});
 // Disconnected library rows are discarded on render; do not retain listeners.
 const observer=new MutationObserver(()=>{if(indicator.dataset.rendered&&!indicator.isConnected){off();observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});
 return indicator;
}
export function setupCloudLibrary(){void synchronizeLibrary({force:true});}
export function setupCloudEditor({getSession,flushLocal}){
 let indicator,rendering=0;
 const render=async()=>{
  const token=++rendering,session=getSession();if(!session)return;const owner=account.user?.uid;
  const record=session.record.cloud?session.record:await unifiedRepository.get(session.record.id);
  if(token!==rendering||owner!==account.user?.uid)return;indicator?.remove();if(!record?.cloud)return;
  indicator=syncIndicator(record);const title=document.querySelector('#document-title');if(!title)return;let row=document.querySelector('.editor-title-row');if(!row){row=h('div',{class:'editor-title-row'});title.before(row);row.append(title);}row.append(indicator);
 };
 observeSync(state=>{if(!indicator&&state.id===getSession()?.record.id)void render();});
 window.addEventListener('scriptforge-cloud-deleted',event=>{
  if(event.detail.id!==getSession()?.record.id)return;
  document.querySelector('.workspace').inert=true;
  void flushLocal().then(()=>location.replace('./index.html')).catch(error=>alert('Local recovery failed: '+error.message));
 });
 render();const owner=account.user?.uid??null;
 observeAccount(()=>{
  if((account.user?.uid??null)===owner){render();return;}
  // Freeze the old account's editor BEFORE persisting/navigating. Its repository
  // is captured at startup and cannot write using the replacement account.
  document.querySelectorAll('.editing-bar button,.format-toolbar button,.header-actions button,#document-title').forEach(button=>button.disabled=true);
  document.querySelector('#pages').inert=true;document.querySelector('.workspace').hidden=true;
  // Keep registration/profile setup alive until it completes. Navigating on
  // the first Auth event can abort the callable before the profile is created.
  if(account.loading||account.user&&!account.profile)return;
  document.querySelectorAll('dialog[open]:not(.forge-sync-onboarding)').forEach(modal=>modal.close());
  void flushLocal().then(()=>location.replace('./index.html')).catch(error=>alert('Local recovery failed: '+error.message));
 });
}
