// Offline browser test for cassette smart-discard selection.
const assert = require('node:assert/strict');
const { chromium } = require('../desktop/node_modules/playwright');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 880 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.abort());
    await page.setContent('<body class="desktop-mode user-mode"><main class="main-content"><section id="userInventoryManagementRoute"></section></main></body>');
    for (const file of ['styles.css', 'desktop/desktop.css']) await page.addStyleTag({ path: path.resolve(__dirname, '..', file) });
    for (const file of ['view.js', 'inventory_management.js']) await page.addScriptTag({ path: path.resolve(__dirname, '..', file) });
    await page.addScriptTag({ path: path.resolve(__dirname, '..', 'data/knowledge/encyclopedia/sky_curtains.js') });
    await page.evaluate(() => {
      window.fetch = async (url, options) => {
        if (url === '/inventory/status') return Response.json({
          config: { account: 'A' },
          account_profiles: [{ account: 'A', display_name: '模拟账号' }],
          native_risk: { acknowledged: true, enabled: true },
          state_action_job: { running: false },
        });
        if (url.startsWith('/inventory/snapshot?')) return Response.json({
          selected_source: 'native', sources: [{ id: 'native' }],
          inventory: { equipment: { source: { adapter: 'nte-native-v1' }, records: [
            { category: 'tape', instance_id: 'keep', name: '失落光芒', set_id: 'Suit6', is_discarded: false, is_locked: false, is_equipped: false, main_attributes: [{ name: '光属性异能伤害增强', value: 7.5 }] },
            { category: 'tape', instance_id: 'drop', name: '失落光芒', set_id: 'Suit6', is_discarded: false, is_locked: false, is_equipped: false, main_attributes: [{ name: '暗属性异能伤害增强', value: 7.5 }] },
            { category: 'tape', instance_id: 'hp', name: '失落光芒', set_id: 'Suit6', is_discarded: false, is_locked: false, is_equipped: false, main_attributes: [{ name: '生命值', value: 7.5 }] },
            { category: 'tape', instance_id: 'done', name: '失落光芒', set_id: 'Suit6', is_discarded: true, is_locked: false, is_equipped: false, main_attributes: [{ name: '暗属性异能伤害增强', value: 7.5 }] },
            { category: 'tape', instance_id: 'generic', name: '影之信条', set_id: 'Suit8', is_discarded: false, is_locked: false, is_equipped: false, main_attributes: [{ name: '暗属性异能伤害增强', value: 7.5 }] },
            { category: 'drive', instance_id: 'drive', name: '驱动', is_discarded: false, is_locked: false, is_equipped: false },
          ] } },
        });
        if (url.endsWith('/state-preview')) {
          window.previewBody = JSON.parse(options.body);
          return Response.json({ items: [{ name: '失落光芒', category: 'tape' }], total: 1, target: true, token: 'smart-token' });
        }
        if (url.endsWith('/state-start')) return Response.json({});
        throw new Error(url);
      };
      KekeInventoryManagement.render();
    });
    await page.waitForSelector('[data-bm-action="smart-discard"]');
    const smart = page.locator('[data-bm-action="smart-discard"]');
    assert.equal(await smart.isDisabled(), false);
    await smart.click();
    assert.deepEqual(await page.evaluate(() => window.previewBody.instance_ids), ['drop']);
    assert.match(await page.locator('.bm-confirm-dialog').innerText(), /1 件装备/);
    await page.locator('.bm-confirm-dialog [data-cancel]').click();
    assert.equal(await page.locator('[data-bm-card="drop"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-bm-kind="drive"]').click();
    assert.equal(await page.locator('[data-bm-action="smart-discard"]').count(), 0);
    assert.deepEqual(errors, []);
    console.log('Smart discard: mismatched damage main stat selected, matching/non-damage/already-discarded skipped, drive button hidden.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
