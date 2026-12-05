import {account,initializeAccount,observeAccount,refreshAccount,registerAccount,googleSignIn,waitForAccount} from './forge-account.js';
import {forgeEnvironment,forgeOrigin,profileURL} from './forge-config.js';
import {isDesktop,invokeDesktop} from './desktop.js';
export function h(tag,attrs={},...children) {
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)) {
  if(key==='onclick')node.addEventListener('click',value);
  else if(key==='class')node.className=value;
  else if(key in node)node[key]=value;
  else node.setAttribute(key,String(value));
 }
 node.append(...children.filter(x=>x!==null&&x!==undefined&&x!==false));return node;
}
export const button=(label,click)=>h('button',{type:'button',onclick:click},label);
export const field=(label,node)=>h('label',{},label,node);
export function dialog(title) {
 const element=h('dialog',{class:'forge-dialog','aria-label':title}),body=h('div',{class:'forge-stack'}),status=h('p',{role:'status'});
 element.append(h('h1',{},title),body,status,button('Close',()=>element.close()));
 element.addEventListener('close',()=>element.remove());document.body.append(element);element.showModal();
 return {element,body,status};
}
export async function busy(control,status,task) {
 control.disabled=true;status.textContent='Working…';
 try{const value=await task();status.textContent=typeof value==='string'?value:'';return value;}
 catch(error){status.textContent=error.message;return null;}
 finally{control.disabled=false;}
}
export function external(url) {
 if(isDesktop())return invokeDesktop('desktop_forge',{action:'open-external',body:{url}}).catch(error=>alert(error.message));
 window.open(url,'_blank','noopener,noreferrer');
}
export async function requireAccount() {
 await waitForAccount();
 if(account.user&&account.profile)return account;
 return authDialog();
}
export function authDialog() {
 const modal=dialog('ForgeStudios account');
 return new Promise((resolve,reject)=>{
  let complete=false;
  const unsubscribe=observeAccount(()=>{if(account.user&&account.profile){complete=true;unsubscribe();modal.element.close();resolve(account);}});
  modal.element.addEventListener('close',()=>{unsubscribe();if(!complete)reject(new Error('Sign-in cancelled.'));},{once:true});
  function render(mode='signin') {
   modal.body.replaceChildren();modal.status.textContent='';
   const email=h('input',{type:'email',required:true,autocomplete:'email'}),password=h('input',{type:'password',required:true,minLength:6,autocomplete:mode==='register'?'new-password':'current-password'});
   const username=h('input',{required:true,pattern:'[A-Za-z0-9_]{3,24}',minLength:3,maxLength:24,autocomplete:'username'}),displayName=h('input',{maxLength:80});
   const form=h('form',{class:'forge-stack'});
   const setup=account.user&&!account.profile;
   if(setup){form.append(h('p',{},'Choose a unique username to finish your account. Your username is permanent.'));
    if(account.error){modal.status.textContent='Profile unavailable. '+account.error.message;modal.body.append(button('Retry profile',event=>busy(event.currentTarget,modal.status,async()=>{await refreshAccount();render();})));return;}}
   else form.append(field('Email',email));
   if(!setup&&mode!=='reset')form.append(field('Password',password));
   if(setup||mode==='register')form.append(field('Username',username),field('Display name (optional)',displayName));
   const submit=h('button',{type:'submit'},setup?'Complete account setup':mode==='register'?'Create account':mode==='reset'?'Send recovery email':'Sign in');form.append(submit);
   form.addEventListener('submit',event=>{event.preventDefault();void busy(submit,modal.status,async()=>{
    const api=account.api;
    if(setup){await api.call('completeAccountSetup',{username:username.value,displayName:displayName.value});await refreshAccount();}
    else if(mode==='register'){await registerAccount(email.value,password.value,{username:username.value,displayName:displayName.value});await refreshAccount();}
    else if(mode==='reset'){await api.sdk.sendPasswordResetEmail(api.auth,email.value);return 'Check your email for a recovery link.';}
    else {await api.sdk.signInWithEmailAndPassword(api.auth,email.value,password.value);await refreshAccount();}
    if(!account.profile)render();
   });});modal.body.append(form);
   if(!setup)modal.body.append(button('Continue with Google',event=>busy(event.currentTarget,modal.status,async()=>{await googleSignIn();await refreshAccount();if(!account.profile)render();})),button(mode==='register'?'Sign in':'Create account',()=>render(mode==='register'?'signin':'register')),button('Forgot password?',()=>render('reset')));
  }
  render();
 });
}
function settings() {
 const modal=dialog('Account settings'),user=account.user,epoch=account.epoch;
 const name=h('input',{value:account.profile?.displayName??'',maxLength:80});
 const cloud=h('input',{type:'checkbox',disabled:true});
 modal.body.append(field('Enable cloud synchronization',cloud));
 void account.api.cloudSettings().then(settings=>{if(epoch!==account.epoch)return;cloud.checked=settings.settings.cloudSyncEnabled;cloud.disabled=false;}).catch(error=>{modal.status.textContent=error.message;});
 cloud.addEventListener('change',()=>busy(cloud,modal.status,async()=>{await account.api.setCloudEnabled(cloud.checked);if(cloud.checked)await account.sync?.resume();}));

 modal.body.append(h('p',{},'@'+account.profile.username),field('Display name',name),button('Save display name',event=>busy(event.currentTarget,modal.status,async()=>{
  account.api.requireUser(user.uid);await account.api.call('updateProfile',{displayName:name.value});if(epoch===account.epoch)await refreshAccount();
 })),h('p',{},user.emailVerified?'Email verified':'Email verification pending'),button('Send verification email',event=>busy(event.currentTarget,modal.status,async()=>{await account.api.sdk.sendEmailVerification(user);return 'Verification email sent.';})),button('Reset password',event=>busy(event.currentTarget,modal.status,async()=>{await account.api.sdk.sendPasswordResetEmail(account.api.auth,user.email);return 'Password recovery email sent.';})));
}
export function setupAccountMenu() {
 const target=document.querySelector('.header-actions')??document.querySelector('.library-header')??document.querySelector('header');
 if(!target)return;
 const menu=h('details',{class:'forge-account'}),summary=h('summary',{},'Sign in'),content=h('div',{class:'forge-account-options'});
 menu.append(summary,content);target.append(menu);
 const render=()=>{
  summary.textContent=account.user?(account.profile?.displayName??'Account'):'Sign in';content.replaceChildren();
  if(!account.user)content.append(button('Sign in / Create account',()=>authDialog().catch(()=>{})));
  else {
   const profile=account.profile;
   if(profile){content.append(h('strong',{},profile.displayName),h('span',{},'@'+profile.username));if(profile.official===true)content.append(h('span',{'aria-label':'Official account'},'✓ Official'));
    content.append(button('Account settings',settings),button('My ForgeStudios profile',()=>external(profileURL(account.user.uid))),button('My published works',()=>external(profileURL(account.user.uid))));
    const epoch=account.epoch;if(profile.pictureFileId)void account.api.managed(profile.pictureFileId).then(blob=>{
     if(epoch!==account.epoch)return;const url=URL.createObjectURL(blob),image=h('img',{src:url,alt:'Profile picture',width:36,height:36});content.prepend(image);image.onload=()=>URL.revokeObjectURL(url);
    }).catch(()=>{});
   }else content.append(button('Complete account setup',()=>authDialog().catch(()=>{})));
   content.append(button('Sign out',async()=>{
    if(!confirm('Sign out? Pending cloud changes stay saved on this device for this account and resume after signing back in.'))return;
    try{account.sync?.stop();await account.api.sdk.signOut(account.api.auth);}catch(error){alert(error.message);}
   }));
  }
  content.append(button('ForgeStudios',()=>external(forgeOrigin)));
 };
 render();observeAccount(render);
 if(forgeEnvironment().live){const warning=h('div',{class:'forge-live-warning',role:'alert'},'LIVE DEVELOPMENT — connected to production Firebase');document.body.prepend(warning);}
 void initializeAccount();
}
