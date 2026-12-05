import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../../backend/functions/package.json',import.meta.url));
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:18080';
process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:19099';
process.env.GCLOUD_PROJECT='demo-forgestudios';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const admin=initializeApp({projectId:'demo-forgestudios'},'scriptforge-integration');
const db=getFirestore(admin);
let email,password='Local-test-only-42!',uid;
test.beforeAll(async()=>{
 await db.doc('config/client').set({cloudSyncEnabled:true,uploadsEnabled:true,publishingEnabled:true,socialEnabled:true,collaborationEnabled:false,messagingEnabled:false});
});
test.beforeEach(async({context,page})=>{
 await context.route('**/*',route=>{const url=new URL(route.request().url());return (['127.0.0.1','localhost'].includes(url.hostname)||(url.hostname==='apis.google.com'&&route.request().resourceType()==='script'))?route.continue():route.abort();});
 await page.addInitScript(()=>{globalThis.scriptForgeEmulatorPorts={auth:19099,firestore:18080,functions:15001,storage:19199};});
 await page.goto('/');
});
async function register(page,suffix='writer') {
 const random=crypto.randomUUID().slice(0,8).replaceAll('-','');
 const email=`${suffix}-${random}@example.test`,username=suffix+random;
 return page.evaluate(async({email,password,username})=>{
  const {initializeAccount,registerAccount,refreshAccount,account}=await import('/js/forge-account.js');
  await initializeAccount();await registerAccount(email,password,{username,displayName:'Local Writer'});await refreshAccount();
  return {email,uid:account.user.uid,username};
 },{email,password,username});
}
test('local editing remains available without authentication, and UI registration creates a canonical profile',async({page})=>{
 await page.getByRole('button',{name:'＋ New Screenplay',exact:true}).click();
 await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.locator('[data-type=action]').last().click();await page.keyboard.type('hi');
 await expect(page.locator('#pages')).toContainText('Hi');
 await page.locator('.forge-account summary').click();await page.getByRole('button',{name:'Sign in / Create account'}).click();
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 const random=crypto.randomUUID().slice(0,8),username='writer'+random;
 await page.getByLabel('Email',{exact:true}).fill(`writer-${random}@example.test`);
 await page.getByLabel('Password',{exact:true}).fill(password);
 await page.getByLabel('Username',{exact:true}).fill(username);
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.locator('.forge-dialog')).toHaveCount(0);
 await expect(page.locator('.forge-account-options')).toContainText('@'+username);
});
test('cloud create, unchanged-save suppression, offline recovery, conflict, rename and deletion use the emulator',async({page,context})=>{
 ({email,uid}=await register(page));
 const created=await page.evaluate(async()=>{
  const {createDocument,createElement}=await import('/js/document.js');const {saveCloudCopy}=await import('/js/forge-projects.js');
  const {account}=await import('/js/forge-account.js');const {cloudStore}=await import('/js/forge-sync.js');
  const doc=createDocument({title:'Cloud integration',elements:[createElement('action','Original') ]});doc.settings={boldSceneHeadings:true};
  const record=await saveCloudCopy(doc);return cloudStore(account.user.uid).get(record.id);
 });
 expect(created.cloud.pending).toBe(false);expect(created.cloud.revision).toBe(1);
 await page.evaluate(async id=>{
  const {account}=await import('/js/forge-account.js');const {cloudStore}=await import('/js/forge-sync.js');
  const r=await cloudStore(account.user.uid).get(id);await account.sync.repository.put(r,r.revision);await account.sync.flush();
 },created.id);
 expect((await db.doc('projects/'+created.cloud.id).get()).data().revision).toBe(1);
 await context.setOffline(true);
 await page.evaluate(async id=>{
  const {account}=await import('/js/forge-account.js');const {cloudStore}=await import('/js/forge-sync.js');const r=await cloudStore(account.user.uid).get(id);
  r.recovery.document.elements[0].text='Offline work';await account.sync.repository.put(r,r.revision);await account.sync.flush();
 },created.id);
 await context.setOffline(false);
 await page.reload();
 await expect.poll(()=>page.evaluate(async id=>{const {initializeAccount,account}=await import('/js/forge-account.js');await initializeAccount();await account.sync.flush();const {cloudStore}=await import('/js/forge-sync.js');return (await cloudStore(account.user.uid).get(id)).cloud.revision;},created.id)).toBe(2);
 const result=await page.evaluate(async id=>{
  const {account}=await import('/js/forge-account.js');const {cloudStore}=await import('/js/forge-sync.js');const store=cloudStore(account.user.uid),r=await store.get(id);
  const remote=await account.api.loadProject(account.user.uid,r.cloud.id);
  await account.api.saveProject({uid:account.user.uid,id:r.cloud.id,title:'Other device',expectedRevision:remote.project.revision,chunks:remote.chunks,baseChunks:remote.chunks});
  r.recovery.document.elements[0].text='Conflicting local work';await account.sync.repository.put(r,r.revision);await account.sync.flush();
  const conflicted=await store.get(id),fork=await account.sync.fork(id);await account.sync.flush();
  return {pending:conflicted.cloud.pending,local:conflicted.recovery.document.elements[0].text,fork:await store.get(fork.id)};
 },created.id);
 expect(result.pending).toBe(true);expect(result.local).toBe('Conflicting local work');expect(result.fork.cloud.revision).toBe(1);
 await page.evaluate(async id=>{
  const {account}=await import('/js/forge-account.js');const {cloudStore}=await import('/js/forge-sync.js');const r=await cloudStore(account.user.uid).get(id);r.title='Renamed';r.recovery.document.title='Renamed';
  await account.sync.repository.put(r,r.revision);await account.sync.flush();const latest=await cloudStore(account.user.uid).get(id);await account.api.call('deleteProject',{projectId:latest.cloud.id,expectedRevision:latest.cloud.revision});
 },result.fork.id);
 expect((await db.doc('projects/'+result.fork.cloud.id).get()).data().deletedAt).toBeTruthy();
});
test('publishing uses a PDF snapshot, explicit updates, grants, and download restrictions',async({page})=>{
 const owner=await register(page,'author');
 const result=await page.evaluate(async()=>{
  const {account}=await import('/js/forge-account.js');const {createDocument,createElement}=await import('/js/document.js');const {cloudStore}=await import('/js/forge-sync.js');const {publishSnapshot}=await import('/js/forge-publish.js');
  const document=createDocument({title:'Publication test',elements:[createElement('scene','INT. ROOM - DAY'),createElement('action','A small local snapshot.')]});
  const fields={title:document.title,description:'Test',genre:'Drama',tags:['local'],contentWarnings:'None',visibility:'private',permissions:{downloads:false,comments:true,ratings:true}};
  const store=cloudStore(account.user.uid);const first=await publishSnapshot({api:account.api,uid:account.user.uid,store,document,fields});
  document.elements[1].text='Only local editing';const before=await account.api.get('publications/'+first.id);
  const updated=await publishSnapshot({api:account.api,uid:account.user.uid,store,document,fields,association:first});
  return {first,before,updated,document};
 });
 expect(result.before.revision).toBe(result.first.revision);expect(result.updated.id).toBe(result.first.id);expect(result.updated.revision).toBe(2);
 const reader=await register(page,'reader');
 // Registering while signed in switches identities; confirm isolation of the owner's stored association.
 expect(await page.evaluate(async id=>{const {account}=await import('/js/forge-account.js');const {cloudStore}=await import('/js/forge-sync.js');return cloudStore(account.user.uid).getPreference('publication:'+id,null);},result.document.id)).toBeNull();
 await page.evaluate(async({email,password,publicationId,readerUid})=>{
  const {account,refreshAccount}=await import('/js/forge-account.js');await account.api.sdk.signInWithEmailAndPassword(account.api.auth,email,password);await refreshAccount();
  await account.api.call('publishing',{action:'grant',publicationId,readerUid});
 },{email:owner.email,password,publicationId:result.first.id,readerUid:reader.uid});
 await page.evaluate(async({email,password})=>{const {account,refreshAccount}=await import('/js/forge-account.js');await account.api.sdk.signInWithEmailAndPassword(account.api.auth,email,password);await refreshAccount();},{email:reader.email,password});
 const denied=await page.evaluate(async id=>{const {account}=await import('/js/forge-account.js');const item=await account.api.get('publications/'+id);try{await account.api.managed(item.pdfFileId);return false;}catch{return true;}},result.first.id);
 expect(denied).toBe(true);
 const publication=(await db.doc('publications/'+result.first.id).get()).data();expect(publication.format).toBe('pdf');expect(publication.category).toBe('screenplay');expect(publication.permissions.downloads).toBe(false);
});

test('cloud UI opens immediately, recovers typed changes, isolates sign-out, and handles disabled flags',async({page})=>{
 await register(page,'clouduser');
 await page.getByRole('button',{name:'New cloud screenplay',exact:true}).click();
 await expect(page).toHaveURL(/cloud=1/);await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.locator('[data-type=action]').last().click();await page.keyboard.type('hello cloud');
 await expect(page.locator('.forge-sync-status')).toContainText('Synced',{timeout:10000});
 expect(await page.evaluate(()=>window.scriptForge.getDocument().elements.find(x=>x.type==='action').text)).toBe('Hello cloud');
 await page.reload();await expect(page.locator('#pages')).toContainText('Hello cloud');
 await page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');await account.api.sdk.signOut(account.api.auth);});
 await expect(page).toHaveURL(/index\.html$/);await expect(page.locator('.forge-cloud')).not.toContainText('Hello cloud');
 await register(page,'flagsuser');
 await db.doc('config/client').update({cloudSyncEnabled:false});
 const message=await page.evaluate(async()=>{
  const {account}=await import('/js/forge-account.js');await account.api.flags(true);await account.api.setCloudEnabled(true);
  try{await account.api.saveProject({uid:account.user.uid,id:crypto.randomUUID(),title:'Disabled',expectedRevision:0,chunks:['{}']});return ''; }catch(error){return error.message;}
 });
 expect(message).toContain('disabled');
 await db.doc('config/client').update({cloudSyncEnabled:true});
});

test('Google emulator authentication supports account setup and email accounts support recovery and existing-account sign-in',async({page})=>{
 await page.locator('.forge-account summary').click();await page.getByRole('button',{name:'Sign in / Create account'}).click();
 const popupPromise=page.waitForEvent('popup');
 await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
 const popup=await popupPromise;
 await popup.locator('#add-account-button').click();
 await popup.locator('#email-input').fill('google-'+crypto.randomUUID().slice(0,8)+'@example.test');
 await popup.locator('#display-name-input').fill('Google emulator writer');
 await popup.locator('#sign-in').click();
 await expect.poll(()=>page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');return account.user?.providerData[0]?.providerId;})).toBe('google.com');
 const google=await page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');return {provider:account.user.providerData[0].providerId};});
 expect(google.provider).toBe('google.com');
 await page.evaluate(async()=>{const {account,refreshAccount}=await import('/js/forge-account.js');await account.api.call('completeAccountSetup',{username:'google'+crypto.randomUUID().slice(0,8)});await refreshAccount();});
 const owner=await register(page,'recovery');
 const returned=await page.evaluate(async({email,password})=>{
  const {account,refreshAccount}=await import('/js/forge-account.js');const api=account.api;
  await api.sdk.sendPasswordResetEmail(api.auth,email);await api.sdk.signOut(api.auth);const result=await api.sdk.signInWithEmailAndPassword(api.auth,email,password);await refreshAccount();return result.user.uid;
 },{email:owner.email,password});
 expect(returned).toBe(owner.uid);
 const codes=await (await fetch('http://127.0.0.1:19099/emulator/v1/projects/demo-forgestudios/oobCodes')).json();
 expect(codes.oobCodes.some(x=>x.email===owner.email&&x.requestType==='PASSWORD_RESET')).toBe(true);
 expect(codes.oobCodes.some(x=>x.email===owner.email&&x.requestType==='VERIFY_EMAIL')).toBe(true);
});

test('managed quota errors remain visible and an interrupted publish resumes the same publication ID',async({page})=>{
 const user=await register(page,'quota');
 await db.doc('config/quotas').set({userBytes:1});
 try{
  const code=await page.evaluate(async()=>{
   const {account}=await import('/js/forge-account.js'),id=crypto.randomUUID();
   await account.api.call('publishing',{action:'preparePdf',publicationId:id,title:'Quota test',category:'screenplay'});
   try{await account.api.call('reserveUpload',{kind:'publicationPdf',parentId:id,slot:'quota',bytes:1000,contentType:'application/pdf'});}catch(error){return error.code;}
  });expect(code).toBe('functions/resource-exhausted');
 }finally{await db.doc('config/quotas').delete();}
 const retried=await page.evaluate(async()=>{
  const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js'),{createDocument,createElement}=await import('/js/document.js'),{publishSnapshot}=await import('/js/forge-publish.js');
  const store=cloudStore(account.user.uid),document=createDocument({elements:[createElement('action','Retry snapshot.')]});
  const fields={title:'Retry snapshot',visibility:'private',permissions:{downloads:false,comments:true,ratings:true}};
  const api=account.api;let calls=0;
  const unreliable={...api,call:async(name,args)=>{const result=await api.call(name,args);if(name==='publishing'&&args.action==='publish'&&++calls===1)throw new Error('Simulated lost acknowledgement after server commit');return result;}};
  try{await publishSnapshot({api:unreliable,uid:account.user.uid,store,document,fields});}catch{}
  const pending=await store.getPreference('publication-operation:'+document.id,null);
  const result=await publishSnapshot({api,uid:account.user.uid,store,document,fields});
  return {expected:pending.id,result};
 });
 expect(retried.result.id).toBe(retried.expected);expect(retried.result.revision).toBe(1);
});

test('an authenticated offline restart opens cached cloud recovery while backend requests are unavailable',async({page,context})=>{
 await register(page,'offline');
 await page.getByRole('button',{name:'New cloud screenplay',exact:true}).click();
 await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.locator('[data-type=action]').last().click();await page.keyboard.type('cached work');
 await expect(page.locator('.forge-sync-status')).toContainText('Synced',{timeout:10000});
 let disconnected=true;
 await context.route('http://127.0.0.1:1*/**',route=>disconnected?route.abort():route.fallback());
 await context.addInitScript(()=>{if(localStorage.getItem('scriptforge-test-offline'))Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});});
 await page.evaluate(()=>localStorage.setItem('scriptforge-test-offline','1'));
 await page.reload();await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');await expect(page.locator('#pages')).toContainText('Cached work');
 await page.locator('[data-type=action]').last().click();await page.keyboard.press('End');await page.keyboard.type(' offline');
 await expect(page.locator('.forge-sync-status')).toContainText('Offline');
 disconnected=false;await page.evaluate(()=>localStorage.removeItem('scriptforge-test-offline'));
 await page.reload();await expect(page.locator('#pages')).toContainText('offline');await expect(page.locator('.forge-sync-status')).toContainText('Synced',{timeout:10000});
});
