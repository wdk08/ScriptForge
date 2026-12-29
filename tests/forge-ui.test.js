import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudState } from '../js/forge-ui-v1/shell.js';
import { verifyRecovery, signOutAccount } from '../js/forge-ui-v1/safety.js';
import { UpdateController, once } from '../js/forge-ui-v1/updates.js';
import { verify, newer } from '../scripts/stable-gate.mjs';

test('failed sign out leaves the current sync worker usable', async () => {
  let stops = 0;
  const account = {sync:{stop:()=>stops++}, api:{sdk:{signOut:async()=>{throw Error('offline');}}}};
  await assert.rejects(signOutAccount(account));
  assert.equal(stops,0);
  account.api.sdk.signOut = async()=>{};
  await signOutAccount(account);
  assert.equal(stops,1);
});
test('pending memory edits, pause, offline, incompatible and conflicts are distinct', () => {
  assert.equal(cloudState('Synced',null,true,false),'Pending');
  assert.equal(cloudState('Paused',null,true,true),'Paused');
  assert.equal(cloudState('Synced',null,false,true),'Offline');
  assert.equal(cloudState('Sync failed',{code:'incompatible'}),'Incompatible');
  assert.equal(cloudState('Sync failed',{code:'conflict'}),'Conflict detected');
});
test('recovery requires both latest revision and current content', () => {
  verifyRecovery({a:1,b:2},{b:2,a:1},2,2,false);
  for (const args of [[null,{},2,2,false],[{}, {},1,2,false],[{a:2},{a:1},2,2,false],[{}, {},2,2,true]])
    assert.throws(()=>verifyRecovery(...args));
});
test('only one initializer, no automatic install, fail closed and retry', async () => {
  const env = {};
  let runs = 0, safe = false, installs = 0;
  const init = () => once(env, async()=>++runs);
  await Promise.all([init(),init()]);
  assert.equal(runs,1);
  const controller = new UpdateController({
    invoke: async command => {
      if(command === 'desktop_app_info') return {updatesConfigured:true};
      if(command === 'desktop_update_check') return {update:{version:'1.2.3'}};
      if(command === 'desktop_update_install' && ++installs === 1) throw Error('installer error');
    },
    prepare:async()=>{ if(!safe) throw Error('storage error'); }
  });
  await controller.initialize();
  await controller.check(true);
  assert.equal(controller.phase,'available');
  await controller.download();
  assert.equal(controller.phase,'downloaded');
  await controller.install();
  assert.equal(installs,0);
  safe = true;
  await controller.install();
  assert.equal(controller.phase,'downloaded');
  await controller.install();
  assert.equal(controller.phase,'installed');
});
test('stable channel rejects rollback, mixed repositories, wrong architecture and incomplete metadata', () => {
  assert.ok(newer('2.10.0','v2.9.1'));
  assert.ok(!newer('2.1.0','v2.1.0') && !newer('1.0.0','v2.0.0'));
  const name = 'ScriptForge', version = '2.0.0';
  const manifest = {version,notes:'Fixture',pub_date:'2026-01-01T00:00:00Z',platforms:{}};
  for(const [platform,suffix] of [['darwin-aarch64','aarch64.app.tar.gz'],['darwin-x86_64','x64.app.tar.gz'],['windows-x86_64','x64-setup.exe']]) {
    manifest.platforms[platform] = {signature:Buffer.from('trusted comment: fixture\tversion:'+version).toString('base64'),
      url:'https://github.com/wdk08/'+name+'/releases/download/v'+version+'/'+name+'_'+version+'_'+suffix};
  }
  verify(manifest,name,version);
  for(const change of [p=>delete p['windows-x86_64'],p=>p['darwin-aarch64']=p['darwin-x86_64'],
    p=>p['windows-x86_64'].url=p['windows-x86_64'].url.replace('wdk08','other'),p=>p['darwin-aarch64'].signature='bad']) {
    const copy=structuredClone(manifest);
    change(copy.platforms);
    assert.throws(()=>verify(copy,name,version));
  }
});

test('offline startup stays quiet and failed package verification never enables install', async () => {
  let offline = true, verified = false;
  const calls = [];
  const controller = new UpdateController({invoke: async command => {
    calls.push(command);
    if (command === 'desktop_app_info') return {updatesConfigured:true};
    if (offline) throw Error('offline');
    if (command === 'desktop_update_check') return {update:{version:'2.1.0'}};
    if (!verified) throw Error('bad signature');
  }});
  await controller.initialize();
  await controller.check(true);
  assert.equal(controller.phase,'idle');
  assert.equal(controller.retryOnline,true);
  offline = false;
  await controller.check(true);
  assert.equal(controller.retryOnline,false);
  await controller.download();
  assert.match(controller.error,/Verification failed/);
  await controller.install();
  assert.equal(calls.includes('desktop_update_install'),false);
  verified = true;
  await controller.download();
  assert.equal(controller.phase,'downloaded');
});
