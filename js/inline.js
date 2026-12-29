/** Fountain inline AST with balanced delimiter runs. Escapes and hidden text
 * retain source lengths; adjacent close/open runs never become literal stars. */
export function parseInline(source) {
 const head={next:null},tail={prev:head};head.next=tail;let openers=[],line=0;
 const add=node=>{node.prev=tail.prev;node.next=tail;tail.prev.next=node;tail.prev=node;return node;};
 const remove=node=>{node.prev.next=node.next;node.next.prev=node.prev;};
 const ast=nodes=>{const result=[];for(const node of nodes){const value=node.ast??{type:'text',text:node.text};if(value.type==='text'&&!value.text)continue;if(value.type==='text'&&result.at(-1)?.type==='text')result.at(-1).text+=value.text;else result.push(value);}return result;};
 for(let i=0;i<source.length;){
  if(source[i]==='\\'&&/[\\*_\[\]]/.test(source[i+1]??'')){add({text:source[i+1]});i+=2;continue;}
  const hidden=source.startsWith('[[',i)?['note',']]']:source.startsWith('/*',i)?['boneyard','*/']:null;
  if(hidden){const end=source.indexOf(hidden[1],i+2),body=source.slice(i+2,end);if(end>=0&&(hidden[0]==='boneyard'||!/(?:\r\n|\r|\n){2}/.test(body))){add({ast:{type:hidden[0],text:body}});line+=(body.match(/[\r\n]/g)??[]).length;i=end+2;continue;}}
  const char=source[i];
  if(char!=='*'&&char!=='_'){add({text:char});if(/[\r\n]/.test(char)){line++;openers=[];}i++;continue;}
  let end=i+1;while(source[end]===char)end++;
  const canOpen=end<source.length&&!/\s/.test(source[end]),canClose=i>0&&!/\s/.test(source[i-1]);
  const closer=add({text:source.slice(i,end)});
  while(canClose&&closer.text.length){
   let index=openers.length-1;while(index>=0&&(openers[index].char!==char||openers[index].line!==line||!openers[index].node.text.length||(char==='*'&&canOpen&&closer.text.length===1&&openers[index].node.text.length===2)))index--;
   if(index<0)break;
   const opener=openers[index].node,use=char==='*'&&opener.text.length>=2&&closer.text.length>=2?2:1;
   const children=[];for(let node=opener.next;node!==closer;node=node.next)children.push(node);
   if(!children.length)break;
   const inner=ast(children);let type=char==='_'?'underline':use===2?'bold':'italic',body=inner;
   if(inner.length===1&&(type==='bold'&&inner[0].type==='italic'||type==='italic'&&inner[0].type==='bold')){type='boldItalic';body=inner[0].children;}
   const wrapped={ast:{type,children:body},prev:opener,next:closer};opener.next=wrapped;closer.prev=wrapped;
   opener.text=opener.text.slice(0,-use);closer.text=closer.text.slice(use);openers.length=index+1;
   if(!opener.text.length){remove(opener);openers.pop();}
   if(!closer.text.length){remove(closer);break;}
  }
  if(canOpen&&closer.text.length)openers.push({node:closer,char,line});i=end;
 }
 const nodes=[];for(let node=head.next;node!==tail;node=node.next)nodes.push(node);return ast(nodes);
}
