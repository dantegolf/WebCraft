import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const config=JSON.parse(readFileSync(process.env.WEBCRAFT_VISUAL_CONFIG,'utf8')).visual;
for(const viewport of config.viewports)for(const route of config.routes){
  test(`${route.id} / ${viewport.name}`,async({page})=>{
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    const origin=new URL(config.baseURL).origin;
    // Prevent live third-party requests from a local UI fixture (e.g. actual payment API).
    await page.context().route('**/*',route=>{const url=new URL(route.request().url());return url.origin===origin||['data:','blob:','about:'].includes(url.protocol)?route.continue():route.abort();});
    await page.setViewportSize({width:viewport.width,height:viewport.height});
    const response=await page.goto(new URL(route.path,config.baseURL).href,{waitUntil:'domcontentloaded'});
    expect(response?.ok(), 'Route must load').toBe(true);
    expect(new URL(page.url()).origin,'Navigation remains local').toBe(origin);
    await expect(page.locator(route.readySelector||'body').first()).toBeVisible();
    await page.evaluate(()=>document.fonts.ready);
    for(const step of route.steps??[]){
      const loc=page.locator(step.selector);
      if(step.action==='click')await loc.click();
      else if(step.action==='fill')await loc.fill(step.value);
      else if(step.action==='press')await loc.press(step.value);
      else if(step.action==='hover')await loc.hover();
      else if(step.action==='visible')await expect(loc).toBeVisible();
      else if(step.action==='text')await expect(loc).toContainText(step.value);
      else throw Error(`Unsupported action: ${step.action}`);
    }
    for(const selector of route.assertVisible??[])await expect(page.locator(selector)).toBeVisible();
    expect(new URL(page.url()).origin,'Interaction remains local').toBe(origin);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
    expect(overflow,'No horizontal overflow').toBe(false);expect(errors,'No uncaught page errors').toEqual([]);
    if(route.snapshot!==false){const target=route.selector?page.locator(route.selector):page;await expect(target).toHaveScreenshot(`${route.id}-${viewport.name}.png`,{animations:'disabled',caret:'hide',mask:(route.mask??[]).map(s=>page.locator(s)),maxDiffPixelRatio:config.maxDiffPixelRatio??0.005,...(route.selector?{}:{fullPage:true})});}
  });
}
