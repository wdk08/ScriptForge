export const phoneEditor=()=>matchMedia('(max-width:720px) and (pointer:coarse)').matches;
export function setupMobileEditor({root,getSelection,restore}){
 const button=document.createElement('button');button.id='dismiss-keyboard';button.type='button';button.textContent='Dismiss keyboard';button.hidden=true;
 button.onclick=()=>{const active=document.activeElement;if(active instanceof HTMLElement)active.blur();};document.querySelector('.editing-bar').append(button);
 let scheduled=false;
 function resize(){
  const phone=phoneEditor(),vv=window.visualViewport;document.body.classList.toggle('phone-editor',phone);
  button.hidden=!phone||!root.contains(document.activeElement);
  if(!phone){document.documentElement.style.removeProperty('--editor-visible-height');document.documentElement.style.removeProperty('--editor-visible-top');return;}
  if(vv&&Math.abs(vv.scale-1)>.02)return; // Keep intentional pinch zoom browser-owned.
  document.documentElement.style.setProperty('--editor-visible-height',(vv?.height??innerHeight)+'px');
  document.documentElement.style.setProperty('--editor-visible-top',(vv?.offsetTop??0)+'px');
  if(!scheduled&&root.contains(document.activeElement)){scheduled=true;requestAnimationFrame(()=>{scheduled=false;if(root.contains(document.activeElement))restore(getSelection(),{scroll:true});});}
 }
 window.visualViewport?.addEventListener('resize',resize);window.visualViewport?.addEventListener('scroll',resize);window.addEventListener('resize',resize);
 root.addEventListener('focusin',resize);root.addEventListener('focusout',()=>setTimeout(resize,0));resize();
}
