import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'**/*.spec.ts',workers:1,fullyParallel:false,
 timeout:30000,expect:{timeout:5000},reporter:'list',
 outputDir:'../deployment/evidence/v2-browser-artifacts',
 use:{baseURL:'http://127.0.0.1:18943',headless:true,viewport:{width:1280,height:900},
 launchOptions:{executablePath:'/snap/chromium/current/usr/lib/chromium-browser/chrome',chromiumSandbox:true}},
 webServer:{command:'python3 review-server.py',url:'http://127.0.0.1:18943',reuseExistingServer:false,timeout:15000}
});
