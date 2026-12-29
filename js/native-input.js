/** Minimal, Unicode-safe replacement derived from browser-owned text changes. */
export function textReplacement(before,after){
 const a=[...before],b=[...after];let start=0,end=0;
 while(start<a.length&&start<b.length&&a[start]===b[start])start++;
 while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
 return {start:a.slice(0,start).join('').length,end:a.slice(0,a.length-end).join('').length,text:b.slice(start,b.length-end).join('')};
}
export function nativeFragmentText(fragment){
 const visit=node=>{
  if(node.nodeType===3)return node.data;
  if(node.nodeType!==1)return '';
  if(node.hasAttribute('data-caret-sentinel')||node.getAttribute('contenteditable')==='false')return '';
  if(node.tagName==='BR')return '\n';
  let text='';for(const child of node.childNodes){const block=child.nodeType===1&&['DIV','P'].includes(child.tagName);if(block&&text&&!text.endsWith('\n'))text+='\n';text+=visit(child);}return text;
 };return visit(fragment);
}
export function nativeSnapshot(root,document,selection){
 const browser=globalThis.getSelection?.(),node=browser?.anchorNode,fragment=(node?.nodeType===1?node:node?.parentElement)?.closest('[data-element-id]')??root.querySelector('.active-writing-area');
 if(!fragment||!root.contains(fragment))return {selection,document};
 const element=document.elements.find(el=>el.id===fragment.dataset.elementId);if(!element)return {selection,document};
 const start=Number(fragment.dataset.start),end=Number(fragment.dataset.end);let text=element.text.slice(start,end);
 if(end<element.text.length&&text.endsWith('\n'))text=text.slice(0,-1);
 return {selection,document,fragment,id:element.id,start,text};
}
export function nativeReplacement(snapshot){
 if(!snapshot.fragment?.isConnected)return null;
 const after=nativeFragmentText(snapshot.fragment);if(after===snapshot.text)return null;
 const diff=textReplacement(snapshot.text,after);
 return {selection:{anchor:{id:snapshot.id,offset:snapshot.start+diff.start},focus:{id:snapshot.id,offset:snapshot.start+diff.end}},text:diff.text};
}
