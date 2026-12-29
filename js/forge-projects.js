import {fileService,fountainFilename} from './files.js';
import { paintCloud } from './forge-ui-v1/shell.js';
import {account,observeAccount,observeSync} from './forge-account.js';
import {requireAccount,dialog,h,button,field,busy, settings as cloudSettings } from './forge-ui.js';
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
 const modal=dialog('Review overlapping changes'),uid=account.user?.uid,epoch=account.epoch,store=cloudStore(uid);
 const active=()=>{account.api.requireUser(uid);if(epoch!==account.epoch)throw new Error('The account changed.');};
 try{
  active();let review=await store.getPreference('merge-review:'+id,null);
  if(!review){try{await account.sync.reconcile(id);modal.element.close();return;}catch(error){if(!['merge-conflict','remote-deleted','delete-conflict'].includes(error.code))throw error;}review=await store.getPreference('merge-review:'+id,null);}
  active();if(!review){modal.status.textContent='Undo the pending deletion or retry synchronization. Your local recovery is preserved.';return;}
  const recovery=await store.getPreference(review.recovery,null);active();
  modal.body.append(h('p',{},'Only overlapping changes need a decision. Complete local and cloud versions have been preserved on this device.'));
  if(recovery)modal.body.append(button('Export recovery snapshot',event=>busy(event.currentTarget,modal.status,async()=>{active();const record=await store.get(id);await fileService.download(JSON.stringify(recovery,null,2),fountainFilename(record.title).replace(/\.fountain$/i,'.recovery.json'));})));
  if(review.deleted){
   modal.body.append(h('p',{},'The cloud project was deleted. Restoring your preserved edits creates a new project; the deleted project remains untouched.'),button('Restore recovered screenplay',event=>busy(event.currentTarget,modal.status,async()=>{active();const fork=await account.sync.fork(id);await account.sync.flush();openCloudEditor(fork);})));return;
  }
  const choices={};
  for(const conflict of review.conflicts){
   const node=h('fieldset'),legend=h('legend',{},conflict.reason),choice=h('select',{'aria-label':'Resolve '+conflict.path.join(' / ')});
   for(const [value,label] of [['','Choose a change'],['local','Use this device’s change'],['cloud','Use other device’s change']])choice.append(h('option',{value},label));
   choice.onchange=()=>{if(choice.value)choices[conflict.key]=choice.value;else delete choices[conflict.key];};
   const display=value=>typeof value==='string'?value:JSON.stringify(value,null,2);
   node.append(legend,h('p',{},conflict.path.join(' / ')||'Screenplay'),h('strong',{},'This device'),h('pre',{},display(conflict.local)?.slice(0,1200)??'(removed)'),h('strong',{},'Other device'),h('pre',{},display(conflict.cloud)?.slice(0,1200)??'(removed)'),choice);modal.body.append(node);
  }
  modal.body.append(button('Apply reviewed changes',event=>busy(event.currentTarget,modal.status,async()=>{
   active();if(review.conflicts.some(item=>!choices[item.key]))throw new Error('Choose a change for each overlapping item.');
   if(review.origin==='local-mirror')await unifiedLibrary.resolveMirror(id,choices);else await account.sync.reconcile(id,choices);await account.sync.flush();modal.element.close();
  })),button('Retry automatic resolution',event=>busy(event.currentTarget,modal.status,async()=>{active();if(review.origin==='local-mirror'){const recovery=await store.getPreference(review.recovery);const {libraryRepository}=await import('./managed-library.js');await unifiedLibrary.claim(await libraryRepository.get(recovery.originalId));}else await account.sync.reconcile(id);await account.sync.flush();modal.element.close();})));
 }catch(error){modal.status.textContent=error.message;}
}
export function renameScreenplay(record){
 const modal=dialog('Rename screenplay'),name=h('input',{value:record.title,required:true});modal.body.append(field('Screenplay title',name),button('Rename',event=>busy(event.currentTarget,modal.status,async()=>{
  if(!name.value.trim())throw new Error('Enter a screenplay title.');
  const latest=await unifiedRepository.get(record.id);if(!latest)throw new Error('This screenplay is no longer available.');
  const title=name.value.trim();await unifiedRepository.put({...latest,title,modifiedAt:Date.now(),recovery:{...latest.recovery,document:{...latest.recovery.document,title}}},latest.revision);modal.element.close();
 })));
}
export function syncIndicator(record,flushLocal){
 const indicator=button('',()=>{
  const modal=dialog('Cloud synchronization');
  void (async()=>{
   const current=await cloudStore(record.cloud.ownerUid).get(record.id),state=await cloudStore(record.cloud.ownerUid).getPreference('cloud-state:'+record.id,{});
   modal.body.append(h('p',{},indicator.title),
    h('p',{},state.lastSyncedAt?'Last synchronized: '+new Date(state.lastSyncedAt).toLocaleString():'Not yet synchronized.'));
   if(state.error)modal.body.append(h('p',{},state.error.message));
   if(state.status==='Conflict detected')modal.body.append(button('Resolve conflict',()=>{modal.element.close();cloudConflict(record.id,()=>location.reload());}));
   else modal.body.append(button('Sync now',event=>busy(event.currentTarget,modal.status,async()=>{await flushLocal?.();account.api.requireUser(record.cloud.ownerUid);await account.sync?.retry(record.id);await account.sync?.flush();})));
   const recoveryKeys=await cloudStore(record.cloud.ownerUid).getPreference('merge-recoveries:'+record.id,[]);
   if(recoveryKeys.length)modal.body.append(button('Recovery snapshots',()=>{
    modal.element.close();const snapshots=dialog('Synchronization recovery snapshots');
    snapshots.body.append(h('p',{},'Download the complete local, cloud, and baseline states preserved before synchronization. These recovery files stay on this device and are separate from Fountain backups.'));
    void (async()=>{for(const key of [...recoveryKeys].reverse()){
     const recovery=await cloudStore(record.cloud.ownerUid).getPreference(key,null);if(!recovery)continue;
     snapshots.body.append(button('Download '+new Date(recovery.at).toLocaleString(),event=>busy(event.currentTarget,snapshots.status,async()=>{
      account.api.requireUser(record.cloud.ownerUid);await fileService.download(JSON.stringify(recovery,null,2),fountainFilename(record.title).replace(/\.fountain$/i,'.recovery.json'));
     })));
    }})().catch(error=>{snapshots.status.textContent=error.message;});
   }));
   if(account.profile) modal.body.append(button('Cloud settings',()=>{modal.element.close();cloudSettings();}));
   modal.body.append(h('p',{},'Local recovery is separate from exported Fountain files, backups, and your published PDF.'));
  })().catch(error=>{modal.status.textContent=error.message;});
 });
 indicator.className='forge-sync-icon forge-sync-status';indicator.hidden=!record.cloud;
 let generation=0;
 const draw=async()=>{
  const token=++generation;
  if(account.user?.uid!==record.cloud?.ownerUid){indicator.hidden=true;return;}
  const store=cloudStore(record.cloud.ownerUid),current=await store.get(record.id),state=await store.getPreference('cloud-state:'+record.id,{});
  if(token!==generation || account.user?.uid!==record.cloud?.ownerUid || (!indicator.isConnected&&indicator.dataset.rendered))return;
  let status=!account.autoSync?'Paused':state.status??(current?.cloud.pending?'Pending':'Synced');
  const open=globalThis.window?.scriptForge?.getFileState();if(status==='Synced'&&open?.id===record.id&&!open.recoveryCurrent)status='Pending';
  indicator.dataset.rendered='true';
  paintCloud(indicator,status,state.error);
 };
  indicator.refreshCloud = () => void draw().catch(error => paintCloud(indicator,'Sync failed',error));
 indicator.markPending=()=>{if(indicator.dataset.state==='Synced')paintCloud(indicator,'Pending');};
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
  indicator=syncIndicator(record,flushLocal);const title=document.querySelector('#document-title');if(!title)return;let row=document.querySelector('.editor-title-row');if(!row){row=h('div',{class:'editor-title-row'});title.before(row);row.append(title);}row.append(indicator);
 };
 observeSync(state=>{if(!indicator&&state.id===getSession()?.record.id)void render();});
 window.addEventListener('scriptforge-cloud-deleted',event=>{
  if(event.detail.id!==getSession()?.record.id)return;
  document.querySelector('.workspace').inert=true;
  void flushLocal().then(()=>location.replace('./index.html')).catch(error=>{dialog('Local recovery failed').status.textContent=error.message;});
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
  void flushLocal().then(()=>location.replace('./index.html')).catch(error=>{dialog('Local recovery failed').status.textContent=error.message;});
 });
}
