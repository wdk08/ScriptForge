import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/forge-browser',outputDir:'./test-results/forge',workers:1,timeout:60000,use:{baseURL:'http://127.0.0.1:4187',channel:'chrome',viewport:{width:1440,height:1000}},webServer:{command:'PORT=4187 node scripts/server.mjs',url:'http://127.0.0.1:4187',reuseExistingServer:true}});
