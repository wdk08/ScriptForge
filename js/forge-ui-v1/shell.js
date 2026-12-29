import { badgeInfo, icon } from './icons.js';

function create(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
export function identity(summary, content, account) {
  const { user, profile, api } = account;
  const name = profile?.displayName || user?.displayName || user?.email || 'Account';
  summary.setAttribute('aria-label', user ? 'Account menu · '+name : 'Sign in');
  content.replaceChildren();
  summary.replaceChildren();
  if (!user) { summary.textContent = 'Sign in'; return; }
  const initials = name.trim().split(/\s+/).slice(0,2).map(word => Array.from(word)[0]).join('').toUpperCase();
  const slot = create('span', initials || '?', 'forge-avatar');
  slot.setAttribute('aria-hidden','true');
  summary.append(slot);
  if (!profile) return;
  const row = create('div',null,'forge-identity');
  row.append(create('strong',name));
  const ids = new Set(Array.isArray(profile.badges) ? profile.badges : []);
  if (profile.official === true) ids.add('official');
  for (const [id,[label,color,glyph,description]] of Object.entries(badgeInfo)) {
    if (!ids.has(id)) continue;
    const badge = create('span',null,'forge-badge');
    badge.title = label+' · '+description;
    badge.setAttribute('role','img');
    badge.setAttribute('aria-label',label+' badge. '+description);
    badge.style.color = color;
    badge.append(icon(glyph,17));
    row.append(badge);
  }
  content.append(row,create('span','@'+profile.username));
  if (profile.pictureFileId) void api.managed(profile.pictureFileId).then(blob => {
    if (slot.parentNode !== summary || account.user?.uid !== user.uid) return;
    const image = new Image(36,36), url = URL.createObjectURL(blob);
    image.alt = '';
    image.onload = () => {
      URL.revokeObjectURL(url);
      if (slot.parentNode === summary && account.user?.uid === user.uid) slot.replaceChildren(image);
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
  }).catch(()=>{}); // Initials stay visible offline.
}

export function confirmSignOut(dialog) {
  return new Promise(resolve => {
    const modal = dialog('Sign out?');
    const cancel = modal.element.lastElementChild;
    cancel.textContent = 'Cancel';
    const confirm = create('button','Sign out','forge-destructive');
    confirm.onclick = () => modal.element.close('confirm');
    modal.body.append(create('p','Pending changes stay on this device for this account. Sign back in to resume synchronization.'),confirm);
    modal.element.addEventListener('close',()=>resolve(modal.element.returnValue === 'confirm'),{once:true});
    cancel.focus();
  });
}

export function setupShell({ name, version, accountSettings }) {
  const refreshCloud = () => document.querySelectorAll('.forge-sync-icon').forEach(el=>el.refreshCloud?.());
  window.addEventListener('online',refreshCloud);
  window.addEventListener('offline',refreshCloud);
  const selector = '.forge-account, .export-menu, .card-menu';
  const opened = () => [...document.querySelectorAll('details[open]')].filter(el => el.matches(selector));
  const close = (menu, focus) => {
    menu.open = false;
    if (focus && !document.querySelector('dialog[open]')) menu.querySelector('summary')?.focus();
  };
  document.addEventListener('pointerdown',e=>opened().forEach(m=>{ if (!m.contains(e.target)) close(m,false); }));
  document.addEventListener('click',e=>{
    if (e.target.closest('button,a')) opened().forEach(m=>{ if (m.contains(e.target)) close(m,true); });
  },true);
  document.addEventListener('toggle',e=>{
    if (e.target.open && e.target.matches(selector)) opened().forEach(m=>{ if (m!==e.target) close(m,false); });
  },true);
  const settings = document.querySelector('#settings-dialog,#screenplay-settings-dialog');
  document.addEventListener('keydown',e=>{
    if (document.querySelector('dialog[open]') || e.isComposing) return;
    if (e.key === 'Escape' && opened().length) {
      e.preventDefault(); e.stopPropagation(); opened().forEach(m=>close(m,true));
    }
    if (settings && (e.metaKey || e.ctrlKey) && e.key === ',' && window.__TAURI__) {
      e.preventDefault(); document.querySelector('#settings,#screenplay-settings')?.click();
    }
  },true);
  if (!settings) return;
  const nav = create('nav',null,'forge-settings-nav');
  nav.setAttribute('aria-label','Settings sections');
  const title = settings.querySelector('h1');
  if (!title) return;
  title.after(nav);
  const jump = (label, action) => {
    const button = create('button',label,'quiet-button');
    button.type = 'button';
    button.onclick = action;
    nav.append(button);
  };
  const sections = [...settings.querySelectorAll('section')];
  function go(label, target) {
    if (target) jump(label,()=>{ if (!target.matches('input,button,select')) target.tabIndex = -1; target.focus(); target.scrollIntoView({block:'nearest'}); });
  }
  go('General',title);
  go('Appearance',settings.querySelector('.appearance-options'));
  go('Editing',sections.find(s=>/Writing|layout|Editing/.test(s.querySelector('h2')?.textContent)));
  go('Saving & Backups',settings.querySelector('#backup-fields,#backups-enabled,#setting-autosave'));
  jump('Account & Cloud',()=>{settings.close(); accountSettings();});
  const help = document.getElementById('help');
  if (help) jump('Keyboard Shortcuts',()=>{settings.close(); help.click();});
  const about = create('section',null,'settings-section forge-about');
  about.append(create('h2','About & Updates'),create('p',name+' · Version '+version));
  const check = document.getElementById('check-updates') || create('button','Check for Updates','quiet-button');
  if (!check.id) { check.id = 'check-updates'; check.hidden = true; }
  check.type = 'button';
  about.append(check);
  const actions = settings.querySelector('.dialog-actions');
  if (actions) actions.before(about); else settings.append(about);
  go('About & Updates',about);
  nav.after(create('p','Appearance and account options apply to this app. Document formatting stays with the project.','forge-scope'));
}

const marks = {
  Synced:'m9 16 2 2 4-5', Pending:'M12 20v-8m-3 3 3-3 3 3', Paused:'M10 13v6m4-6v6',
  Offline:'M4 4l16 16', 'Sync failed':'M12 12v4m0 2v1', 'Conflict detected':'M9 19l6-6m-6 0 6 6',
  Incompatible:'M9 13h6v6H9z', Syncing:'M9 15a3 3 0 1 1 3 4'
};
export function cloudState(status,error,dirty,offline) {
  if (status === 'Paused') return status;
  if (error?.code === 'incompatible') return 'Incompatible';
  if (status === 'Conflict detected' || ['conflict','functions/aborted'].includes(error?.code)) return 'Conflict detected';
  if (offline || status === 'Offline') return 'Offline';
  if (error && status !== 'Syncing') return 'Sync failed';
  return dirty && status === 'Synced' ? 'Pending' : status;
}
export function paintCloud(button,status,error) {
  const state = cloudState(status,error,button.localDirty,navigator.onLine === false);
  button.dataset.state = state;
  button.title = state+(error?.message ? ' — '+error.message : '');
  button.setAttribute('aria-label','Cloud synchronization: '+button.title);
  const svg = icon('cloud',20);
  svg.firstChild.setAttribute('d','M6 18a4 4 0 0 1-1-7.9A7 7 0 0 1 18.6 8a5 5 0 0 1-.6 10 '+(marks[state] || marks.Pending));
  button.replaceChildren(svg);
}
