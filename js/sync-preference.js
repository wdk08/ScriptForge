// Only the app-scoped, versioned contract constitutes a resolved choice. Never
// infer consent from legacy flags, timestamps, or the old local boolean cache.
export function scriptForgePreference(value){
 if(value===undefined||value===null)return null;
 if(value.version!==1||typeof value.enabled!=='boolean')throw new Error('Update ScriptForge to read this cloud sync preference.');
 return {enabled:value.enabled,version:1};
}
export function automaticSyncState(preference,{noticeSeen=false,known=true}={}){
 const resolved=scriptForgePreference(preference);
 return {syncPreference:resolved,syncChoiceRequired:known&&!resolved,autoSyncNotice:known&&resolved?.enabled===true&&!noticeSeen,autoSync:resolved?.enabled===true&&noticeSeen};
}
