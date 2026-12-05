import test from 'node:test';
import assert from 'node:assert/strict';
import {releasePlan,releaseWorkflowArgs} from '../scripts/release.mjs';
const draft={id:21,name:'ScriptForge v2.0.1',tag_name:'v2.0.1',draft:true,prerelease:false,target_commitish:'d'.repeat(40)};
const options={version:'2.0.1',releases:[draft],tagExists:false,runs:[{status:'completed'}]};
test('Custom 2.0.1 retries its unpublished draft and dispatches the corrected exact commit',()=>{
 const plan=releasePlan(options),commit='a'.repeat(40);
 assert.deepEqual(plan,{refreshDraft:true,draftId:21});
 const args=releaseWorkflowArgs({version:'2.0.1',commit,refreshDraft:plan.refreshDraft});
 assert.deepEqual(args,['workflow','run','release.yml','--repo','wdk08/ScriptForge','--ref','main','-f','version=2.0.1','-f','commit='+commit,'-f','license_reviewed=true','-f','publish=true','-f','refresh_draft=true','-f','confirmation=ScriptForge v2.0.1']);
 assert.ok(!args.includes('commit='+draft.target_commitish));
});
test('new versions keep ordinary draft creation and unrelated releases do not match',()=>{
 const plan=releasePlan({...options,version:'2.0.2'});assert.deepEqual(plan,{refreshDraft:false,draftId:null});
 assert.ok(releaseWorkflowArgs({version:'2.0.2',commit:'b'.repeat(40),refreshDraft:plan.refreshDraft}).includes('refresh_draft=false'));
});
test('published, prerelease, ambiguous drafts and existing local or remote tags cannot be retried',()=>{
 for(const release of [{...draft,draft:false},{...draft,prerelease:true}])assert.throws(()=>releasePlan({...options,releases:[release]}),/cannot be refreshed/);
 assert.throws(()=>releasePlan({...options,tagExists:true}),/Refusing to retarget/);
 assert.throws(()=>releasePlan({...options,releases:[draft,{...draft,id:22}]}),/Ambiguous/);
});
test('GitHub untagged placeholders use the same draft identity as the release workflow',()=>{
 assert.deepEqual(releasePlan({...options,releases:[{...draft,tag_name:'untagged-placeholder'}]}),{refreshDraft:true,draftId:21});
});
test('queued, running and waiting releases block retries; completed failures permit them',()=>{
 for(const status of ['queued','in_progress','waiting','pending','requested'])assert.throws(()=>releasePlan({...options,runs:[{status}]}),/still active/);
 assert.equal(releasePlan({...options,runs:[{status:'completed',conclusion:'failure'}]}).refreshDraft,true);
});
test('invalid dispatch data fails before any external command is executed',()=>{
 assert.throws(()=>releaseWorkflowArgs({version:'2.0.1',commit:'main',refreshDraft:true}),/Invalid release dispatch/);
 assert.throws(()=>releaseWorkflowArgs({version:'2.0.1',commit:'a'.repeat(40),refreshDraft:'true'}),/Invalid release dispatch/);
});
