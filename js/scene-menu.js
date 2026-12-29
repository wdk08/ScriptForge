import {sceneFountain,sceneSelection} from './scenes.js';

export function setupSceneMenu({list,getDocument,apply,select,notify}){
 let menu,pressed,timer,suppressClick=0;
 const close=()=>{menu?.remove();menu=null;};
 const cancel=()=>{clearTimeout(timer);pressed=null;};
 function modal(title){const node=document.createElement('dialog');node.className='forge-dialog';node.setAttribute('aria-label',title);const heading=document.createElement('h1');heading.textContent=title;node.append(heading);document.body.append(node);node.addEventListener('close',()=>node.remove(),{once:true});return node;}
 const button=(text,callback)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=callback;return b;};
 function prompt(id,kind){
  const original=getDocument(),scenes=original.elements.filter(el=>el.type==='scene'),scene=scenes.find(el=>el.id===id);
  const titles={move:'Move Scene To…',heading:'Edit Scene Heading',delete:'Delete Scene'};const node=modal(titles[kind]);
  let input,position;
  if(kind==='move'){
   input=document.createElement('select');input.setAttribute('aria-label','Destination scene');
   for(const [i,other] of scenes.entries())if(other.id!==id){const o=document.createElement('option');o.value=other.id;o.textContent=`${i+1}. ${other.text}`;input.append(o);}
   position=document.createElement('select');position.setAttribute('aria-label','Placement');for(const where of ['before','after']){const o=document.createElement('option');o.value=where;o.textContent=where==='before'?'Before':'After';position.append(o);}node.append(input,position);
  }else if(kind==='heading'){input=document.createElement('input');input.value=scene.text;input.setAttribute('aria-label','Scene heading');node.append(input);}
  else {const p=document.createElement('p');p.textContent=`Delete “${scene.text}” and all its content? You can undo this.`;node.append(p);}
  const error=document.createElement('p');error.setAttribute('role','status');node.append(error,button('Cancel',()=>node.close()),button(kind==='delete'?'Delete Scene':kind==='move'?'Move Scene':'Save Heading',()=>{
   if(getDocument()!==original){error.textContent='The screenplay changed. Close this dialog and try again.';return;}
   const command={type:'scene',id,action:kind==='move'?'move':kind,...(kind==='move'?{target:input.value,position:position.value}:kind==='heading'?{text:input.value}:{})};
   if(kind==='heading'&&!input.value.trim()){error.textContent='Enter a scene heading.';return;}
   node.close();apply(command,{anchor:{id,offset:0},focus:{id,offset:0}});
  }));node.showModal();input?.focus();
 }
 function show(target,x,y){
  close();cancel();const id=target.dataset.sceneId,doc=getDocument(),scenes=doc.elements.filter(el=>el.type==='scene'),index=scenes.findIndex(el=>el.id===id);if(index<0)return;
  menu=document.createElement('div');menu.className='scene-context-menu export-options';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Scene actions');
  const add=(title,callback,disabled=false)=>{const b=button(title,async()=>{close();try{await callback();}catch(error){notify(error.message);}});b.setAttribute('role','menuitem');b.disabled=disabled;menu.append(b);};
  const copy=async cut=>{const snapshot=getDocument(),text=sceneFountain(snapshot,id);if(!navigator.clipboard?.writeText)throw new Error('Clipboard access is unavailable. Use the browser copy command after selecting the scene.');await navigator.clipboard.writeText(text);if(cut){if(getDocument()!==snapshot)throw new Error('The screenplay changed while copying; nothing was cut.');await apply({type:'scene',action:'delete',id,statisticsKind:'cut'},{anchor:{id,offset:0},focus:{id,offset:0}});if(getDocument().elements.some(el=>el.id===id))throw new Error('Scene copied, but the edit could not finish. Nothing was cut.');}notify(cut?'Scene cut.':'Scene copied.');};
  add('Copy Scene',()=>copy(false));add('Cut Scene',()=>copy(true));
  add('Move Scene Up',()=>apply({type:'scene',action:'move',id,target:scenes[index-1].id,position:'before',statisticsKind:'move'},{anchor:{id,offset:0},focus:{id,offset:0}}),index===0);
  add('Move Scene Down',()=>apply({type:'scene',action:'move',id,target:scenes[index+1].id,position:'after',statisticsKind:'move'},{anchor:{id,offset:0},focus:{id,offset:0}}),index===scenes.length-1);
  add('Move Scene To…',()=>prompt(id,'move'),scenes.length<2);add('Select Entire Scene',()=>select(sceneSelection(getDocument(),id)));add('Edit Scene Heading',()=>prompt(id,'heading'));add('Delete Scene',()=>prompt(id,'delete'));
  document.body.append(menu);const vv=window.visualViewport,left=vv?.offsetLeft??0,top=vv?.offsetTop??0;
  menu.style.left=Math.max(left+8,Math.min(x,left+(vv?.width??innerWidth)-menu.offsetWidth-8))+'px';menu.style.top=Math.max(top+8,Math.min(y,top+(vv?.height??innerHeight)-menu.offsetHeight-8))+'px';menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  menu.addEventListener('keydown',event=>{const items=[...menu.querySelectorAll('button:not(:disabled)')],i=items.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();items[event.key==='Home'?0:event.key==='End'?items.length-1:(i+(event.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}if(event.key==='Escape'){event.preventDefault();close();target.focus();}if(event.key==='Tab')close();});
 }
 list.addEventListener('contextmenu',event=>{const target=event.target.closest('[data-scene-id]');if(target){event.preventDefault();show(target,event.clientX,event.clientY);}});
 list.addEventListener('keydown',event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){const target=event.target.closest('[data-scene-id]');if(target){event.preventDefault();const r=target.getBoundingClientRect();show(target,r.left,r.bottom);}}});
 list.addEventListener('pointerdown',event=>{if(event.pointerType!=='touch')return;const target=event.target.closest('[data-scene-id]');if(!target)return;pressed={x:event.clientX,y:event.clientY};timer=setTimeout(()=>{suppressClick=Date.now()+1000;show(target,event.clientX,event.clientY);},550);});
 list.addEventListener('pointermove',event=>{if(pressed&&Math.hypot(event.clientX-pressed.x,event.clientY-pressed.y)>8)cancel();});
 for(const name of ['pointerup','pointercancel','scroll'])list.addEventListener(name,cancel,{passive:true});
 list.addEventListener('click',event=>{if(suppressClick>Date.now()){suppressClick=0;event.preventDefault();event.stopImmediatePropagation();}},true);
 document.addEventListener('pointerdown',event=>{if(menu&&!menu.contains(event.target))close();});window.addEventListener('resize',close);
 return {close};
}
