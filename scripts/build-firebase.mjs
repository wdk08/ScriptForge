import {build} from 'vite';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export async function buildFirebase(root=process.cwd()) {
 await build({configFile:false,root,logLevel:'warn',build:{emptyOutDir:false,outDir:resolve(root,'vendor/firebase'),lib:{entry:fileURLToPath(new URL('./firebase-sdk-entry.js',import.meta.url)),formats:['es'],fileName:()=> 'sdk.mjs'},minify:true,target:'es2022'}});
}
if(process.argv[1]?.endsWith('/build-firebase.mjs'))await buildFirebase();
