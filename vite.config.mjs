// Development only: production assets and release builds keep their existing pipeline.
import {defineConfig} from 'vite';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const version = JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version;
const offset=Number(process.env.SCRIPTFORGE_EMULATOR_PORT_OFFSET??0);
if(!Number.isInteger(offset)||offset<0||offset>10000)throw new Error('Invalid emulator port offset.');
const emulatorPorts={auth:9099+offset,firestore:8080+offset,functions:5001+offset,storage:9199+offset};
const runtime=readFileSync(new URL('./scripts/dev-runtime.js',import.meta.url),'utf8');
export default defineConfig(({mode})=>({
  appType:'mpa',
  publicDir:false,
  server:{host:'127.0.0.1',port:5179,strictPort:true,allowedHosts:['127.0.0.1'],
    fs:{strict:true},watch:{ignored:['src-tauri','validation','dist','test-results'].map(dir=>`${root}${dir}/**`)},
    headers:{'Cache-Control':'no-store','X-ScriptForge-Dev':'1'}},
  plugins:[{name:'scriptforge-isolated-dev',
    transformIndexHtml:{order:'pre',handler:()=>[{tag:'script',attrs:{src:'/@scriptforge/dev-runtime.js'},injectTo:'head-prepend'}]},
    configureServer(server){server.middlewares.use((req,res,next)=>{
      res.setHeader('X-ScriptForge-Emulator-Offset',String(offset));
      res.setHeader('X-ScriptForge-Firebase-Mode',mode==='live'?'live':'emulator');
      let path;try{path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname)}catch{res.writeHead(400);res.end();return;}
      if(path==='/@scriptforge/dev-runtime.js'){res.setHeader('Content-Type','text/javascript');res.end(runtime+"\nglobalThis.scriptForgePackageVersion="+JSON.stringify(version)+";\nglobalThis.scriptForgeEmulatorPorts="+JSON.stringify(emulatorPorts)+";\n"+"\nglobalThis.scriptForgeFirebaseMode="+JSON.stringify(mode==='live'?'live':'emulator')+";\n");return;}
      // Never expose local grants, the original checkout, native sources or personal fixtures.
      if(!/^(?:\/$|\/(?:index|editor)\.html$|\/(?:css|js|assets|vendor)\/|\/@vite\/|\/@id\/|\/node_modules\/(?:\.vite\/|vite\/dist\/client\/)|\/(?:scriptForgeLogo\.png|LICENSE|COPYRIGHT|THIRD_PARTY_NOTICES\.md|SOURCE_CODE\.md)$)/.test(path)){
        res.writeHead(403);res.end('Not a development frontend asset');return;
      }
      next();
    })}
  }]
}));
