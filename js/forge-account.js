import {forgeAPI} from './forge-api.js';
import {cloudStore,createCloudSync} from './forge-sync.js';
import {isDesktop,invokeDesktop} from './desktop.js';
const listeners=new Set(),syncListeners=new Set();
export const account={user:null,profile:null,api:null,sync:null,error:null,loading:false,epoch:0};
let ready,registration;
const notify=()=>{for(const listener of listeners)listener(account);};
export const observeAccount=listener=>{listeners.add(listener);return()=>listeners.delete(listener);};
export const observeSync=listener=>{syncListeners.add(listener);return()=>syncListeners.delete(listener);};
export function initializeAccount() {
 if(!ready)ready=(async()=>{
  const api=await forgeAPI();account.api=api;
  return new Promise(resolve=>api.sdk.onIdTokenChanged(api.auth,async user=>{
   const epoch=++account.epoch;
   account.sync?.stop();account.sync=null;api.clear();
   account.user=user;account.profile=null;account.error=null;account.loading=true;notify();
   if(user)try {
    await registration?.catch(()=>{});
    let profile;
    const cache=cloudStore(user.uid);
    if(globalThis.navigator?.onLine===false)profile=await cache.getPreference('profile-cache',null);
    else {
     try{profile=await api.get('profiles/'+user.uid);}
     catch(error){
      if(!['unavailable','deadline-exceeded','auth/network-request-failed'].includes(error.code))throw error;
      profile=await cache.getPreference('profile-cache',null);if(!profile)throw error;
     }
    }
    if(profile)await cache.setPreference('profile-cache',profile);
    if(epoch!==account.epoch)return;
    account.profile=profile;
    if(profile){
     account.sync=createCloudSync({store:cloudStore(user.uid),api,uid:user.uid,onState:state=>{if(epoch===account.epoch)for(const listener of syncListeners)listener(state);}});
     await account.sync.resume();
    }
   }catch(error){if(epoch===account.epoch)account.error=error;}
   if(epoch===account.epoch){account.loading=false;notify();resolve(account);}
  },error=>{account.error=error;notify();resolve(account);}));
 })().catch(error=>{account.error=error;notify();return account;});
 return ready;
}
export async function waitForAccount() {
 await initializeAccount();
 if(!account.loading)return account;
 return new Promise(resolve=>{const stop=observeAccount(()=>{if(!account.loading){stop();resolve(account);}});});
}
export async function registerAccount(email,password,fields) {
 const api=await forgeAPI();
 registration=(async()=>{
  await api.sdk.createUserWithEmailAndPassword(api.auth,email,password);
  await api.call('completeAccountSetup',fields);
  await api.sdk.sendEmailVerification(api.auth.currentUser);
 })();
 try{await registration;}finally{registration=null;}
}
export async function refreshAccount() {
 const user=account.api?.auth.currentUser;if(!user)return;
 const epoch=account.epoch,profile=await account.api.get('profiles/'+user.uid);
 if(epoch!==account.epoch)return;
 account.profile=profile;account.error=null;
 if(profile)await cloudStore(user.uid).setPreference('profile-cache',profile);
 else{account.sync?.stop();account.sync=null;}
 if(profile&&!account.sync){account.sync=createCloudSync({store:cloudStore(user.uid),api:account.api,uid:user.uid,onState:s=>{for(const f of syncListeners)f(s);}});await account.sync.resume();}
 notify();
}
export async function googleSignIn() {
 const api=await forgeAPI();
 if(!isDesktop())return api.sdk.signInWithPopup(api.auth,new api.sdk.GoogleAuthProvider());
 const pending=await invokeDesktop('desktop_forge',{action:'google-auth-start',body:{mode:api.environment.mode,authPort:api.environment.ports.auth}});
 try {
  const until=Date.now()+180000;
  while(Date.now()<until) {
   const result=await invokeDesktop('desktop_forge',{action:'google-auth-result',body:{state:pending.state}});
   if(result.error)throw new Error(result.error);
   if(result.idToken)return api.sdk.signInWithCredential(api.auth,api.sdk.GoogleAuthProvider.credential(result.idToken));
   await new Promise(resolve=>setTimeout(resolve,600));
  }
  throw new Error('Google sign-in expired. Try again.');
 }finally{await invokeDesktop('desktop_forge',{action:'google-auth-cancel',body:{state:pending.state}}).catch(()=>{});}
}
if(typeof window!=='undefined')window.addEventListener('online',()=>{if(account.user)void refreshAccount().then(()=>account.sync?.flush()).catch(error=>{account.error=error;notify();});});
