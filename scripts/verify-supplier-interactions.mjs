import { chromium } from '@playwright/test';
const origin=process.env.DEMO_URL||'http://127.0.0.1:3002';
const browser=await chromium.launch({headless:true});
try{
const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}); const req=[],err=[];
page.on('request',r=>{if(/\/api\/|supabase|paystack|\/dashboard\//i.test(r.url()))req.push(r.url())});page.on('pageerror',e=>{err.push(e.message);console.log('PAGE ERROR',e.message)});page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE ERROR',m.text())});
await page.goto(`${origin}/demo`,{waitUntil:'networkidle',timeout:90000});
await page.getByRole('navigation',{name:'Manager dashboard actions'}).getByRole('link',{name:'Supplier Management'}).click();
await page.getByRole('heading',{name:'Supplier Management'}).waitFor();
if(await page.getByRole('button',{name:'View Supply Management'}).count()!==5)throw Error('supplier directory count');
await page.getByRole('textbox',{name:'Search suppliers'}).fill('Emerald');await page.waitForTimeout(550);
if(await page.getByRole('button',{name:'View Supply Management'}).count()!==1)throw Error('directory search');
await page.getByRole('textbox',{name:'Search suppliers'}).fill('');await page.waitForTimeout(550);
await page.getByRole('combobox',{name:'Supply type'}).selectOption('Direct Purchase');await page.waitForTimeout(400);
if(await page.getByRole('button',{name:'View Supply Management'}).count()!==2)throw Error('supply type filter');
await page.getByRole('combobox',{name:'Supply type'}).selectOption('');await page.waitForTimeout(400);
await page.getByRole('combobox',{name:'Alphabetical sorting'}).selectOption('desc');await page.waitForTimeout(400);
if(!(await page.locator('article').filter({has:page.getByRole('button',{name:'View Supply Management'})}).first().innerText()).includes('Premium Packaging'))throw Error('directory sorting');
await page.getByRole('button',{name:/Expand supply/}).first().click();
if(!(await page.getByRole('table',{name:/Products for/}).count()))throw Error('supply expansion');
await page.getByRole('button',{name:'View Supply Management'}).first().click();
await page.getByRole('heading',{name:'Premium Packaging'}).waitFor();
if(await page.locator('[aria-label="Supplier KPIs"] article').count()!==5)throw Error('supplier KPIs');
if(!(await page.locator('[aria-label="Supplier KPIs"]').innerText()).replaceAll('\u00a0',' ').includes('R 0,00'))throw Error('direct purchase KPI');
for(const tab of ['Stock Sold','Stock Received','Remaining Stock','Payment History']){await page.getByRole('navigation',{name:'Supplier sections'}).getByRole('button',{name:tab}).click();await page.waitForTimeout(100);}
await page.getByRole('navigation',{name:'Supplier sections'}).getByRole('button',{name:'Customer Share'}).click();await page.getByRole('dialog',{name:'Customer Share'}).waitFor();await page.getByRole('button',{name:'Close Customer Share'}).click();
await page.getByRole('button',{name:'Back to Supply Management'}).click();
await page.getByRole('combobox',{name:'Alphabetical sorting'}).selectOption('asc');await page.waitForTimeout(350);
await page.getByRole('button',{name:'View Supply Management'}).first().click();
await page.getByRole('heading',{name:'Botanical Brothers'}).waitFor();
const outstanding=await page.locator('[aria-label="Supplier KPIs"] article').first().innerText();
await page.getByRole('button',{name:'Record Supplier Payment'}).first().click();
await page.getByRole('dialog',{name:'Bulk supplier payment'}).waitFor();
await page.getByLabel('Select all outstanding sales').check();
await page.getByRole('button',{name:'Review Payment'}).click();
await page.getByRole('button',{name:'Confirm Supplier Payment'}).click();
await page.getByRole('dialog',{name:'Bulk supplier payment'}).waitFor({state:'hidden'});
const after=await page.locator('[aria-label="Supplier KPIs"] article').first().innerText();if(after===outstanding)throw Error('payment did not update balance');
await page.getByRole('navigation',{name:'Supplier sections'}).getByRole('button',{name:'Payment History'}).click();
if(!(await page.getByRole('button',{name:'View Payment Details'}).count()))throw Error('payment history empty');
for(const [label,ext] of [['pdf','pdf'],['csv','csv'],['Excel','xlsx']]){
 const [download]=await Promise.all([page.waitForEvent('download',{timeout:12000}),page.getByRole('button',{name:label,exact:true}).click()]);
 if(!download.suggestedFilename().endsWith(ext))throw Error(`${label} export`);
 console.log('download',label,download.suggestedFilename());
}
console.log('supplier interactions passed', {requests:req,errors:err});if(req.length||err.length)throw Error('backend requests or page errors');
await page.close();
}finally{await browser.close()}
