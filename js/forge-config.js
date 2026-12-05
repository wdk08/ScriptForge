// Public configuration of the registered ScriptForge web application. No Analytics SDK.
export const productionConfig = Object.freeze({
 apiKey:'AIzaSyCEyLsOB2CYoY8SXjneMpnLhyRoLiShwOQ',authDomain:'forge-62b54.firebaseapp.com',
 projectId:'forge-62b54',storageBucket:'forge-62b54.firebasestorage.app',messagingSenderId:'716457635259',
 appId:'1:716457635259:web:9b78221cc60a64d566689e',measurementId:'G-J7XZFQ2T2K'
});
export function forgeEnvironment(mode=globalThis.scriptForgeFirebaseMode??'emulator') {
 if(!['emulator','live','production'].includes(mode))throw new Error('Unknown Firebase mode.');
 const ports=globalThis.scriptForgeEmulatorPorts??{auth:9099,firestore:8080,functions:5001,storage:9199};
 if(Object.values(ports).some(value=>!Number.isInteger(value)||value<1024||value>65535))throw new Error('Invalid local emulator port.');
 return {ports,mode,live:mode==='live',emulator:mode==='emulator',config:mode==='emulator'?{
  apiKey:'demo-forgestudios-key',authDomain:'localhost',projectId:'demo-forgestudios',storageBucket:'demo-forgestudios.appspot.com',appId:'1:000000000000:web:scriptforge'
 }:productionConfig};
}
export const forgeOrigin='https://forgestudios.web.app';
export const profileURL=uid=>`${forgeOrigin}/#/author/${encodeURIComponent(uid)}`;
export const publicationURL=id=>`${forgeOrigin}/#/read/${encodeURIComponent(id)}`;
