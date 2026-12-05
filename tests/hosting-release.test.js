import test from 'node:test';
import assert from 'node:assert/strict';
import {hostingReleaseCommit} from '../scripts/hosting-release.mjs';
const app='a'.repeat(40),tooling='b'.repeat(40);
const base={version:'2.0.1',release:{draft:false,prerelease:false,tag_name:'v2.0.1',target_commitish:app},tag:{type:'commit',sha:app},workflow:'Official release',workflowCommit:app};
test('normal release Hosting uses exactly the published and validated app commit',()=>{assert.equal(hostingReleaseCommit(base),app);assert.throws(()=>hostingReleaseCommit({...base,workflowCommit:tooling}),/mismatch/);});
test('recovery Hosting builds original application source instead of publication tooling',()=>{assert.equal(hostingReleaseCommit({...base,workflow:'Resume verified release publication',workflowCommit:tooling,isAncestor:true}),app);assert.throws(()=>hostingReleaseCommit({...base,workflow:'Resume verified release publication',workflowCommit:tooling}),/main history/);});
test('drafts, prereleases, wrong versions, wrong tags and unrelated workflows cannot deploy',()=>{
 for(const changes of [{release:{...base.release,draft:true}},{release:{...base.release,prerelease:true}},{version:'2.0.2'},{tag:{type:'commit',sha:tooling}},{tag:{type:'tag',sha:app}},{workflow:'Other workflow'}])assert.throws(()=>hostingReleaseCommit({...base,...changes}));
});
