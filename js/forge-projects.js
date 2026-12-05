import {account,observeAccount,observeSync} from './forge-account.js';
import {requireAccount,dialog,h,button,field,busy} from './forge-ui.js';
import {cloudStore,decodeProject} from './forge-sync.js';
import {createDocument,createElement,newId} from './document.js';
import {draftRecord,fountainForSaving} from './session.js';
import {libraryRepository} from './managed-library.js';
import {fileService,fountainFilename} from './files.js';
export async function saveCloudCopy(document) {
 await requireAccount();
 if(!(await account.api.cloudSettings()).settings.cloudSyncEnabled)await account.api.setCloudEnabled(true);
 const id=newId(),doc={...structuredClone(document),id};
 const record={...draftRecord(doc),cloud:{id:newId(),ownerUid:account.user.uid,revision:0,chunks:[],pending:true}};
 const saved=await account.sync.repository.put(record);
 await account.sync.flush();
 return saved;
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
 await store.setPreference('cloud-base:'+id,null);
 return store.put(record,existing?.revision??null);
}
export async function preserveAsLocal(record) {
 const doc={...structuredClone(record.recovery.document),id:newId()};
 return libraryRepository.put(draftRecord(doc));
}
export async function cloudConflict(id,reload) {
 const modal=dialog('Cloud conflict');
 modal.body.append(h('p',{},'Your local changes are preserved. Choose which copy to continue editing.'),
  button('Keep both — save my changes separately',event=>busy(event.currentTarget,modal.status,async()=>{
   const record=await account.sync.fork(id);await account.sync.flush();openCloudEditor(record);
  })),button('Use cloud version — preserve my changes locally first',event=>busy(event.currentTarget,modal.status,async()=>{
   const record=await cloudStore(account.user.uid).get(id);
   await preserveAsLocal(record);
   const remote=await account.api.loadProject(account.user.uid,record.cloud.id);
   const doc=decodeProject(remote.chunks);doc.id=id;doc.title=remote.project.title;
   const store=cloudStore(account.user.uid);
   await store.setPreference('cloud-base:'+id,null);
   await store.put({...record,title:doc.title,recovery:{...record.recovery,document:doc},cloud:{id:record.cloud.id,ownerUid:account.user.uid,revision:remote.project.revision,chunks:remote.chunks,title:doc.title,pending:false}},record.revision);
   modal.element.close();reload();
  })));
}
export function setupCloudLibrary() {
 const parent=document.querySelector('.library-main');if(!parent)return;
 const section=h('section',{class:'forge-cloud','aria-label':'Cloud screenplays'}),controls=h('div',{class:'forge-cloud-controls'}),list=h('div'),status=h('p',{role:'status'});
 let cursor=null,epoch=0;
 const more=button('Load more',event=>busy(event.currentTarget,status,()=>load(false)));
 const refresh=button('Refresh cloud',event=>busy(event.currentTarget,status,()=>load(true)));
 const create=button('New cloud screenplay',event=>busy(event.currentTarget,status,async()=>{
  const doc=createDocument({elements:[createElement('transition','FADE IN:'),createElement('action','')]});
  openCloudEditor(await saveCloudCopy(doc));
 }));
 controls.append(h('h2',{},'Cloud screenplays'),create,refresh);section.append(controls,status,list,more);parent.append(section);
 async function row(record,local) {
  const element=h('div',{class:'forge-cloud-row'}),title=h('strong',{},record.title),state=h('span',{},local?.cloud.pending?'Saved locally · pending cloud sync':'Cloud');
  const open=button('Open',event=>busy(event.currentTarget,status,async()=>openCloudEditor(await importCloudProject(record.id))));
  element.append(title,state,open);
  element.append(button('Download Fountain',event=>busy(event.currentTarget,status,async()=>{
   const r=await importCloudProject(record.id);await fileService.download(fountainForSaving(r.recovery.document),fountainFilename(r.title));
  })),button('Rename',event=>busy(event.currentTarget,status,async()=>{
   const name=prompt('Screenplay title',record.title);if(!name?.trim())return;
   const r=await importCloudProject(record.id),doc={...r.recovery.document,title:name.trim().slice(0,160)};
   await account.sync.repository.put({...r,title:doc.title,recovery:{...r.recovery,document:doc}},r.revision);await account.sync.flush();await load(true);
  })),button('Delete cloud copy',event=>busy(event.currentTarget,status,async()=>{
   if(!confirm('Delete the cloud copy? A local copy will be preserved on this device.'))return;
   const r=await importCloudProject(record.id);await preserveAsLocal(r);
   await account.api.call('deleteProject',{projectId:r.cloud.id,expectedRevision:r.cloud.revision});
   const store=cloudStore(account.user.uid),latest=await store.get(r.id);
   await store.put({...latest,deletedAt:Date.now(),cloud:{...latest.cloud,pending:false}},latest.revision);await load(true);
  })));
  return element;
 }
 async function load(reset) {
  await requireAccount();const own=account.user.uid,token=++epoch;
  if(reset){list.replaceChildren();cursor=null;}
  const api=account.api,local=await cloudStore(own).list();
  if(token!==epoch||account.user?.uid!==own)return;
  if(reset)for(const r of local.filter(r=>r.cloud&&!r.deletedAt&&(r.cloud.pending||navigator.onLine===false)))list.append(await row({id:r.cloud.id,title:r.title},r));
  if(navigator.onLine===false){more.hidden=true;status.textContent='Offline · showing this account’s cached cloud screenplays.';return;}
  const page=await api.page('projects',[api.sdk.where('ownerUid','==',own),api.sdk.orderBy('updatedAt','desc')],cursor,20);
  if(token!==epoch||account.user?.uid!==own)return;
  cursor=page.cursor;
  for(const r of page.items.filter(r=>r.app==='scriptforge'&&!r.deletedAt)){
   const match=local.find(x=>x.cloud?.id===r.id&&!x.deletedAt);if(reset&&match?.cloud.pending)continue;
   list.append(await row(r,match));
  }
  more.hidden=!cursor;
  status.textContent='Default managed-upload limits — 50 MB per account, 10 MB per file, 2 MB per cover. Exact usage is currently unavailable. Local screenplays stay separate.';
 }
 const clear=()=>{epoch++;list.replaceChildren();cursor=null;more.hidden=true;status.textContent=account.user?'Refresh to load your cloud screenplays.':'Sign in to use optional cloud saving.';};
 observeAccount(clear);clear();
}
export function setupCloudEditor({getDocument,getSession,flushLocal}) {
 const actions=document.querySelector('.header-actions'),status=h('span',{class:'forge-sync-status',role:'status'}),save=button('Save to cloud',event=>busy(event.currentTarget,status,async()=>{
  await flushLocal();
  if(new URLSearchParams(location.search).has('cloud')){await account.sync.flush();const record=await cloudStore(account.user.uid).get(getSession().record.id);return record.cloud.pending?'Saved locally':'Synced';}
  const modal=dialog('Save a cloud copy');modal.body.append(h('p',{},'This creates an account-owned cloud copy. Your local screenplay stays in the local library.'),button('Save cloud copy',event=>busy(event.currentTarget,modal.status,async()=>openCloudEditor(await saveCloudCopy(getDocument())))));
 }));actions.append(save,status);
 const cloud=new URLSearchParams(location.search).has('cloud'),owner=account.user?.uid;
 if(!cloud)status.textContent='Local screenplay';
 else status.textContent=navigator.onLine===false?'Offline':getSession()?.record.cloud?.pending?'Saved locally':'Synced';
 observeSync(state=>{if(!cloud||state.id!==getSession()?.record.id)return;status.textContent=state.status;
  if(state.status==='Conflict detected'){status.append(button('Resolve',()=>cloudConflict(state.id,()=>location.reload())));}
  else if(state.status==='Sync failed'){status.title=state.error?.message??'';status.append(button('Retry',()=>account.sync?.schedule(state.id)));}
 });
 if(cloud)observeAccount(()=>{
  if(account.user?.uid===owner)return;
  // Credentials and UI belong to one account. Persisted work stays in its own database.
  document.querySelectorAll('.editing-bar button,.format-toolbar button,.header-actions button,#document-title').forEach(button=>button.disabled=true);
  document.querySelector('#pages').inert=true;document.querySelector('#pages').hidden=true;document.querySelector('#title-page').hidden=true;
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  document.querySelector('.workspace').inert=true;document.querySelector('.workspace').hidden=true;document.querySelector('.status-bar').hidden=true;document.querySelector('#document-title').value='Cloud screenplay';
  void flushLocal().then(()=>location.replace('./index.html')).catch(error=>{status.textContent='Local recovery failed: '+error.message;});
  status.textContent='Account changed. Return to the library to reopen this screenplay.';
 });
}
