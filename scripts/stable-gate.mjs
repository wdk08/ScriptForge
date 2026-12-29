import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const json = path => JSON.parse(readFileSync(path, 'utf8'));
const targets = {
  'darwin-aarch64': /_(aarch64|arm64)\.app\.tar\.gz$/,
  'darwin-x86_64': /_(x64|x86_64)\.app\.tar\.gz$/,
  'windows-x86_64': /_(x64|x86_64)-setup\.exe$/
};
export function newer(candidate, previous) {
  const parts = value => {
    assert.match(value, /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
    return value.replace(/^v/, '').split('.').map(BigInt);
  };
  const a = parts(candidate), b = parts(previous);
  const i = a.findIndex((v,index) => v !== b[index]);
  return i >= 0 && a[i] > b[i];
}
export function verify(manifest, name, version, assets = []) {
  assert.equal(manifest.version.replace(/^v/, ''), version);
  assert.equal(typeof manifest.notes, 'string');
  assert.ok(Number.isFinite(Date.parse(manifest.pub_date)));
  const repo = 'wdk08/'+name;
  const supported = Object.keys(targets).flatMap(t => [t,t+(t.startsWith('windows') ? '-nsis' : '-app')]);
  assert.ok(Object.keys(manifest.platforms).every(key=>supported.includes(key)), 'Unexpected platform or bundle');
  for (const [target, pattern] of Object.entries(targets)) {
    const item = manifest.platforms[target];
    assert.ok(item?.signature && item.url, 'Incomplete manifest: '+target);
    const signature = Buffer.from(item.signature, 'base64').toString();
    assert.ok(signature.split(/\r?\n/).find(line=>line.startsWith('trusted comment:'))?.split('\t').includes('version:'+version), 'Invalid signed version');
    const prefix = 'https://github.com/'+repo+'/releases/download/v'+version+'/';
    const file = item.url.startsWith(prefix) ? item.url.slice(prefix.length)
      : assets.find(a => item.url === 'https://api.github.com/repos/'+repo+'/releases/assets/'+a.id)?.name;
    assert.ok(file?.startsWith(name+'_'+version+'_') && /^[\w.-]+$/.test(file) && pattern.test(file), 'Wrong owner, version or architecture: '+target);
    const alias = manifest.platforms[target+(target.startsWith('windows') ? '-nsis' : '-app')];
    if (alias) assert.deepEqual(alias, item);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {productName:name, version, identifier, plugins} = json('src-tauri/tauri.conf.json');
  const repo = 'wdk08/'+name;
  assert.equal(process.env.GITHUB_REPOSITORY, repo);
  assert.ok(newer(version,'0.0.0'));
  assert.equal(identifier, 'com.'+name.toLowerCase()+'.desktop');
  assert.equal(plugins.updater.requireSignedVersion, true);
  assert.equal(json('package.json').version, version);
  assert.equal(json('package-lock.json').version, version);
  if (process.argv[2] === 'public') {
    const manifest = json('public-latest.json');
    verify(manifest,name,version,json('release-assets.json'));
    assert.deepEqual(manifest,json(process.argv[3]));
    for (const target of Object.keys(targets)) {
      const response = await fetch(manifest.platforms[target].url, {headers:{Range:'bytes=0-0',Accept:'application/octet-stream'},signal:AbortSignal.timeout(30000)});
      await response.body?.cancel();
      assert.ok([200,206].includes(response.status) && !/json|text\/html/.test(response.headers.get('content-type') || ''), 'Unavailable artifact: '+target);
    }
  } else {
    if (process.argv[2]) verify(json(process.argv[2]),name,version,json('release-assets.json'));
    const releases = JSON.parse(execFileSync('gh',['api','--paginate','--slurp','repos/'+repo+'/releases?per_page=100'],{encoding:'utf8',maxBuffer:32*1024*1024})).flat();
    for (const release of releases.filter(r=>!r.draft && !r.prerelease))
      assert.ok(newer(version,release.tag_name), 'Stable version must advance beyond '+release.tag_name);
  }
}
