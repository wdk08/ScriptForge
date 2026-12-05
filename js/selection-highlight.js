// Split the browser selection into text-node ranges. No range crosses a page
// container, continuation marker or gutter, so only selected glyphs are painted.
export function setupSelectionHighlight(root) {
 const supported=Boolean(globalThis.CSS?.highlights&&globalThis.Highlight);
 const overlay=supported?null:document.createElement('div');
 if(overlay){overlay.className='sf-selection-overlay';document.body.append(overlay);}
 root.classList.add('sf-selection-highlight');
 let frame;
 function paint() {
  frame=null;const selected=window.getSelection(),ranges=[];
  if(selected&&!selected.isCollapsed&&root.contains(selected.anchorNode)&&root.contains(selected.focusNode)) {
   const full=selected.getRangeAt(0),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;
   while((node=walker.nextNode())) {
    if(!node.parentElement.closest('[data-element-id]')||node.parentElement.closest('[data-caret-sentinel],[data-inline-marker]')||!full.intersectsNode(node))continue;
    const range=document.createRange();range.selectNodeContents(node);
    if(full.startContainer===node)range.setStart(node,full.startOffset);
    if(full.endContainer===node)range.setEnd(node,full.endOffset);
    if(!range.collapsed)ranges.push(range);
   }
  }
  if(supported)CSS.highlights.set('scriptforge-selection',new Highlight(...ranges));
  else {
   overlay.replaceChildren();
   for(const range of ranges)for(const rect of range.getClientRects())if(rect.width>0&&rect.height>0){
    const viewport=root.closest('.document-viewport').getBoundingClientRect();
    const left=Math.max(rect.left,viewport.left),right=Math.min(rect.right,viewport.right),top=Math.max(rect.top,viewport.top),bottom=Math.min(rect.bottom,viewport.bottom);
    if(right<=left||bottom<=top)continue;
    const box=document.createElement('span');Object.assign(box.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});overlay.append(box);
   }
  }
 }
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(paint);};
 document.addEventListener('selectionchange',schedule);window.addEventListener('resize',schedule);root.closest('.document-viewport')?.addEventListener('scroll',schedule,{passive:true});
 return schedule;
}
