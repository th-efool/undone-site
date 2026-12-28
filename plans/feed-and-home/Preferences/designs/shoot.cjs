const { chromium } = require(process.env.LOCALAPPDATA + '/npm-cache/_npx/9833c18b2d85bc59/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('file:///' + process.cwd().replace(/\\/g, '/') + '/plans/feed-and-home/Preferences/designs/designs.html');
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(1200);
  for (const id of ['hub', 'feed', 'feed-more', 'queue', 'home', 'social', 'notifications', 'phone', 'components', 'notes']) {
    await p.locator('#' + id).screenshot({ path: `plans/feed-and-home/Preferences/designs/${id}.png` });
  }
  await b.close();
  console.log('SHOOT_OK');
})();
