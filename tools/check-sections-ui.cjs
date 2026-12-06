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

    await boot();await page.click('[data-nav=library]');await page.locator('.word-card').first().waitFor();
    assert.equal((await api('words',{section:'unassigned'})).length,12);
    await page.click('[data-nav=lookup]');await page.fill('#query','in terms of');await page.click('#lookup-button');
    await page.waitForFunction(()=>document.getElementById('edit-word').value==='in terms of');
    await page.check('#edit-section-reading');await page.check('#edit-section-writing');await page.click('#save-button');
    await page.waitForFunction(()=>document.getElementById('lookup-feedback').textContent.includes('已保存'));
    assert.deepEqual((await api('words',{search:'in terms of'}))[0].sections,['reading','writing']);
    await page.click('[data-nav=library]');await page.selectOption('#section-filter','writing');await page.selectOption('#kind-filter','phrase');
    await page.waitForFunction(()=>document.querySelectorAll('.word-card').length===1);
    assert.match(await page.locator('.word-card-title').textContent(),/in terms of/);
    await page.click('#recite-toggle');await page.locator('.recitation-flip').waitFor();await page.locator('.recitation-flip').click();
    assert.equal(await page.locator('.recitation-flip[aria-pressed=true]').count(),1);
    await page.click('#recite-toggle');await page.selectOption('#batch-section','reading');await page.click('#batch-sections');
    await page.locator('#confirm-dialog').waitFor();assert.match(await page.locator('#confirm-message').textContent(),/1 个词条/);
    await page.click('#confirm-no');assert.deepEqual((await api('words',{search:'in terms of'}))[0].sections,['reading','writing']);
    await page.click('#batch-sections');await page.click('#confirm-yes');
    await page.waitForFunction(()=>document.getElementById('library-empty').hidden===false);
    assert.deepEqual((await api('words',{search:'in terms of'}))[0].sections,['reading']);
    await page.selectOption('#section-filter','reading');await page.locator('.word-card').waitFor();
    await page.selectOption('#kind-filter','word');await page.locator('#library-empty').waitFor();
    await page.click('#reset-library');await page.waitForFunction(()=>document.querySelectorAll('.word-card').length===13);
    assert.equal(await page.inputValue('#section-filter'),'all');assert.equal(await page.inputValue('#kind-filter'),'all');
    const overflow=[];
    for(const theme of ['clean','paper','focus']){
      await page.selectOption('#theme-select',theme);await page.selectOption('#section-filter','reading');await page.selectOption('#kind-filter','phrase');
      await page.waitForFunction(()=>document.querySelectorAll('.word-card').length===1);
      await page.screenshot({path:path.join(directory,theme+'-sections.png'),fullPage:true});
      for(const width of [760,1024,1440]){await page.setViewportSize({width,height:900});
        if(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2))overflow.push({width,theme});}
    }
    await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.appReady==='true');await page.click('[data-nav=library]');
    await page.waitForFunction(()=>document.querySelectorAll('.word-card').length===1);
    assert.equal(await page.inputValue('#section-filter'),'reading');assert.equal(await page.inputValue('#kind-filter'),'phrase');
    await page.locator('.word-card').click();await page.click('#detail-edit');
    await page.waitForFunction(()=>document.getElementById('edit-word').value==='in terms of' && document.getElementById('edit-section-reading').checked);
    assert.equal(await page.isChecked('#edit-section-reading'),true);assert.equal(await page.isChecked('#edit-section-writing'),false);
    assert.deepEqual(errors,[]);assert.deepEqual(overflow,[]);assert.deepEqual(requests,[]);
    const report={ok:true,unassigned_migration:true,edit_two_sections:true,combined_phrase_filters:true,batch_cancel_and_apply:true,recitation:true,persistence:true,overflow,errors,directory};
    fs.writeFileSync(path.join(root,'验证','sections-ui-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
  }finally{await browser?.close();driver.stdin.end();driver.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
