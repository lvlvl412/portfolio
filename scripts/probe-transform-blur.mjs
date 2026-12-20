/**
 * 受控实验：在同一页面、同一缩放下对比两种渲染方式。
 *
 * A) 旧写法：<img> 位于 transform: scale() 祖先内，且自身带 transform 动画
 * B) 新写法：<img> 位于 transform: scale() 祖先内，但自身没有任何 transform
 *
 * 统计两种结果里"源 PNG 调色板之外的像素"（= 双线性插值产生的中间色）。
 * 若假设成立，B 的插值像素应显著少于 A。
 */

import { chromium, webkit } from 'playwright';

const URL = process.env.VERIFY_URL || 'http://localhost:4173/';

const BROWSERS = [
  ['chromium', chromium, { channel: 'chromium' }],
  ['webkit', webkit, {}],
];

async function run() {
  for (const [browserName, browserType, launchOptions] of BROWSERS) {
    const browser = await browserType.launch(launchOptions);
    const context = await browser.newContext({
      viewport: { width: 1200, height: 800 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(URL, { waitUntil: 'networkidle' });

    await page.evaluate(() => {
      const host = document.createElement('div');
      host.id = 'probe-host';
      host.style.cssText =
        'position:fixed;left:0;top:0;width:1200px;height:800px;background:#63c74d;z-index:9999;';
      document.body.append(host);

      const sheet = '/assets/pixel/char_idle.png';

      // 祖先缩放容器（模拟 .map-stage）
      const stage = document.createElement('div');
      stage.style.cssText =
        'position:absolute;left:40px;top:40px;width:384px;height:240px;transform:scale(3.53);transform-origin:top left;image-rendering:crisp-edges;image-rendering:pixelated;';
      host.append(stage);

      // A) 旧写法：精灵条 + 自身 transform 动画
      const legacy = document.createElement('div');
      legacy.style.cssText = 'position:absolute;left:20px;top:20px;width:24px;height:24px;overflow:hidden;';
      const legacyImg = document.createElement('img');
      legacyImg.src = sheet;
      legacyImg.style.cssText =
        'position:absolute;left:0;top:0;width:216px;height:24px;max-width:none;image-rendering:crisp-edges;image-rendering:pixelated;animation:probe-slide 600ms steps(9) infinite;';
      const style = document.createElement('style');
      style.textContent =
        '@keyframes probe-slide { from { transform: translateX(0); } to { transform: translateX(-192px); } }';
      document.head.append(style);
      legacy.append(legacyImg);
      stage.append(legacy);

      // B) 新写法：逐帧独立 <img>，无 transform
      const modern = document.createElement('div');
      modern.style.cssText = 'position:absolute;left:60px;top:20px;width:24px;height:24px;overflow:hidden;';
      const modernImg = document.createElement('img');
      modernImg.src = sheet;
      modernImg.style.cssText =
        'position:absolute;left:-96px;top:0;max-width:none;image-rendering:crisp-edges;image-rendering:pixelated;';
      modern.append(modernImg);
      stage.append(modern);
    });

    await page.waitForTimeout(400);

    const boxes = await page.evaluate(() => {
      const stage = document.querySelector('#probe-host > div');
      const legacy = stage.children[0].getBoundingClientRect();
      const modern = stage.children[1].getBoundingClientRect();
      return {
        legacy: { x: legacy.x, y: legacy.y, width: legacy.width, height: legacy.height },
        modern: { x: modern.x, y: modern.y, width: modern.width, height: modern.height },
      };
    });

    const palette = await page.evaluate(async () => {
      const image = new Image();
      image.src = '/assets/pixel/char_idle.png';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < data.length; i += 4) {
        colors.add(data[i] + ',' + data[i + 1] + ',' + data[i + 2]);
      }
      return [...colors];
    });

    const analyze = async (rect) => {
      const shot = await page.screenshot({ clip: rect });
      return page.evaluate(
        async ({ shot: raw, colors }) => {
          const image = new Image();
          await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = reject;
            image.src = 'data:image/png;base64,' + raw;
          });
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
          const allowed = new Set(colors);
          const grass = '99,199,77';
          allowed.add(grass);
          let foreign = 0;
          let total = 0;
          const samples = new Set();
          for (let i = 0; i < data.length; i += 4) {
            const key = data[i] + ',' + data[i + 1] + ',' + data[i + 2];
            total += 1;
            if (!allowed.has(key)) {
              foreign += 1;
              if (samples.size < 5) samples.add(key);
            }
          }
          return {
            total,
            foreign,
            ratio: foreign / total,
            samples: [...samples],
          };
        },
        { shot: shot.toString('base64'), colors: palette },
      );
    };

    const legacyResult = await analyze(boxes.legacy);
    const modernResult = await analyze(boxes.modern);

    console.log(
      `[${browserName}] legacy (transform 动画 + transform 祖先): ` +
        `插值像素 ${legacyResult.foreign}/${legacyResult.total} ` +
        `(${(legacyResult.ratio * 100).toFixed(2)}%) ${legacyResult.samples.join(' ')}`,
    );
    console.log(
      `[${browserName}] modern (无 transform): ` +
        `插值像素 ${modernResult.foreign}/${modernResult.total} ` +
        `(${(modernResult.ratio * 100).toFixed(2)}%) ${modernResult.samples.join(' ')}`,
    );

    await browser.close();
  }
}

run();
