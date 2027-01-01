import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'**/*.spec.ts',workers:1,fullyParallel:false,
 timeout:30000,expect:{timeout:5000},reporter:'list',
 outputDir:'../deployment/evidence/v2-browser-artifacts',
 use:{baseURL:'http://127.0.0.1:18945',headless:true,viewport:{width:1280,height:900},
 launchOptions:{executablePath:'/opt/brave.com/brave/brave',chromiumSandbox:true}},
 webServer:{command:'python3 parity-server.py',url:'http://127.0.0.1:18945',reuseExistingServer:false,timeout:15000}
});
