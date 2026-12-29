import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../../backend/functions/package.json',import.meta.url));
const offset=Number(process.env.SCRIPTFORGE_EMULATOR_PORT_OFFSET??10000),ports={auth:9099+offset,firestore:8080+offset,functions:5001+offset,storage:9199+offset};
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:'+ports.firestore;
process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:'+ports.auth;
process.env.GCLOUD_PROJECT='demo-forgestudios';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const admin=initializeApp({projectId:'demo-forgestudios'},'scriptforge-integration');
const db=getFirestore(admin);
let email,password='Local-test-only-42!',uid;
test.beforeAll(async()=>{
 await db.doc('config/client').set({cloudSyncEnabled:true,uploadsEnabled:true,publishingEnabled:true,socialEnabled:true,collaborationEnabled:false,messagingEnabled:false});
});
test.beforeEach(async({context,page})=>{
 await context.route('**/*',route=>{const url=new URL(route.request().url());return (['127.0.0.1','localhost'].includes(url.hostname)||(url.hostname==='apis.google.com'&&route.request().resourceType()==='script'))?route.continue():route.abort();});
 await page.addInitScript(ports=>{globalThis.scriptForgeEmulatorPorts=ports;},ports);
 await page.goto('/');
});
async function register(page,suffix='writer',acknowledge=true) {
 const random=crypto.randomUUID().slice(0,8).replaceAll('-','');
 const email=`${suffix}-${random}@example.test`,username=suffix+random;
 const result=await page.evaluate(async({email,password,username})=>{
  const {initializeAccount,registerAccount,refreshAccount,account}=await import('/js/forge-account.js');
  await initializeAccount();await registerAccount(email,password,{username,displayName:'Local Writer'});await refreshAccount();
  return {email,uid:account.user.uid,username};
 },{email,password,username});
 const notice=page.getByRole('dialog',{name:'Automatic Cloud Sync',exact:true});if(acknowledge&&await notice.count()){await notice.getByRole('button',{name:'Continue',exact:true}).click();await expect.poll(()=>page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');return account.autoSync;})).toBe(true);}
 return result;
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
 await page.getByLabel('Confirm Password',{exact:true}).fill(password);
 await page.getByLabel('Username',{exact:true}).fill(username);
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await page.getByRole('dialog',{name:'Automatic Cloud Sync',exact:true}).getByRole('button',{name:'Continue',exact:true}).click();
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
 await page.getByRole('button',{name:'＋ New Screenplay',exact:true}).click();
 await expect(page).toHaveURL(/cloud=1/);await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.locator('[data-type=action]').last().click();await page.keyboard.type('hello cloud');
 await expect(page.locator('.forge-sync-status')).not.toHaveAttribute('data-state','Synced');
 await expect(page.locator('.forge-sync-status')).toHaveAttribute('data-state','Synced',{timeout:15000});
 expect(await page.evaluate(()=>window.scriptForge.getDocument().elements.find(x=>x.type==='action').text)).toBe('Hello cloud');
 await page.reload();await expect(page.locator('#pages')).toContainText('Hello cloud');
 await page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');await account.api.sdk.signOut(account.api.auth);});
 await expect(page).toHaveURL(/index\.html$/);await expect(page.locator('.forge-cloud')).toHaveCount(0);await expect(page.locator('.script-card')).toHaveCount(0);
 await register(page,'flagsuser');
 await db.doc('config/client').update({cloudSyncEnabled:false});
 const message=await page.evaluate(async()=>{
  const {account}=await import('/js/forge-account.js');await account.api.flags(true);await account.api.setScriptForgeSync(true);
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
 const codes=await (await fetch('http://127.0.0.1:'+ports.auth+'/emulator/v1/projects/demo-forgestudios/oobCodes')).json();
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
 await page.getByRole('button',{name:'＋ New Screenplay',exact:true}).click();
 await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.locator('[data-type=action]').last().click();await page.keyboard.type('cached work');
 await expect(page.locator('.forge-sync-status')).toHaveAttribute('data-state','Synced',{timeout:15000});
 let disconnected=true;
 await context.route('http://127.0.0.1:1*/**',route=>disconnected?route.abort():route.fallback());
 await context.addInitScript(()=>{if(localStorage.getItem('scriptforge-test-offline'))Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});});
 await page.evaluate(()=>localStorage.setItem('scriptforge-test-offline','1'));
 await page.reload();await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');await expect(page.locator('#pages')).toContainText('Cached work');
 await page.locator('[data-type=action]').last().click();await page.keyboard.press('End');await page.keyboard.type(' offline');
 await expect(page.locator('.forge-sync-status')).toHaveAttribute('data-state','Offline');
 // Offline is a network state, not confirmation that the newest recovery write
 // committed. Wait for that actual durable boundary before simulating restart.
 await expect.poll(()=>page.evaluate(()=>window.scriptForge.getFileState().recoveryCurrent)).toBe(true);
 disconnected=false;await page.evaluate(()=>localStorage.removeItem('scriptforge-test-offline'));
 await page.reload();await expect(page.locator('#pages')).toContainText('offline');await expect(page.locator('.forge-sync-status')).toHaveAttribute('data-state','Synced',{timeout:15000});
});

test('legacy imported projects migrate automatically into one library, with canonical Unicode Fountain across two independent devices',async({page,browser})=>{
 const original=await page.evaluate(async()=>{
  const {parseFountain}=await import('/js/fountain.js'),{draftRecord}=await import('/js/session.js'),{libraryRepository}=await import('/js/managed-library.js');
  const text='👩🏽‍💻 👨‍👩‍👧‍👦 café e\u0301 “你好”—مرحبا ∑';
  const doc=parseFountain('Title: Unicode migration\nAuthor: Zoë\n\nINT. HOUSE - NIGHT\n\n'+(text+' ').repeat(5000)+'\n');doc.settings={sceneNumbers:true,boldSceneHeadings:true};
  const stored=await libraryRepository.put(draftRecord(doc));return {id:stored.id,text:doc.elements.find(e=>e.type==='action').text};
 });
 const owner=await register(page,'migrate');
 await expect(page.locator('.forge-cloud')).toHaveCount(0);await expect(page.locator('.script-card')).toHaveCount(1);
 await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:20000});
 const parent=await db.doc('projects/'+original.id).get();expect(parent.data().revision).toBe(1);
 const chunks=await db.collection('projects/'+original.id+'/content').orderBy('position').get();expect(JSON.parse(chunks.docs[0].data().text).format).toBe('scriptforge-fountain');
 expect(chunks.docs.slice(2).map(s=>s.data().text).join('')).toContain('👩🏽‍💻');
 const second=await browser.newContext();
 try{
  await second.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
  await second.addInitScript(ports=>{globalThis.scriptForgeEmulatorPorts=ports;},ports);
  const other=await second.newPage();await other.goto('http://127.0.0.1:4187/');
  await other.evaluate(async({email,password})=>{const {initializeAccount,account,refreshAccount}=await import('/js/forge-account.js');await initializeAccount();await account.api.sdk.signInWithEmailAndPassword(account.api.auth,email,password);await refreshAccount();const {prepareLibrary}=await import('/js/forge-library.js');await prepareLibrary();},{email:owner.email,password});
  await continueNotice(other);await refreshDevice(other);
  const copy=await other.evaluate(async id=>{const {unifiedRepository}=await import('/js/forge-library.js');return unifiedRepository.get(id);},original.id);
  expect(copy.recovery.document.elements.find(e=>e.type==='action').text).toBe(original.text);expect(copy.recovery.document.settings.sceneNumbers).toBe(true);
  await other.evaluate(async id=>{const {unifiedRepository}=await import('/js/forge-library.js'),{account}=await import('/js/forge-account.js');const record=await unifiedRepository.get(id);record.title='Renamed on second device';record.recovery.document.title=record.title;await unifiedRepository.put(record,record.revision);await account.sync.flush();},original.id);
  await page.evaluate(async()=>{const {synchronizeLibrary}=await import('/js/forge-library.js');await synchronizeLibrary({force:true});});
  await expect(page.locator('.card-title')).toHaveText('Renamed on second device');await expect(page.locator('.script-card')).toHaveCount(1);
 }finally{await second.close();}
 await page.reload();await expect(page.locator('.script-card')).toHaveCount(1);
});

test('100, 200 and 300 measured screenplay pages save through the actual chunk rules with bounded UTF-8 snapshots',async({page})=>{
 await register(page,'longscript');
 const sizes=await page.evaluate(async()=>{
  const {parseFountain}=await import('/js/fountain.js'),{createMeasurer,layoutUnits,paginate}=await import('/js/pagination.js'),{projectSnapshot,byteSize,encodeProject,decodeProject}=await import('/js/cloud-fountain.js'),{account}=await import('/js/forge-account.js');
  const container=document.createElement('div');container.style.cssText='position:absolute;left:-10000px;top:0';document.body.append(container);const measure=createMeasurer(container),results=[];
  const scene='INT. HOUSE - NIGHT\n\n'+('She crosses the room. The window is open and the wind is blowing. '.repeat(7))+'\n\nSOPHIA\n'+('We should leave before the train arrives. '.repeat(8))+'\n\n'+('A distant bell rings. The room is quiet again. '.repeat(7))+'\n\n';
  for(const expected of [100,200,300]){
   const document=parseFountain(Array(expected).fill(scene).join('===\n\n'));
   const pages=paginate(layoutUnits(document,measure)).length,snapshot=projectSnapshot(document),chunks=encodeProject(document),id=crypto.randomUUID();
   await account.api.saveProject({uid:account.user.uid,id,title:expected+' pages',expectedRevision:0,chunks});
   const downloaded=await account.api.loadProject(account.user.uid,id),restored=decodeProject(downloaded.chunks);
   if(restored.elements.map(e=>e.text).join('\n')!==document.elements.map(e=>e.text).join('\n'))throw new Error('Cloud text changed.');
   results.push({expected,pages,fountainBytes:snapshot.fountainBytes,metadataBytes:snapshot.metadataBytes,snapshotBytes:snapshot.snapshotBytes,chunks:chunks.length,oldBytes:byteSize(JSON.stringify({format:'scriptforge-project',schema:1,document}))});
  }container.remove();return results;
 });
 console.log('SNAPSHOT_MEASUREMENTS '+JSON.stringify(sizes));
 for(const size of sizes){expect(size.pages).toBe(size.expected);expect(size.snapshotBytes).toBeLessThan(750000);expect(size.chunks).toBeLessThanOrEqual(8);expect(size.snapshotBytes).toBeLessThan(size.oldBytes);}
});

test('turning automatic sync off preserves copies and enabling it in a local editor mirrors subsequent edits without changing local history',async({page})=>{
 await register(page,'settings');await page.evaluate(async()=>{const {setAutomaticSync}=await import('/js/forge-account.js');await setAutomaticSync(false);});
 await page.getByRole('button',{name:'＋ New Screenplay',exact:true}).click();await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.locator('[data-type=action]').last().click();await page.keyboard.type('local before enabling');
 await expect(page.locator('.forge-sync-icon')).toHaveCount(0);
 const id=await page.evaluate(()=>window.scriptForge.getDocument().id);
 await page.evaluate(async()=>{const {setAutomaticSync}=await import('/js/forge-account.js');await setAutomaticSync(true);});
 await page.locator('[data-type=action]').last().click();await page.keyboard.press('End');await page.keyboard.type(' and mirrored after enabling 👩🏽‍💻');
 await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:15000});
 const remote=await page.evaluate(async id=>{const {account}=await import('/js/forge-account.js'),{cloudStore,decodeProject}=await import('/js/forge-sync.js');const r=await cloudStore(account.user.uid).get(id),remote=await account.api.loadProject(account.user.uid,r.cloud.id);return decodeProject(remote.chunks).elements.find(e=>e.type==='action').text;},id);
 expect(remote).toBe('Local before enabling and mirrored after enabling 👩🏽‍💻');
 await page.keyboard.press('ControlOrMeta+z');await expect(page.locator('#pages')).not.toContainText('👩🏽‍💻');
});

test('a restart after a committed upload loses its acknowledgement recovers the same remote revision and project',async({page})=>{
 await register(page,'lostack');
 const id=await page.evaluate(async()=>{
  const {account}=await import('/js/forge-account.js'),{createDocument,createElement}=await import('/js/document.js'),{draftRecord}=await import('/js/session.js');
  const document=createDocument({title:'Lost acknowledgement',elements:[createElement('action','Recovered 👩🏽‍💻')]});
  const original=account.api.saveProject;account.api.saveProject=async data=>{await original(data);throw Object.assign(new Error('Response lost'),{code:'unavailable'});};
  const r=await account.sync.repository.put({...draftRecord(document),cloud:{id:document.id,ownerUid:account.user.uid,revision:0,chunks:[],pending:true}});await account.sync.flush();return r.id;
 });
 await page.reload();
 await expect(page.locator('.script-card')).toHaveCount(1);await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:10000});
 expect((await db.doc('projects/'+id).get()).data().revision).toBe(1);
});

test('unified-library rename and deletion retain account-scoped recovery and readable owner tombstones',async({page})=>{
 const owner=await register(page,'manage');await page.getByRole('button',{name:'＋ New Screenplay',exact:true}).click();await expect(page.locator('#pages')).toHaveAttribute('contenteditable','true');
 await page.locator('[data-type=action]').last().click();await page.keyboard.type('Keep this recovered draft.');await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:15000});
 const id=await page.evaluate(()=>window.scriptForge.getDocument().id);await page.screenshot({path:'/tmp/scriptforge-201-editor.png'});
 await page.locator('#home').click();await expect(page.locator('.script-card')).toHaveCount(1);await page.locator('.card-menu summary').click();await page.getByRole('button',{name:'Rename',exact:true}).click();await page.getByLabel('Screenplay title',{exact:true}).fill('Unified library renamed');await page.getByRole('dialog',{name:'Rename screenplay',exact:true}).getByRole('button',{name:'Rename',exact:true}).click();
 await expect(page.locator('.card-title')).toHaveText('Unified library renamed');await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:15000});await page.screenshot({path:'/tmp/scriptforge-201-library.png'});
 await page.locator('.card-menu summary').click();await page.locator('.delete-script').click();await expect(page.locator('#delete-script-description')).toContainText('all devices');await page.locator('#confirm-delete-script').click();await expect(page.locator('.script-card')).toHaveCount(0);
 await expect.poll(async()=>(await db.doc('projects/'+id).get()).data()?.deletedAt!==undefined).toBe(true);
 const recovery=await page.evaluate(async({uid,id})=>{const {BackupService,IndexedDBBackupStore}=await import('/js/backups.js'),{account}=await import('/js/forge-account.js');const backups=await new BackupService(new IndexedDBBackupStore(undefined,'scriptforge-backups:emulator:'+uid)).list(id);const tombstone=await account.api.get('projects/'+id);return {backups:backups.length,tombstone};},{uid:owner.uid,id});
 expect(recovery.backups).toBeGreaterThan(0);expect(recovery.tombstone.ownerUid).toBe(owner.uid);expect(recovery.tombstone.deletedAt).toBeTruthy();expect(recovery.tombstone.title).toBe('Unified library renamed');
});

async function secondDevice(browser,owner){
 const context=await browser.newContext();
 await context.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 await context.addInitScript(ports=>{globalThis.scriptForgeEmulatorPorts=ports;},ports);
 const page=await context.newPage();await page.goto('http://127.0.0.1:4187/');
 await page.evaluate(async({email,password})=>{const {initializeAccount,account,refreshAccount}=await import('/js/forge-account.js');await initializeAccount();await account.api.sdk.signInWithEmailAndPassword(account.api.auth,email,password);await refreshAccount();},{email:owner.email,password});
 return {context,page};
}
async function continueNotice(page){
 const notice=page.getByRole('dialog',{name:'Automatic Cloud Sync',exact:true});
 await expect(notice).toBeVisible();await notice.getByRole('button',{name:'Continue',exact:true}).click();
 await expect.poll(()=>page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');return account.autoSync;})).toBe(true);
}
async function seedLocal(page,title='Legacy screenplay'){
 return page.evaluate(async title=>{const {createDocument,createElement}=await import('/js/document.js'),{draftRecord}=await import('/js/session.js'),{libraryRepository}=await import('/js/managed-library.js');const doc=createDocument({title,elements:[createElement('action','Existing café 👩🏽‍💻 你好 — untouched.')]});await libraryRepository.put(draftRecord(doc));return doc.id;},title);
}
async function refreshDevice(page){
 await page.evaluate(async()=>{const {refreshAutomaticSync}=await import('/js/forge-account.js');await refreshAutomaticSync();const {synchronizeLibrary}=await import('/js/forge-library.js');await synchronizeLibrary({force:true});});
}

test('new-account upload notice gates all automatic migration and scoped sync ignores the other-app shared flag',async({page})=>{
 const id=await seedLocal(page),owner=await register(page,'notice',false);
 await expect(page.getByRole('dialog',{name:'Automatic Cloud Sync',exact:true})).toContainText('existing local screenplays');
 const before=await page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');await account.sync.flush();return account.autoSync;});
 expect(before).toBe(false);expect((await db.doc('projects/'+id).get()).exists).toBe(false);
 const initial=(await db.doc('users/'+owner.uid).get()).data();expect(initial.settings.cloudSyncEnabled).toBe(false);expect(initial.settings.scriptForgeSync).toEqual({enabled:true,version:1});
 await continueNotice(page);await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:15000});
 const saved=(await db.doc('users/'+owner.uid).get()).data();expect(saved.settings.cloudSyncEnabled).toBe(false);expect((await db.doc('projects/'+id).get()).exists).toBe(true);
});

test('legacy accounts require an explicit first-wins choice and scoped preferences refresh across devices without altering shared settings',async({page,browser})=>{
 const id=await seedLocal(page),owner=await register(page,'choice',false);
 await db.doc('users/'+owner.uid).update({'settings.scriptForgeSync':FieldValue.delete(),'settings.cloudSyncEnabled':true});
 await page.evaluate(async()=>{const {cloudStore}=await import('/js/forge-sync.js'),{account,refreshAutomaticSync}=await import('/js/forge-account.js');await cloudStore(account.user.uid).setPreference('automatic-sync',true);await cloudStore(account.user.uid).setPreference('automatic-sync-notice',true);await refreshAutomaticSync();});
 const choice=page.getByRole('dialog',{name:'Choose Automatic Cloud Sync',exact:true});await expect(choice).toBeVisible();
 expect((await db.doc('projects/'+id).get()).exists).toBe(false);expect((await db.doc('users/'+owner.uid).get()).get('settings.scriptForgeSync')).toBeUndefined();
 const other=await secondDevice(browser,owner);
 try{
  const remoteChoice=other.page.getByRole('dialog',{name:'Choose Automatic Cloud Sync',exact:true});await expect(remoteChoice).toBeVisible();await remoteChoice.getByRole('button',{name:'Keep local only',exact:true}).click();
  // The first page's stale Enable choice must honor the already-saved opt-out.
  await choice.getByRole('button',{name:'Enable automatic sync',exact:true}).click();
  await expect.poll(()=>page.evaluate(async()=>{const {account}=await import('/js/forge-account.js');return account.syncPreference;})).toEqual({enabled:false,version:1});
  expect((await db.doc('projects/'+id).get()).exists).toBe(false);
  await page.locator('.forge-account summary').click();await page.getByRole('button',{name:'Account settings',exact:true}).click();
  await page.getByLabel('Automatic Cloud Sync',{exact:true}).check();await page.getByRole('dialog',{name:'Account settings',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:15000});
  await refreshDevice(other.page);if(await other.page.getByRole('dialog',{name:'Automatic Cloud Sync',exact:true}).count()){await continueNotice(other.page);await refreshDevice(other.page);}await expect(other.page.locator('.script-card')).toHaveCount(1);
  expect((await db.doc('users/'+owner.uid).get()).get('settings.cloudSyncEnabled')).toBe(true);
  await other.context.setOffline(true);
  await other.page.evaluate(async id=>{const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js');const r=await cloudStore(account.user.uid).get(id);r.recovery.document.elements[0].text+=' Pending offline';await account.sync.repository.put(r,r.revision);await account.sync.flush();},id);
  await page.evaluate(async()=>{const {setAutomaticSync}=await import('/js/forge-account.js');await setAutomaticSync(false);});
  await other.context.setOffline(false);await refreshDevice(other.page);
  const state=await other.page.evaluate(async id=>{const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js');await account.sync.flush();return {enabled:account.autoSync,record:await cloudStore(account.user.uid).get(id)};},id);
  expect(state.enabled).toBe(false);expect(state.record.cloud.pending).toBe(true);expect(state.record.recovery.document.elements[0].text).toContain('Pending offline');expect((await db.doc('projects/'+id).get()).get('revision')).toBe(1);
 }finally{await other.context.close();}
});

test('cross-device deletion archives clean copies and retains offline edits as a persistent recoverable conflict',async({page,browser})=>{
 const owner=await register(page,'deletion'),ids=await page.evaluate(async()=>{
  const {account}=await import('/js/forge-account.js'),{createDocument,createElement}=await import('/js/document.js'),{draftRecord}=await import('/js/session.js');const ids=[];
  for(const title of ['Clean copy','Offline copy']){const document=createDocument({title,elements:[createElement('action','Original 👩🏽‍💻')]});await account.sync.repository.put({...draftRecord(document),cloud:{id:document.id,ownerUid:account.user.uid,revision:0,chunks:[],pending:true}});ids.push(document.id);}await account.sync.flush();return ids;
 });
 const other=await secondDevice(browser,owner);
 try{
  await continueNotice(other.page);await refreshDevice(other.page);await expect(other.page.locator('.script-card')).toHaveCount(2);
  await other.context.setOffline(true);await other.page.evaluate(async id=>{const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js');const r=await cloudStore(account.user.uid).get(id);r.recovery.document.elements[0].text='Offline edits café 👩🏽‍💻 你好';await account.sync.repository.put(r,r.revision);await account.sync.flush();},ids[1]);
  await page.evaluate(async ids=>{const {account}=await import('/js/forge-account.js');for(const id of ids)await account.api.call('deleteProject',{projectId:id,expectedRevision:1});},ids);
  await other.context.setOffline(false);await refreshDevice(other.page);
  await expect(other.page.locator('.script-card')).toHaveCount(1);await expect(other.page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Conflict detected');
  const results=await other.page.evaluate(async ids=>{const {account}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js');const store=cloudStore(account.user.uid);return {clean:await store.get(ids[0]),pending:await store.get(ids[1])};},ids);
  expect(results.clean.deletedAt).toBeTruthy();expect(results.pending.deletedAt).toBeFalsy();expect(results.pending.recovery.document.elements[0].text).toBe('Offline edits café 👩🏽‍💻 你好');expect(results.pending.cloud.pending).toBe(true);
  await other.page.reload();await expect(other.page.locator('.script-card')).toHaveCount(1);await expect(other.page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Conflict detected');
  expect((await db.doc('projects/'+ids[1]).get()).get('revision')).toBe(2);
 }finally{await other.context.close();}
});

test('known legacy deletion markers are checked safely without inferring deletion from a missing listing',async({page})=>{
 const owner=await register(page,'oldmarker'),id=await seedLocal(page,'Old marker');await refreshDevice(page);await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:15000});
 await db.doc('projects/'+id).set({deletedByUid:owner.uid,deletedAt:FieldValue.serverTimestamp()});
 await page.evaluate(async()=>{const {cloudStore}=await import('/js/forge-sync.js'),{account}=await import('/js/forge-account.js');await cloudStore(account.user.uid).setPreference('legacy-tombstones-v1',{});});
 await refreshDevice(page);await expect(page.locator('.script-card')).toHaveCount(0);
});

test('unavailable settings never use cached consent, and a legacy opt-in resumes only after a fresh explicit choice',async({page})=>{
 const id=await seedLocal(page,'Awaiting explicit choice'),owner=await register(page,'unavailable',false);
 await db.doc('users/'+owner.uid).update({'settings.scriptForgeSync':FieldValue.delete()});
 const paused=await page.evaluate(async()=>{
  const {account,refreshAutomaticSync}=await import('/js/forge-account.js'),{cloudStore}=await import('/js/forge-sync.js');const store=cloudStore(account.user.uid);
  await store.setPreference('scriptforge-sync-preference-v1',{enabled:true,version:1});await store.setPreference('scriptforge-sync-notice-v1',true);
  const read=account.api.cloudSettings;account.api.cloudSettings=async()=>{throw Object.assign(new Error('Settings temporarily unavailable'),{code:'unavailable'});};
  await refreshAutomaticSync();await account.sync.flush();const state={autoSync:account.autoSync,choice:account.syncChoiceRequired,error:account.error?.message};account.api.cloudSettings=read;return state;
 });
 expect(paused).toEqual({autoSync:false,choice:false,error:'Settings temporarily unavailable'});expect((await db.doc('projects/'+id).get()).exists).toBe(false);
 await refreshDevice(page);const choice=page.getByRole('dialog',{name:'Choose Automatic Cloud Sync',exact:true});await expect(choice).toBeVisible();
 await choice.getByRole('button',{name:'Enable automatic sync',exact:true}).click();
 await expect(page.locator('.forge-sync-icon')).toHaveAttribute('data-state','Synced',{timeout:15000});
 expect((await db.doc('users/'+owner.uid).get()).get('settings.scriptForgeSync')).toEqual({enabled:true,version:1});expect((await db.doc('users/'+owner.uid).get()).get('settings.cloudSyncEnabled')).toBe(false);
});
