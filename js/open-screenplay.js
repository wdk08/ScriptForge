// Small editor bridge, following PlotForge's open-document contract. The worker
// owns storage revisions; the editor owns its history, selection and local flush.
let current;
export function registerOpenScreenplay(value){current=value;return()=>{if(current===value)current=null;};}
export function isOpenScreenplay(id,uid){return current?.id===id&&current.uid===uid;}
export async function flushOpenScreenplay(id,uid){if(isOpenScreenplay(id,uid))await current.flush();}
export async function lockOpenScreenplay(id,uid,options){return isOpenScreenplay(id,uid)?current.lock(options):()=>{};}
export async function applyOpenScreenplay(id,uid,record){if(isOpenScreenplay(id,uid))await current.accept(record);}
