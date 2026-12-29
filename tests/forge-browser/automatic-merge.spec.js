import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const offset=Number(process.env.SCRIPTFORGE_EMULATOR_PORT_OFFSET??9000),ports={auth:9099+offset,firestore:8080+offset,functions:5001+offset,storage:9199+offset};
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:'+ports.firestore;
const require=createRequire(new URL('../../../backend/functions/package.json',import.meta.url)),{initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:'demo-forgestudios'},'scriptforge-merge-tests'));
test.beforeAll(async()=>{await db.doc('config/client').set({cloudSyncEnabled:true,uploadsEnabled:true,publishingEnabled:true,socialEnabled:true,collaborationEnabled:false,messagingEnabled:false});});
test.beforeEach(async({context,page})=>{await context.addInitScript(ports=>{window.scriptForgeEmulatorPorts=ports;window.scriptForgeLocalHelperDisabled=true;},ports);await context.route('**/*',r=>['localhost','127.0.0.1','apis.google.com'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());await page.goto('/');});
async function seed(page){
 const result=await page.evaluate(async()=>{
  const {initializeAccount,registerAccount,refreshAccount,account}=await import('/js/forge-account.js');await initializeAccount();const random=crypto.randomUUID().slice(0,8),email='merge-'+random+'@example.test';await registerAccount(email,'Local-only-42!',{username:'merge'+random,displayName:'Merge Writer'});await refreshAccount();return {uid:account.user.uid,email};
 });
 await page.getByRole('dialog',{name:'Automatic Cloud Sync',exact:true}).getByRole('button',{name:'Continue',exact:true}).click();
 await expect.poll(()=>page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');return account.autoSync;})).toBe(true);
 const record=await page.evaluate(async uid=>{
  const {account}=await import('/js/forge-account.js'),{createDocument,createElement:el}=await import('/js/document.js'),{draftRecord}=await import('/js/session.js'),{cloudStore}=await import('/js/forge-sync.js');
  const doc=createDocument({title:'Merge screenplay',elements:[el('scene','INT. ROOM - DAY'),el('action','First café.'),el('action','Second 👩🏽‍💻.')]});await account.sync.repository.put({...draftRecord(doc),cloud:{id:doc.id,ownerUid:uid,revision:0,chunks:[],pending:true}});await account.sync.flush();return cloudStore(uid).get(doc.id);
 },result.uid);return {...record,testEmail:result.email};
}
async function remoteAndLocal(page,id,{overlap=false}={}){return page.evaluate(async({id,overlap})=>{
 const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js'),{encodeProject}=await import('/js/cloud-fountain.js');const store=cloudStore(account.user.uid),r=await store.get(id),remote=structuredClone(r.recovery.document);
 remote.elements[overlap?1:2].text=overlap?'Other device text.':'Cloud changed 👩🏽‍💻 café.';
 await account.api.saveProject({uid:account.user.uid,id:r.cloud.id,title:r.title,expectedRevision:r.cloud.revision,chunks:encodeProject(remote),baseChunks:r.cloud.chunks});
 r.recovery.document.elements[1].text='Local text.';await account.sync.repository.put(r,r.revision);await account.sync.flush();await account.sync.flush();
 return {record:await store.get(id),state:await store.getPreference('cloud-state:'+id),keys:await store.getPreference('merge-recoveries:'+id,[]),rows:(await store.list()).length};
 },{id,overlap});}
test('real revision conflict automatically merges disjoint screenplay edits and survives reload with one project',async({page})=>{
 const record=await seed(page),result=await remoteAndLocal(page,record.id);expect(result.state.status).toBe('Synced');expect(result.record.cloud.revision).toBe(3);expect(result.record.recovery.document.elements.map(e=>e.text)).toEqual(['INT. ROOM - DAY','Local text.','Cloud changed 👩🏽‍💻 café.']);expect(result.keys).toHaveLength(1);expect(result.rows).toBe(1);
 await page.goto('/editor.html?id='+record.id+'&cloud=1');await expect(page.locator('#pages')).toContainText('Cloud changed');await page.locator('#export').click();const pending=page.waitForEvent('download');await page.locator('#export-fountain').click();const fountain=await readFile(await(await pending).path(),'utf8');expect(fountain).toContain('Cloud changed 👩🏽‍💻 café.');await page.reload();await expect(page.locator('#pages')).toContainText('Local text.');expect(await db.collection('projects').where('ownerUid','==',record.cloud.ownerUid).get().then(s=>s.size)).toBe(1);
});
test('only overlapping changes request review; reviewed choice and both recovery versions are retained',async({page})=>{
 const record=await seed(page),result=await remoteAndLocal(page,record.id,{overlap:true});expect(result.state.status).toBe('Conflict detected');expect(result.record.recovery.document.elements[1].text).toBe('Local text.');
 await page.goto('/editor.html?id='+record.id+'&cloud=1');await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.evaluate(async id=>{const {cloudConflict}=await import('/js/forge-projects.js');await cloudConflict(id,()=>{});},record.id);
 const review=page.getByRole('dialog',{name:'Review overlapping changes'});await expect(review).toBeVisible();await expect(review.getByRole('button',{name:'Keep both versions'})).toHaveCount(0);await expect(review.getByRole('button',{name:'Cloud settings'})).toHaveCount(0);await expect(review).toContainText('Other device text.');await review.locator('select').selectOption('cloud');await review.getByRole('button',{name:'Apply reviewed changes'}).click();await expect(review).toHaveCount(0);
 const current=await page.evaluate(async id=>{const {cloudStore}=await import('/js/forge-sync.js'),{account}=await import('/js/forge-account.js');const store=cloudStore(account.user.uid),keys=await store.getPreference('merge-recoveries:'+id);return {r:await store.get(id),recovery:await store.getPreference(keys[0])};},record.id);
 expect(current.r.recovery.document.elements[1].text).toBe('Other device text.');expect(current.recovery.local.elements[1].text).toBe('Local text.');expect(current.recovery.cloud.elements[1].text).toBe('Other device text.');
});
test('offline local edits survive reconnect and automatically merge with a newer remote revision',async({page,context,browser})=>{
 const r=await seed(page);await context.setOffline(true);await page.evaluate(async id=>{const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js');const r=await cloudStore(account.user.uid).get(id);r.recovery.document.elements[1].text='Offline preserved.';await account.sync.repository.put(r,r.revision);await account.sync.flush();},r.id);const other=await browser.newContext();try{
  await other.addInitScript(ports=>{window.scriptForgeEmulatorPorts=ports;window.scriptForgeLocalHelperDisabled=true;},ports);await other.route('**/*',r=>['localhost','127.0.0.1','apis.google.com'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
  const second=await other.newPage();await second.goto('/');await second.evaluate(async({id,email})=>{const {forgeAPI}=await import('/js/forge-api.js'),{encodeProject,decodeProject}=await import('/js/cloud-fountain.js'),api=await forgeAPI();await api.sdk.signInWithEmailAndPassword(api.auth,email,'Local-only-42!');const uid=api.auth.currentUser.uid,s=await api.loadProject(uid,id),doc=decodeProject(s.chunks);doc.elements[2].text='Remote while offline.';await api.saveProject({uid,id,title:doc.title,expectedRevision:s.project.revision,chunks:encodeProject(doc),baseChunks:s.chunks});},{id:r.cloud.id,email:r.testEmail});
 }finally{await other.close();}await context.setOffline(false);
 await expect.poll(()=>page.evaluate(async id=>{const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js');await account.sync.flush();return (await cloudStore(account.user.uid).get(id)).recovery.document.elements.map(e=>e.text);},r.id)).toEqual(['INT. ROOM - DAY','Offline preserved.','Remote while offline.']);
});
test('cloud reconciliation flushes an open editor, preserves its cursor and makes the merge undoable',async({page})=>{
 const r=await seed(page);await page.goto('/editor.html?id='+r.id+'&cloud=1');await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 const first=page.locator(`[data-element-id="${r.recovery.document.elements[1].id}"]`).first();await first.click();await page.keyboard.press('End');await page.keyboard.type(' Local typing.');const before=await page.evaluate(()=>window.scriptForge.getSelection());
 await page.evaluate(async id=>{const {account}=await import('/js/forge-account.js'),{encodeProject,decodeProject}=await import('/js/cloud-fountain.js'),{synchronizeLibrary}=await import('/js/forge-library.js');const remote=await account.api.loadProject(account.user.uid,id),doc=decodeProject(remote.chunks);doc.elements[2].text='Live remote update.';await account.api.saveProject({uid:account.user.uid,id,title:doc.title,expectedRevision:remote.project.revision,chunks:encodeProject(doc),baseChunks:remote.chunks});await synchronizeLibrary({force:true});},r.cloud.id);
 await expect(page.locator('#pages')).toContainText('Live remote update.');await expect(first).toContainText('Local typing.');expect(await page.evaluate(()=>window.scriptForge.getSelection())).toEqual(before);expect(await page.evaluate(()=>document.activeElement.id)).toBe('pages');
 await page.locator('#undo').click();await expect(page.locator('#pages')).not.toContainText('Live remote update.');await expect(first).toContainText('Local typing.');await page.locator('#redo').click();await expect(page.locator('#pages')).toContainText('Live remote update.');
});
