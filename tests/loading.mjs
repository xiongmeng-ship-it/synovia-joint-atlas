import { chromium } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import assert from 'node:assert/strict';

const cache = `${homedir()}/Library/Caches/ms-playwright`;
const installed = existsSync(cache) && readdirSync(cache).filter(n => /^chromium-\d+$/.test(n)).sort().at(-1);
const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH ||
  (installed ? `${cache}/${installed}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing` : undefined);
const browser = await chromium.launch({executablePath, args:['--enable-webgl','--ignore-gpu-blocklist']});
const url = process.env.TEST_URL || 'http://127.0.0.1:4173/synovia-joint-atlas/';
const mbps = Number(process.env.MBPS || 10);
const results = [];
try {
  for (let run=0; run<3; run++) {
    const page = await browser.newPage({viewport:{width:1440,height:1050}});
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline:false, latency:100, downloadThroughput:mbps*125000, uploadThroughput:1250000
    });
    // Observe real geometry drawn to the screen, excluding offscreen shadow passes.
    await page.addInitScript(()=>{
      const proto = WebGL2RenderingContext.prototype;
      const draw = proto.drawElements;
      const seen = new Set();
      window.timings = {};
      proto.drawElements = function(mode,count,...args) {
        draw.call(this,mode,count,...args);
        if(count<3000 || !this.canvas.closest('.anatomy-stage') || this.getParameter(this.FRAMEBUFFER_BINDING)) return;
        const level = count>=454487*3 ? 'full' : 'first';
        if(seen.has(level))return;
        seen.add(level);
        requestAnimationFrame(()=>{
          const t = Math.round(performance.now());
          window.timings.first ??= t;
          window.timings[level] = t;
        });
      };
    });
    await page.goto(url, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.timings.full, null, {timeout:60000});
    await page.locator('.hotspot').last().waitFor();
    const {timings,requests} = await page.evaluate(()=>({
      timings:window.timings,
      requests:performance.getEntriesByType('resource')
        .filter(r=>/\.(glb|wasm|js)$/.test(r.name))
        .map(r=>[r.name.split('/').pop(),Math.round(r.startTime),Math.round(r.responseEnd),r.encodedBodySize])
    }));
    console.log({run,mbps,...timings,requests});
    assert.equal(await page.locator('.hotspot').count(),6);
    assert.equal(new Set(requests.map(r=>r[0])).size,requests.length,'One request per resource');
    results.push(timings);
    await page.close();
  }
  const median = key=>results.map(r=>r[key]).sort((a,b)=>a-b)[1];
  console.log({medianFirstMs:median('first'),medianFullMs:median('full')});
} finally {await browser.close();}
