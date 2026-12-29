import { test, expect } from '@playwright/test';

test('long title, cloud and account controls fit without header clipping', async ({ page }) => {
  await page.route('**/*', route => /^(localhost|127\.0\.0\.1)$/.test(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  await page.goto('/editor.html?sample=1');
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(page.locator('.header-actions .forge-account')).toHaveCount(1);
  await expect(page.locator('.document-heading [role=status]')).toHaveCount(1);
  await expect(page.locator('.app-header .export-menu:not(.browser-download) summary svg')).toHaveCount(1);
  await page.locator('#document-title').fill('Long title '.repeat(14));
  await page.locator('#document-title').press('Tab');
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await page.locator('.editor-title-row').evaluate(row => {
    const button = document.createElement('button');
    button.className = 'forge-sync-icon';
    row.append(button);
  });
  for (const width of [1280,720,480,375]) {
    await page.setViewportSize({ width, height:800 });
    const overflow = await page.locator('.app-header').evaluate(header => {
      const bounds = header.getBoundingClientRect();
      return [...header.querySelectorAll('.brand-name,#document-title,.save-state,.forge-sync-icon,.header-actions > button,.header-actions summary')]
        .filter(el => { const r = el.getBoundingClientRect(); return r.top < bounds.top || r.bottom > bounds.bottom || r.left < 0 || r.right > innerWidth || !r.width; })
        .map(el => el.id || el.className);
    });
    expect(overflow, String(width)).toEqual([]);
  }
  await page.locator('.forge-account summary').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.forge-account summary')).toBeFocused();
  await page.locator('.header-actions #settings,.header-actions #screenplay-settings').click();
  await expect(page.locator('.forge-about')).toContainText('Version');
});

test('avatar races, initials, badge order and cloud changes', async ({page})=>{
  await page.goto('/');
  await page.evaluate(async()=>{
    const {identity,paintCloud}=await import('/js/forge-ui-v1/shell.js');
    const pending=[];
    const summary=document.createElement('summary'), body=document.createElement('section');
    const owner=document.createElement('div');
    owner.id='account-fixture';
    document.body.append(owner);
    owner.append(summary,body);
    const account={user:{uid:'test'},profile:{displayName:'Alex Park',username:'alex',pictureFileId:'image',
      official:true,badges:['supporter','featuredCreator','moderator','earlySupporter','verified','developer','official','verified']},
      api:{managed:()=>new Promise(resolve=>pending.push(resolve))}};
    identity(summary,body,account);
    identity(summary,body,account);
    if(summary.textContent!=='AP') throw Error('Missing initials');
    const blob=await new Promise(resolve=>document.createElement('canvas').toBlob(resolve));
    pending[1](blob); pending[0](blob);
    const cloud=document.createElement('button');
    owner.append(cloud);
    paintCloud(cloud,'Synced');
    cloud.localDirty=true;
    paintCloud(cloud,'Synced');
  });
  const owner=page.locator('#account-fixture');
  await expect(owner.locator('img')).toHaveCount(1);
  await expect(owner.locator('[data-state=Pending]')).toHaveCount(1);
  expect(await owner.locator('.forge-badge').evaluateAll(nodes=>nodes.map(n=>n.title.split(' · ')[0])))
    .toEqual(['Official','Verified','Developer','Moderator','Early Supporter','Featured Creator','Supporter']);
});
