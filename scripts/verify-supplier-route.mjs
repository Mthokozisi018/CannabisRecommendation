import { chromium } from '@playwright/test';
const browser=await chromium.launch();const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(`${process.env.DEMO_URL || 'http://127.0.0.1:3002'}/demo`,{waitUntil:'networkidle'});
await page.getByRole('navigation',{name:'Manager dashboard actions'}).getByRole('link',{name:'Supplier Management'}).click();
if(!page.url().endsWith('/demo/suppliers'))throw Error('directory URL');await page.reload({waitUntil:'networkidle'});await page.getByRole('heading',{name:'Supplier Management'}).waitFor();await page.getByRole('button',{name:'View Supply Management'}).first().click();
if(!page.url().includes('/demo/suppliers/demo-supplier-'))throw Error('supplier URL did not change');
const url=page.url();await page.reload({waitUntil:'networkidle'});await page.getByRole('heading',{name:'Botanical Brothers'}).waitFor();
await page.goBack({waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:'Supplier Management'}).waitFor();
if(errors.length)throw Error(errors.join('; '));console.log('dedicated URL reload/back passed',url);await browser.close();
