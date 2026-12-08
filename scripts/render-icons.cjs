// Renders src/icons/icon.svg to PNG sizes with Playwright: node scripts/render-icons.cjs
const { chromium } = require('playwright');
const fs = require('node:fs');
(async () => {
  const svg = fs.readFileSync('src/icons/icon.svg', 'utf8');
  const browser = await chromium.launch();
  for (const size of [16, 32, 48, 128]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}">`);
    await page.screenshot({ path: `src/icons/icon-${size}.png`, omitBackground: true });
    await page.close();
  }
  await browser.close();
})();
