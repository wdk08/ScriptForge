import {desktopInvoke} from './desktop.js';
import {flushPreferences} from './storage.js';
import { mountUpdates, once } from './forge-ui-v1/updates.js';
export { UpdateController } from './forge-ui-v1/updates.js';

export function setupUpdates(environment = window) {
  if (!desktopInvoke(environment) || !environment.__TAURI__?.event?.listen) return Promise.resolve();
  return once(environment, () => initializeUpdates(environment));
}
async function initializeUpdates(environment){
  const invoke=desktopInvoke(environment);if(!invoke||!environment.__TAURI__?.event?.listen)return;
  const document=environment.document,link=document.createElement('link');link.rel='stylesheet';link.href='./css/updates.css';document.head.append(link);
  const about=document.createElement('dialog');about.id='about-scriptforge';about.className='sf-update-dialog';
  about.innerHTML='<img src="./scriptForgeLogo.png" alt="" width="64" height="64"><h1>ScriptForge</h1><p class="sf-about-version"></p><div class="dialog-actions"><button data-about-check class="primary-button">Check for Updates</button><button data-about-close>Close</button></div>';
  const legal=document.createElement('details');legal.innerHTML='<summary>License and source code</summary><p>Copyright © 2026 wdk08. ScriptForge is free software under GPLv3, without warranty. Third-party components retain their own licenses.</p><p>Corresponding source is provided beside each official installer on GitHub Releases.</p><button data-read-licenses>Read licenses and source instructions</button>';
  about.insertBefore(legal,about.querySelector('.dialog-actions'));
  const licenses=document.createElement('dialog');licenses.id='scriptforge-licenses';licenses.className='sf-update-dialog';licenses.innerHTML='<h1>Licenses and Source</h1><pre style="max-height:60vh;overflow:auto;white-space:pre-wrap"></pre><div class="dialog-actions"><button>Close</button></div>';
  licenses.querySelector('button').onclick=()=>licenses.close();
  legal.querySelector('button').onclick=async()=>{licenses.querySelector('pre').textContent='Loading notices…';licenses.showModal();try{const files=['COPYRIGHT','SOURCE_CODE.md','THIRD_PARTY_NOTICES.md','LICENSE'];const texts=await Promise.all(files.map(async file=>{const response=await environment.fetch(`./${file}`);if(!response.ok)throw new Error('Notice unavailable');return `${file}\n\n${await response.text()}`;}));licenses.querySelector('pre').textContent=texts.join('\n\n────────\n\n');}catch{licenses.querySelector('pre').textContent='Could not load local notices. The license and corresponding-source instructions are also included in the release source package.';}};
  about.querySelector('[data-about-close]').onclick = () => about.close();
  document.body.append(about, licenses);
  const controller = await mountUpdates(environment, {
    name: 'ScriptForge', logo: about.querySelector('img').src, invoke, about,
    prepare: async () => {
      await flushPreferences();
      return environment.scriptForgePrepareUpdate();
    }
  });
  about.querySelector('.sf-about-version').textContent = 'Version ' + controller.version;
  if (environment.scriptForgeDev) {
    about.querySelector('h1').textContent = 'ScriptForge Dev';
    about.querySelector('[data-about-check]').disabled = true;
  }
  return controller;
}
