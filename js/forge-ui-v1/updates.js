const instances = new WeakMap();
export function once(environment, setup) {
  if (!instances.has(environment)) {
    instances.set(environment, Promise.resolve().then(setup).catch(error => {
      instances.delete(environment);
      throw error;
    }));
  }
  return instances.get(environment);
}

export class UpdateController {
  constructor({invoke, prepare, changed = () => {}}) {
    Object.assign(this, {invoke, prepare, changed, phase:'idle', busy:false, error:'', update:null});
  }
  notify() { this.changed(this); }
  async initialize() {
    const info = await this.invoke('desktop_app_info');
    Object.assign(this, {version:info.version, platform:info.platform, configured:info.updatesConfigured});
  }
  async check(automatic = false) {
    if (this.busy || this.cancelled) return;
    this.automatic = automatic;
    this.busy = true;
    this.error = '';
    this.phase = 'checking';
    if (!automatic) this.notify();
    try {
      if (!this.configured) throw Error('Updates require an installed distribution.');
      const result = await this.invoke('desktop_update_check', {automatic});
      this.retryOnline = false;
      this.update = result.update;
      this.phase = result.skipped ? 'idle' : this.update?.phase ?? (this.update ? 'available' : this.automatic ? 'idle' : 'current');
    } catch (error) {
      this.retryOnline = this.automatic && this.configured;
      this.phase = this.automatic ? 'idle' : 'error';
      if (!this.automatic) this.fail(error, 'Could not check for updates. Check your connection and retry.');
    } finally { this.busy = false; this.notify(); }
  }
  fail(error, fallback) {
    this.detail = String(error?.message ?? error);
    this.error = /signature|signed version|verification/i.test(this.detail) ? 'Verification failed. Nothing was installed.'
      : /disk|space|storage|permission denied/i.test(this.detail) ? 'Storage unavailable. Check free space and permissions.'
      : /network|timeout|connect|offline/i.test(this.detail) ? 'Network unavailable. Check your connection and retry.' : fallback;
  }
  async download() {
    if (this.busy || this.cancelled || this.phase !== 'available') return;
    Object.assign(this, {busy:true, error:'', phase:'downloading', downloaded:0, total:null});
    this.notify();
    try { await this.invoke('desktop_update_download'); this.phase = 'downloaded'; }
    catch (error) { this.phase = 'available'; this.fail(error, 'Download failed. Nothing was installed.'); }
    finally { this.busy = false; this.notify(); }
  }
  progress({downloaded,total}) {
    if (this.phase !== 'downloading') return;
    this.downloaded = downloaded;
    this.total = Number.isFinite(total) && total > 0 ? total : null;
    this.notify();
  }
  install() { return this.apply(false); }
  restart() { return this.apply(true); }
  async apply(restart) {
    const ready = restart ? 'installed' : 'downloaded';
    if (this.busy || this.cancelled || this.phase !== ready) return;
    Object.assign(this,{busy:true, error:'', automatic:false, phase:'saving'});
    this.notify();
    let unlock;
    try {
      unlock = await this.prepare();
      if (this.cancelled) throw Error('Window changed during preparation.');
      this.phase = restart ? 'restarting' : 'installing';
      this.notify();
      await this.invoke(restart ? 'desktop_update_restart' : 'desktop_update_install');
      if (!restart) this.phase = 'installed';
    } catch (error) {
      this.fail(error, this.phase === 'saving' ? 'Could not verify your work. Save and retry.'
        : restart ? 'Restart failed. Your work remains open.' : 'Installation failed. Your work remains open.');
      this.phase = ready;
    } finally {
      if (this.phase !== 'restarting') { unlock?.(); this.busy = false; this.notify(); }
    }
  }
}

const size = n => n < 1024 ? n+' B' : n < 1048576 ? (n/1024).toFixed(1)+' KB' : (n/1048576).toFixed(1)+' MB';
export async function mountUpdates(env, {name, logo, invoke, about, prepare}) {
  const doc = env.document, key = name.toLowerCase();
  const dialog = doc.createElement('dialog'), prompt = doc.createElement('section');
  dialog.id = key+'-update';
  dialog.className = 'sf-update-dialog forge-update';
  dialog.setAttribute('aria-labelledby', 'update-heading');
  dialog.innerHTML = '<img alt="" width="48" height="48"><h1 id="update-heading"></h1><p data-summary></p><section data-notes><h2>What’s New</h2><pre></pre></section><progress aria-label="Update progress"></progress><p data-progress role="status"></p><p data-error role="alert"></p><details><summary>Technical details</summary><pre></pre></details><div class="dialog-actions"><button data-later>Later</button><button data-primary class="primary-button"></button></div>';
  dialog.querySelector('img').src = logo;
  prompt.className = 'forge-update-prompt';
  prompt.hidden = true;
  prompt.innerHTML = '<span role="status"></span><progress aria-label="Download progress"></progress><button>Later</button><button class="primary-button">View Update</button>';
  const find = s => dialog.querySelector(s), primary = find('[data-primary]'), later = find('[data-later]');
  const [defer, view] = prompt.querySelectorAll('button');
  let active = true, composing = false, releases = [], generation = 0, deferred;
  const storageKey = key+'-update-later';
  try { deferred = env.sessionStorage.getItem(storageKey); } catch {}
  doc.addEventListener('compositionstart', () => composing = true, true);
  doc.addEventListener('compositionend', () => composing = false, true);
  const controller = new UpdateController({invoke, changed:render, prepare:async () => {
    if (composing || !dialog.open || doc.querySelector('dialog[open]:not(#'+dialog.id+')'))
      throw Error('Finish editing and close other dialogs first.');
    // showModal makes the rest of the document inert throughout verification.
    env.forgeInstalling = true;
    try {
      const release = await prepare();
      return () => { env.forgeInstalling = false; release?.(); };
    } catch (error) { env.forgeInstalling = false; throw error; }
  }});
  await controller.initialize();
  const label = doc.querySelector('.forge-about p');
  if (label) label.textContent = name+' · Version '+controller.version;
  doc.body.append(prompt,dialog);
  const close = () => {
    if (controller.busy) return;
    if (controller.update && !controller.error) {
      deferred = controller.update.version;
      try { env.sessionStorage.setItem(storageKey,deferred); } catch {}
    }
    controller.userDownload = false;
    prompt.hidden = true;
    dialog.close();
  };
  defer.onclick = later.onclick = close;
  dialog.oncancel = event => { event.preventDefault(); close(); };
  view.onclick = () => { controller.automatic = false; render(controller); };
  function render(c) {
    if (!active || c.phase === 'idle') return;
    const p = c.phase, download = p === 'downloading', version = c.update?.version;
    const progress = c.total ? Math.floor(Math.min(100,100*c.downloaded/c.total))+'% · '+size(c.downloaded)+' / '+size(c.total) : size(c.downloaded || 0)+' downloaded';
    if (download || c.automatic || (!dialog.open && doc.querySelector('dialog[open]'))) {
      if (dialog.open) dialog.close();
      prompt.hidden = Boolean(c.automatic && deferred === version && !c.error && !c.userDownload);
      prompt.querySelector('span').textContent = name+' v'+version+(download ? ' · '+progress : c.error ? ' · '+c.error :
        p === 'downloaded' ? ' is ready to install.' : p === 'installed' ? ' is ready to restart.' : ' is available.');
      const bar = prompt.querySelector('progress');
      bar.hidden = !download;
      if (c.total) { bar.max = c.total; bar.value = c.downloaded; } else bar.removeAttribute('value');
      defer.hidden = view.hidden = download;
      return;
    }
    prompt.hidden = true;
    const titles = {checking:'Checking for Updates',current:'is up to date',available:'Update Available',downloaded:'Ready to Install',saving:'Saving Your Work',installing:'Installing Update',installed:'Restart Required',restarting:'Restarting',error:'Update Check Failed'};
    find('h1').textContent = name+' '+titles[p];
    find('[data-summary]').textContent = 'Installed v'+c.version+(version ? ' · Available v'+version : '');
    find('[data-notes]').hidden = !c.update?.notes;
    find('pre').textContent = c.update?.notes || '';
    find('progress').hidden = !c.busy;
    find('[data-progress]').textContent = p === 'downloaded' ? 'Download verified.'+(c.platform === 'windows' ? ' Installation will close '+name+' and launch the installer.' : '') : '';
    find('[data-error]').textContent = c.error;
    find('details').hidden = !c.error;
    find('details pre').textContent = c.error ? c.detail : '';
    const action = {available:['Update Now',()=>{ c.automatic = true; c.userDownload = true; return c.download(); }],downloaded:['Install Now',()=>c.install()],installed:['Restart Now',()=>c.restart()],error:['Retry',()=>c.check()]}[p];
    primary.hidden = !action;
    primary.textContent = c.error ? 'Retry' : action?.[0] || '';
    primary.onclick = action?.[1] || null;
    later.disabled = c.busy;
    later.textContent = p === 'installed' ? 'Restart Later' : ['current','error'].includes(p) ? 'Close' : 'Later';
    if (!dialog.open) dialog.showModal();
  }
  function check() {
    if (controller.busy) {
      if (controller.phase === 'checking') {
        about.close();
        controller.automatic = false;
        controller.notify();
      }
      return;
    }
    about.close();
    if (!doc.querySelector('dialog[open]')) void controller.check();
  }
  const button = doc.getElementById('check-updates');
  if (button) {
    button.hidden = false;
    button.onclick = () => { button.closest('dialog')?.close(); check(); };
  }
  const aboutButton = about.querySelector('[data-about-check]');
  if (aboutButton) aboutButton.onclick = check;
  async function attach() {
    const token = ++generation;
    const registered = [];
    try {
      registered.push(await env.__TAURI__.event.listen(key+'-help',({payload}) => {
        if (!active) return;
        if (payload === 'check') check();
        if (payload === 'about' && !doc.querySelector('dialog[open]')) about.showModal();
      }));
      registered.push(await env.__TAURI__.event.listen(key+'-update-progress',({payload}) => controller.progress(payload)));
      if (active && generation === token) { releases = registered; return; }
    } catch (error) { registered.forEach(fn=>fn()); throw error; }
    registered.forEach(fn=>fn());
  }
  await attach();
  env.addEventListener('pagehide', () => {
    active = false; controller.cancelled = true; generation++;
    releases.forEach(fn=>fn()); releases = [];
  });
  env.addEventListener('pageshow', event => {
    if (event.persisted) { active = true; controller.cancelled = false; void attach().then(()=>controller.check(true)); }
  });
  let retried = false;
  env.addEventListener('online', () => {
    if (active && controller.retryOnline && !retried) { retried = true; void controller.check(true); }
  });
  env.setTimeout(() => {
    if (!active || controller.busy || controller.phase !== 'idle') return;
    if (env.navigator?.onLine === false) controller.retryOnline = true;
    else void controller.check(true);
  },1000);
  return controller;
}
