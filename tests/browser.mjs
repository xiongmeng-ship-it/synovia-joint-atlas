import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const output = new URL('../artifacts/', import.meta.url);
mkdirSync(output, { recursive: true });
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const installed = existsSync(cache) ? readdirSync(cache).filter(name => /^chromium-\d+$/.test(name)).sort().reverse()[0] : undefined;
const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync(chromium.executablePath()) ? undefined : installed ? `${cache}/${installed}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing` : undefined);
const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const checks = [];
const screenshot = async name => {
  const viewport = page.viewportSize();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: viewport.width, height: Math.max(height, viewport.height) });
  await page.waitForTimeout(350);
  await page.screenshot({ path: fileURLToPath(new URL(name, output)), fullPage: true });
  await page.setViewportSize(viewport);
  await page.waitForTimeout(150);
};
const pause = async () => { if (await page.getByRole('button', { name: 'Pause motion', exact: true }).count()) await page.getByRole('button', { name: 'Pause motion', exact: true }).click(); };
const canvas = () => page.locator('.joint-stage canvas');
function brightPixels(buffer) {
  const png = PNG.sync.read(buffer); let bright = 0;
  for (let i = 0; i < png.data.length; i += 4) if (png.data[i] > 95 && png.data[i + 1] > 95 && png.data[i + 2] > 75) bright++;
  return bright;
}
function changedPixels(a, b) {
  const first = PNG.sync.read(a), second = PNG.sync.read(b); let changed = 0;
  assert.equal(first.data.length, second.data.length);
  for (let i = 0; i < first.data.length; i += 4) if (Math.abs(first.data[i] - second.data[i]) + Math.abs(first.data[i+1] - second.data[i+1]) + Math.abs(first.data[i+2] - second.data[i+2]) > 40) changed++;
  return changed;
}
async function settledJoint() {
  // OrbitControls keeps moving for several frames after pointer release.
  let previous = await canvas().screenshot();
  for(let i=0;i<30;i++){
    await page.waitForTimeout(150);
    const next=await canvas().screenshot();
    if(changedPixels(previous,next)<10)return next;
    previous=next;
  }
  throw new Error('Paused joint camera did not settle');
}
try {
  await page.goto(process.env.TEST_URL || 'http://127.0.0.1:5173/');
  await page.locator('.anatomy-stage [data-detail="full"]').waitFor({timeout:60000});
  await page.locator('.hotspot').last().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('canvas').count(), 2);
  assert.equal(await page.locator('.hotspot').count(), 6);
  assert.ok(await page.getByRole('button',{name:'Reset anatomy view'}).isDisabled());
  assert.ok(await page.getByRole('button',{name:'Reset joint view'}).isDisabled());
  const hotspots = await page.locator('.hotspot').evaluateAll(buttons => buttons.map(button => {
    const bounds=button.getBoundingClientRect();
    const hit=document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    return {name:button.getAttribute('aria-label'),clickable:hit?.closest('button')===button,hit:hit?.outerHTML.slice(0,200),x:bounds.x,y:bounds.y};
  }));
  assert.ok(hotspots.every(h=>h.clickable),`Every anatomical hotspot must sit above the canvas and remain clickable: ${JSON.stringify(hotspots)}`);
  assert.ok(brightPixels(await page.locator('.anatomy-stage canvas').screenshot()) > 3000, 'Skeleton must be visible');
  await screenshot('desktop.png');
  checks.push('Desktop: two rendered scenes, six anatomy hotspots, nonblank skeleton');
  assert.equal(await page.locator('a[href="#"]').count(),0);
  const credit = await page.locator('.model-credit').getAttribute('href');
  const attribution = await page.request.get(new URL(credit,page.url()).href);
  assert.ok(attribution.ok() && (await attribution.text()).includes('Human Skeleton Attribution'));
  await page.getByRole('button',{name:'Switch to light theme'}).click();
  await page.locator('html[data-theme=light]').waitFor();
  await page.getByRole('button',{name:'Switch to dark theme'}).click();
  await page.locator('html[data-theme=dark]').waitFor();

  const labels = [
    ['Pivot joint', 'between C1 and C2 vertebrae', 1],
    ['Hinge joint', 'elbow', 1],
    ['Saddle joint', 'between trapezium carpal bone and 1st metacarpal bone', 2],
    ['Plane joint', 'between tarsal bones', 2],
    ['Condyloid joint', 'between radius and carpal bones of wrist', 2],
    ['Ball-and-socket joint', 'hip joint', 3],
  ];
  for (let i = 0; i < labels.length; i++) {
    const [name, location, axes] = labels[i];
    await page.locator('.joint-nav').nth(i).click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('h2').innerText(), name);
    assert.equal((await page.locator('.joint-location').innerText()).trim(), location);
    assert.equal(await page.locator('.range-control input').count(), axes);
    if (i<2) {
      assert.equal(await page.locator('#motion-mode').count(),0);
      assert.equal(await page.locator('.mode-value').innerText(),i===0?'Rotation':'Flexion / extension');
    } else {
      assert.ok(await page.locator('#motion-mode option').count()>1);
    }
    assert.equal(await page.getByRole('button', { name: `Locate ${name}`, exact: true }).getAttribute('aria-pressed'), 'true');
    await pause();
    for (const input of await page.locator('.range-control input').all()) {
      const value=Number(await input.inputValue());
      assert.ok(value>=Number(await input.getAttribute('min')) && value<=Number(await input.getAttribute('max')), `${name} pose stays in range after switching`);
    }
    const pixels = brightPixels(await canvas().screenshot());
    assert.ok(pixels > 1000, `${name} must have visible geometry: ${pixels}`);
    await screenshot(`joint-${i+1}.png`);
    await page.getByRole('button', { name: 'Play motion', exact: true }).click();
    const first = await canvas().screenshot();
    await page.waitForTimeout(550);
    const delta = changedPixels(first, await canvas().screenshot());
    assert.ok(delta > 50, `${name} must animate: ${delta}`);
    checks.push(`${name}: correct label, ${axes} control axes, ${pixels} geometry pixels, ${delta} animated pixels`);
  }

  for (const i of [0,2,3,4,5,1]) {
    const [name] = labels[i];
    await page.getByRole('button', { name: `Locate ${name}`, exact: true }).click();
    assert.equal(await page.locator('h2').innerText(), name);
    assert.equal(await page.locator('.joint-nav').nth(i).getAttribute('aria-pressed'),'true');
  }
  await page.locator('#axis-x').fill('70');
  assert.equal(await page.getByRole('button', { name: 'Play motion', exact: true }).count(), 1);
  assert.match(await page.locator('output').innerText(), /70/);
  const stationary = await canvas().screenshot();
  await page.waitForTimeout(250);
  assert.ok(changedPixels(stationary, await canvas().screenshot()) < 10, 'Paused pose must remain still');
  await page.locator('#speed').selectOption('2');
  await page.locator('.joint-nav').nth(1).click();
  assert.equal(await page.locator('#speed').inputValue(),'2');
  assert.equal(await page.locator('#axis-x').inputValue(),'70');
  await page.getByRole('button', { name: 'Show movement arrows' }).click();
  assert.equal(await page.getByRole('button', { name: 'Show movement arrows' }).getAttribute('aria-pressed'), 'false');
  await page.waitForTimeout(200);
  assert.ok(changedPixels(stationary,await canvas().screenshot())>20,'Hiding arrows must change the model display');
  const resetPose=page.getByRole('button', { name: 'Reset pose', exact: true });
  await resetPose.click();
  assert.ok(await resetPose.isDisabled());
  assert.match(await page.locator('output').innerText(), /^0/);
  checks.push('Hotspot selection, slider pauses at 70 degrees, paused geometry stable, speed selection, arrow toggle, reset');

  await page.waitForTimeout(350);
  const beforeOrbit = await canvas().screenshot();
  const rect = await canvas().boundingBox();
  await page.mouse.move(rect.x + rect.width * .5, rect.y + rect.height * .45);
  await page.mouse.down(); await page.mouse.move(rect.x + rect.width * .75, rect.y + rect.height * .5, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(350);
  assert.ok(changedPixels(beforeOrbit, await canvas().screenshot()) > 100, 'Dragging must rotate the model');
  await page.mouse.wheel(0, -350);
  await page.waitForTimeout(250);
  const zoomed=await settledJoint();
  await page.locator('#axis-x').fill('50');
  assert.ok(changedPixels(zoomed,await settledJoint())>100,'Changing pose should move the model');
  await resetPose.click();
  const poseDelta=changedPixels(zoomed,await settledJoint());
  assert.ok(poseDelta<80,`Reset pose preserves camera: ${poseDelta} changed pixels`);
  await page.locator('#axis-x').fill('45');
  await page.getByRole('button', { name: 'Reset joint view', exact: true }).click();
  assert.equal(await page.locator('#axis-x').inputValue(),'45','Reset view preserves pose');
  await resetPose.click();
  await page.waitForTimeout(350);
  const resetDelta=changedPixels(beforeOrbit, await canvas().screenshot());
  assert.ok(await page.getByRole('button',{name:'Reset joint view'}).isDisabled());
  assert.ok(resetDelta < 80, `Reset restores the original joint camera: ${resetDelta} changed pixels`);
  checks.push('Orbit drag, zoom, and camera reset');

  await page.locator('.joint-nav').nth(4).click();
  assert.equal(await page.locator('#motion-mode option').count(), 3);
  await page.locator('#motion-mode').selectOption('2');
  assert.equal(await page.locator('#axis-y').count(), 0);
  await page.waitForTimeout(700);
  await pause();
  assert.ok(Math.abs(Number(await page.locator('#axis-x').inputValue())) > 0);
  assert.ok(Math.abs(Number(await page.locator('#axis-z').inputValue())) > 0);
  checks.push('Condyloid circumduction animates both axes without axial rotation');

  await page.getByRole('button', { name: 'Fullscreen anatomy', exact: true }).click();
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), true);
  await page.locator('.anatomy-stage').screenshot({path:fileURLToPath(new URL('anatomy-front.png',output))});
  const bodyRect=await page.locator('.anatomy-stage canvas').boundingBox();
  await page.mouse.move(bodyRect.x+bodyRect.width*.5,bodyRect.y+bodyRect.height*.45);
  await page.mouse.down();
  await page.mouse.move(bodyRect.x+bodyRect.width*.5+bodyRect.height*.5,bodyRect.y+bodyRect.height*.45,{steps:24});
  await page.mouse.up();
  await page.waitForTimeout(450);
  await page.locator('.anatomy-stage').screenshot({path:fileURLToPath(new URL('anatomy-back.png',output))});
  assert.ok(brightPixels(await page.locator('.anatomy-stage canvas').screenshot())>5000);
  await page.getByRole('button', {name:'Reset anatomy view',exact:true}).click();
  await page.getByRole('button', {name:'Exit fullscreen',exact:true}).click();
  await page.waitForFunction(()=>!document.fullscreenElement);
  await page.getByRole('button', {name:'Fullscreen anatomy',exact:true}).click();
  await page.getByRole('button', {name:'Locate Saddle joint',exact:true}).click();
  await page.waitForFunction(()=>!document.fullscreenElement);
  assert.equal(await page.locator('h2').innerText(),'Saddle joint');
  checks.push('Realistic GLB skeleton: local decoder, fullscreen, front/back render, anatomy orbit and reset');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('tab', { name: 'Anatomy', exact: true }).click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('canvas').count(), 1);
  assert.ok(brightPixels(await page.locator('canvas').screenshot()) > 1500);
  await screenshot('mobile-anatomy.png');
  await page.getByRole('button', { name: 'Locate Ball-and-socket joint', exact: true }).click();
  await page.waitForTimeout(450);
  assert.equal(await page.getByRole('tab', { name: 'Joint detail', exact: true }).getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('canvas').count(), 1);
  assert.ok(brightPixels(await canvas().screenshot()) > 1000);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No horizontal overflow');
  await screenshot('mobile-detail.png');
  await page.getByRole('tab', {name:'Anatomy'}).click();
  await page.getByRole('tab', {name:'Joint detail'}).click();
  assert.equal(await page.locator('h2').innerText(),'Ball-and-socket joint');
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  checks.push('Mobile 390px and 360px: single scene, anatomy selection opens detail, visible geometry, no horizontal overflow');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.locator('.hotspot').last().waitFor();
  await page.locator('.joint-nav').first().click();
  assert.equal(await page.getByRole('button', { name: 'Play motion', exact: true }).count(), 1);
  checks.push('Reduced-motion preference starts paused and remains paused on selection');
  const fallbackPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await fallbackPage.addInitScript(() => {
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl'||type==='webgl2'||type==='experimental-webgl'?null:original.call(this,type,...args);};
  });
  await fallbackPage.goto(process.env.TEST_URL || 'http://127.0.0.1:5173/');
  await fallbackPage.locator('.canvas-fallback').first().waitFor();
  assert.equal(await fallbackPage.locator('.model-tools, .anatomy-toolbar, .motion-controls, .model-badge, .mobile-tabs').count(),0);
  await fallbackPage.setViewportSize({width:360,height:800});
  await fallbackPage.locator('.joint-nav').nth(5).click();
  assert.ok(await fallbackPage.locator('.joint-description').isVisible());
  assert.equal(await fallbackPage.locator('h2').innerText(), 'Ball-and-socket joint');
  assert.equal(await fallbackPage.locator('.joint-location').innerText(), 'hip joint');
  checks.push('WebGL unavailable: readable fallback and all joint labels still accessible');
  await fallbackPage.close();
  const preview = await browser.newPage({viewport:{width:390,height:844}});
  preview.on('pageerror',error=>errors.push(error.message));
  let release;
  const gate = new Promise(resolve=>{release=resolve;});
  let downloads=0;
  await preview.route('**/human-skeleton.glb',async route=>{
    downloads++;
    await gate;
    await route.continue();
  });
  await preview.goto(page.url(),{waitUntil:'domcontentloaded'});
  await preview.locator('[data-detail="overview"] .hotspot').last().waitFor();
  const anatomy = preview.locator('.anatomy-stage canvas');
  assert.ok(brightPixels(await anatomy.screenshot())>1500);
  await preview.locator('.anatomy-stage').screenshot({path:fileURLToPath(new URL('overview.png',output))});
  await preview.getByRole('button',{name:'Locate Hinge joint'}).click();
  assert.equal(await preview.locator('h2').innerText(),'Hinge joint');
  await preview.getByRole('tab',{name:'Anatomy'}).click();
  await preview.locator('.hotspot').last().waitFor();
  await anatomy.scrollIntoViewIfNeeded();
  const area=await anatomy.boundingBox();
  await preview.mouse.move(area.x+area.width*.45,area.y+area.height*.4);
  await preview.mouse.down();
  await preview.mouse.move(area.x+area.width*.7,area.y+area.height*.4,{steps:10});
  await preview.mouse.up();
  const resetBody=preview.getByRole('button',{name:'Reset anatomy view'});
  await preview.waitForSelector('[aria-label="Reset anatomy view"]:enabled');
  release();
  await preview.locator('[data-detail="full"]').waitFor({timeout:60000});
  await preview.waitForTimeout(350);
  assert.ok(await resetBody.isEnabled(),'Camera preserved across detail upgrade');
  assert.equal(await preview.locator('.hotspot.selected').getAttribute('aria-label'),'Locate Hinge joint');
  assert.equal(downloads,1,'Switching mobile tabs reuses the pending detail request');
  await preview.close();
  const interrupted=await browser.newPage();
  await interrupted.route('**/human-skeleton.glb',route=>route.abort());
  await interrupted.goto(page.url());
  await interrupted.locator('[data-detail="overview"] .hotspot').last().waitFor();
  await interrupted.getByRole('button',{name:'Locate Plane joint'}).click();
  assert.equal(await interrupted.locator('h2').innerText(),'Plane joint');
  await interrupted.close();
  checks.push('Overview supports interaction before full download, retains camera and selection, and survives a failed detail request');
  assert.deepEqual(errors, [], 'No browser runtime errors');
  writeFileSync(new URL('verification.json', output), JSON.stringify({ checks, errors }, null, 2));
  console.log(checks.join('\n'));
} finally { await browser.close(); }
