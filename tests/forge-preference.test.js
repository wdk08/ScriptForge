import test from 'node:test';
import assert from 'node:assert/strict';
import {scriptForgePreference,automaticSyncState} from '../js/sync-preference.js';
test('only a valid app-scoped versioned preference resolves the sync choice',()=>{
 assert.equal(scriptForgePreference(undefined),null);
 assert.equal(scriptForgePreference(null),null);
 for(const value of [true,false,{enabled:true},{enabled:'true',version:1},{enabled:true,version:2}])assert.throws(()=>scriptForgePreference(value),/Update ScriptForge/);
 assert.deepEqual(scriptForgePreference({enabled:false,version:1}),{enabled:false,version:1});
});
test('unresolved legacy accounts remain paused regardless of previously seen notices',()=>{
 for(const noticeSeen of [false,true])assert.deepEqual(automaticSyncState(null,{noticeSeen}),{syncPreference:null,syncChoiceRequired:true,autoSyncNotice:false,autoSync:false});
 assert.equal(automaticSyncState(null,{known:false}).syncChoiceRequired,false);
});
test('resolved default-on needs a displayed notice before uploads; explicit opt-out never enables',()=>{
 const preference={enabled:true,version:1};assert.equal(automaticSyncState(preference).autoSync,false);assert.equal(automaticSyncState(preference).autoSyncNotice,true);
 assert.equal(automaticSyncState(preference,{noticeSeen:true}).autoSync,true);
 for(const noticeSeen of [false,true]){const state=automaticSyncState({enabled:false,version:1},{noticeSeen});assert.equal(state.autoSync,false);assert.equal(state.syncChoiceRequired,false);assert.equal(state.autoSyncNotice,false);}
});
