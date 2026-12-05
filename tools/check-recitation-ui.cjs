const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');

(async()=>{
  const root=path.resolve(__dirname,'..'),directory=path.join(root,'验证','recitation-ui-'+Date.now());fs.mkdirSync(directory,{recursive:true});
  const driver=spawn(process.env.VOCAB_TEST_PYTHON||'python',[path.join(root,'src/tests/bridge_driver.py'),directory],
    {stdio:['pipe','pipe','inherit'],windowsHide:true,env:{...process.env,PYTHONIOENCODING:'utf-8'}});
  let resolveReady;const ready=new Promise(r=>resolveReady=r),pending=new Map();let sequence=0,browser;
  readline.createInterface({input:driver.stdout}).on('line',line=>{const d=JSON.parse(line);if(d.ready)resolveReady(d);else {pending.get(d.id)?.(d.result);pending.delete(d.id);}});
  try{
    const info=await ready;browser=await chromium.launch({channel:'msedge',headless:true});
    const page=await browser.newPage({viewport:{width:1160,height:900}});page.setDefaultTimeout(12000);
    const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
    await page.exposeFunction('nativeCall',(action,payload)=>new Promise(resolve=>{const id=++sequence;pending.set(id,resolve);driver.stdin.write(JSON.stringify({id,action,payload})+'\n');}));
    await page.addInitScript(()=>window.pywebview={api:{call:(action,payload)=>window.nativeCall(action,payload)}});
    const api=(action,payload={})=>page.evaluate(async p=>{const r=await window.pywebview.api.call(p.action,p.payload);if(!r.ok)throw Error(r.error);return r.data;},{action,payload});
    const boot=async()=>{await page.goto(info.url);await page.waitForFunction(()=>document.documentElement.dataset.appReady==='true');};
    const hidden=async()=>{await page.waitForFunction(()=>document.querySelectorAll('.recitation-flip').length>0 && document.querySelectorAll('.recitation-flip[aria-pressed=true]').length===0);assert.equal(await page.locator('.recitation-answer').allTextContents().then(a=>a.join('')),'');};
    await boot();
    await page.click('[data-nav=lookup]');await page.fill('#query','  in　terms   of  ');await page.click('#lookup-button');
    await page.waitForFunction(()=>document.getElementById('edit-word').value==='in terms of');
    assert.match(await page.inputValue('#edit-meaning'),/就/);await page.click('#save-button');
    await page.waitForFunction(()=>document.getElementById('lookup-feedback').textContent.includes('已保存'));
    const phrase=(await api('words',{search:'in terms of'}))[0];assert.equal(phrase.word,'in terms of');
    await page.fill('#query',' IN   TERMS OF ');await page.click('#lookup-button');
    await page.waitForFunction(()=>document.getElementById('lookup-feedback').textContent.includes('已有这个词'));
    assert.equal((await api('words',{search:'in terms of'})).length,1);
    await page.click('[data-nav=library]');await page.locator('.word-card').first().waitFor();
    const before=await api('bootstrap'),historyBefore=await api('history',{id:phrase.id});
    const themes=[];
    for(const theme of ['clean','paper','focus']){
      await page.selectOption('#theme-select',theme);await page.click('#recite-toggle');await page.locator('.recitation-flip').first().waitFor();await hidden();
      const flips=page.locator('.recitation-flip'),first=flips.nth(0),second=flips.nth(1);
      await first.click();assert.equal(await first.getAttribute('aria-pressed'),'true');assert.equal(await second.getAttribute('aria-pressed'),'false');
      assert.equal(await page.locator('#detail-dialog').evaluate(e=>e.open),false);
      await second.focus();await page.keyboard.press('Enter');assert.equal(await second.getAttribute('aria-pressed'),'true');
      await page.keyboard.press('Space');assert.equal(await second.getAttribute('aria-pressed'),'false');
      const nextTheme=theme==='focus'?'clean':'focus';await page.selectOption('#theme-select',nextTheme);
      assert.equal(await first.getAttribute('aria-pressed'),'true');await page.selectOption('#theme-select',theme);
      await page.locator('.recitation-detail').first().click();await page.locator('#detail-dialog').waitFor();
      await page.click('[data-close=detail-dialog]');assert.equal(await first.getAttribute('aria-pressed'),'true');
      await first.click();await hidden();await first.click();await page.click('#recite-reset');await hidden();
      await page.fill('#library-search','IN   TERMS OF');await page.waitForFunction(()=>document.querySelectorAll('.recitation-card').length===1);await hidden();
      await page.locator('.recitation-flip').click();assert.match(await page.locator('.recitation-answer').textContent(),/就/);
      await page.screenshot({path:path.join(directory,theme+'-phrase.png'),fullPage:true});
      await page.fill('#library-search','');await page.waitForFunction(()=>document.querySelectorAll('.recitation-card').length>1);await hidden();
      await page.locator('.recitation-flip').first().click();await page.selectOption('#sort-select','az');await hidden();
      await page.click('[data-filter=new]');await page.waitForTimeout(180);await hidden();
      await page.click('[data-filter=all]');await page.waitForTimeout(180);await hidden();
      await page.screenshot({path:path.join(directory,theme+'-hidden.png'),fullPage:true});
      await page.click('#table-view');await page.locator('#recitation-panel').waitFor({state:'hidden'});
      assert.equal(await page.locator('#recite-toggle').textContent(),'一键背诵');await page.locator('#word-table-wrap').waitFor();
      await page.click('#recite-toggle');await hidden();assert.equal(await page.locator('#word-table-wrap').isVisible(),false);
      await page.click('#recite-toggle');assert.equal(await page.locator('.recitation-card').count(),0);themes.push(theme);
    }
    const after=await api('bootstrap');assert.deepEqual(after.stats,before.stats);assert.deepEqual(after.questions,before.questions);
    assert.deepEqual(await api('history',{id:phrase.id}),historyBefore);
    const overflow=[];await page.click('#recite-toggle');
    for(const width of [760,1024,1440]){
      await page.setViewportSize({width,height:900});
      for(const theme of ['clean','paper','focus']){
        await page.selectOption('#theme-select',theme);await page.waitForTimeout(180);
        const bad=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2);
        if(bad)overflow.push({width,theme});
      }
    }
    await page.emulateMedia({reducedMotion:'reduce'});await page.locator('.recitation-flip').first().click();
    assert.equal(await page.locator('.recitation-answer').first().evaluate(e=>getComputedStyle(e).animationName),'none');
    await boot();await page.click('[data-nav=library]');await page.locator('.word-card').first().waitFor();
    assert.equal(await page.locator('.recitation-card').count(),0);assert.equal((await api('words',{search:'in terms of'})).length,1);
    assert.deepEqual(errors,[]);assert.deepEqual(overflow,[]);assert.deepEqual(requests,[]);
    const report={ok:true,themes,phrase_lookup_save_search_reopen:true,individual_keyboard_flip_and_reset:true,details_retained:true,no_learning_records_changed:true,table_exits_recitation:true,reload_exits_recitation:true,reduced_motion:true,errors,overflow,externalRequests:requests,directory};
    fs.writeFileSync(path.join(root,'验证','recitation-ui-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
  }finally{await browser?.close();driver.stdin.end();driver.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
