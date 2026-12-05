import {buildFirebase} from './build-firebase.mjs';
// A shared fixed origin keeps browser Dev recovery stable and lets Tauri reuse Vite.
import {createServer} from 'vite';
await buildFirebase();
const url='http://127.0.0.1:5179';
try {
  const response=await fetch(url,{signal:AbortSignal.timeout(750)});
  if(response.headers.get('X-ScriptForge-Dev')!=='1'||response.headers.get('X-ScriptForge-Emulator-Offset')!==String(Number(process.env.SCRIPTFORGE_EMULATOR_PORT_OFFSET??0))||response.headers.get('X-ScriptForge-Firebase-Mode')!==(process.env.SCRIPTFORGE_FIREBASE_MODE==='live'?'live':'emulator'))throw new Error('Port 5179 is occupied by another service. Stop it first; Dev never falls back to another origin.');
  console.log(`Reusing ScriptForge Dev: ${url}`);
} catch(error) {
  if(error.message.startsWith('Port 5179'))throw error;
  const server=await createServer({configFile:'vite.config.mjs',mode:process.env.SCRIPTFORGE_FIREBASE_MODE==='live'?'live':'development'});
  await server.listen();server.printUrls();
  for(const event of ['SIGINT','SIGTERM'])process.once(event,async()=>{await server.close();process.exit(0)});
}
