/**
 * 像素锐度自动校验。
 *
 * 判定分五项：
 * 1) terrain palette：地表 canvas 的后备像素必须全部来自源贴图的合法 alpha 合成，
 *    出现集合外的颜色即说明被插值糊化（直接读 canvas 像素，不受截图采样影响）；
 * 2) terrain device-align：canvas 的设备矩形必须正好等于后备尺寸且落在整数设备像素上，
 *    否则浏览器会对 canvas 再做一次缩放；
 * 3) actor palette：角色 / 小蛇区域里"源 PNG 无法合成出来"的颜色（= 插值中间色）；
 * 4) no-transform：角色 / 小蛇子树内不得出现任何 transform
 *    （WebKit 会把带 transform 的元素提升成独立合成层，该层不含父级栅格比例，
 *      合成时再按父级比例双线性放大，像素即被糊化）；
 * 5) no-blank-frame：连续帧里角色像素不得消失（零闪白）。
 *
 * 用法：npm run build && npx vite preview --port 4173
 *      node scripts/verify-pixel-sharpness.mjs
 */

import fs from 'node:fs';
import { chromium, webkit } from 'playwright';

const URL = process.env.VERIFY_URL || 'http://localhost:4173/';

const BROWSERS = [
  // channel: 'chromium' 使用完整 Chromium 构建（本机未安装 headless shell）
  ['chromium', chromium, { channel: 'chromium' }],
  ['webkit', webkit, {}],
];

const VIEWPORTS = [
  { name: 'desktop 1440x900 @1x', width: 1440, height: 900, dpr: 1 },
  { name: 'mobile 390x844 @3x', width: 390, height: 844, dpr: 3 },
];

const TERRAIN_FILES = ['tile_grass.png', 'tile_road.png', 'tile_plaza.png'];
const CHAR_FILES = ['char_idle.png', 'char_walk.png', 'char_wave.png'];
const PET_FILES = [
  'pet_python_emerge.png',
  'pet_python_idle.png',
  'pet_python_retreat.png',
];
const TOLERANCE = 3;
const PALETTE_SOURCE = fs.readFileSync('scripts/palette-source.js', 'utf8');

/**
 * 地表校验：直接读 canvas 的后备像素。
 * 1) 调色板纯净度：每个像素都必须来自源贴图的合法 alpha 合成；
 * 2) 设备像素对齐：设备矩形必须等于后备尺寸且落在整数设备像素上。
 */
async function checkGroundCanvas(page, { terrainFiles, tolerance }) {
  return page.evaluate(
    async ({ terrainFiles, tolerance, source }) => {
      const factory = new Function(
        source +
          '\nreturn { readPixels, buildTerrainColors, buildHash, isAllowed, buildPixelIndex, isSourcePixel };',
      );
      const helpers = factory();

      const canvas = document.querySelector('.map-ground');
      if (!canvas) return { skipped: true };

      const terrainPixels = await helpers.readPixels(terrainFiles);
      const terrain = helpers.buildTerrainColors(terrainPixels);
      const terrainHash = helpers.buildHash(terrain.all);

      const context = canvas.getContext('2d');
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;

      // canvas 后备像素必须全部来自源贴图的合法 alpha 合成（含路缘色带）
      let foreign = 0;
      let total = 0;
      const samples = new Set();
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3] / 255;
        const r = Math.round(alpha * data[i] + (1 - alpha) * 99);
        const g = Math.round(alpha * data[i + 1] + (1 - alpha) * 199);
        const b = Math.round(alpha * data[i + 2] + (1 - alpha) * 77);
        total += 1;
        if (!helpers.isAllowed(terrainHash, r, g, b, tolerance)) {
          foreign += 1;
          if (samples.size < 6) samples.add(r + ',' + g + ',' + b);
        }
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const deviceWidth = rect.width * dpr;
      const deviceHeight = rect.height * dpr;

      return {
        foreign,
        total,
        samples: [...samples],
        smoothing: context.imageSmoothingEnabled,
        backing: { width: canvas.width, height: canvas.height },
        deviceRect: {
          width: deviceWidth,
          height: deviceHeight,
          left: rect.left * dpr,
          top: rect.top * dpr,
        },
        aligned:
          Math.abs(deviceWidth - canvas.width) < 0.02 &&
          Math.abs(deviceHeight - canvas.height) < 0.02 &&
          Math.abs(rect.left * dpr - Math.round(rect.left * dpr)) < 0.02 &&
          Math.abs(rect.top * dpr - Math.round(rect.top * dpr)) < 0.02,
      };
    },
    { terrainFiles, tolerance: TOLERANCE, source: PALETTE_SOURCE },
  );
}

/** 统计截图里的插值中间色（源 PNG 无法合成出来的颜色）。 */
async function analyzeShot(page, buffer, { terrainFiles, spriteFiles, tolerance }) {
  return page.evaluate(
    async ({ shot, terrainFiles, spriteFiles, tolerance, source }) => {
      const factory = new Function(
        source +
          '\nreturn { readPixels, buildTerrainColors, buildHash, isAllowed, isActorPixelAllowed };',
      );
      const helpers = factory();

      const terrainPixels = await helpers.readPixels(terrainFiles);
      const spritePixels = await helpers.readPixels(spriteFiles);
      const terrain = helpers.buildTerrainColors(terrainPixels);
      const terrainHash = helpers.buildHash(terrain.all);

      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = 'data:image/png;base64,' + shot;
      });
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;

      let actorForeign = 0;
      let total = 0;
      const samples = new Set();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        total += 1;
        if (
          !helpers.isActorPixelAllowed(
            terrainHash,
            spritePixels,
            r,
            g,
            b,
            tolerance,
          )
        ) {
          actorForeign += 1;
          if (samples.size < 6) samples.add(r + ',' + g + ',' + b);
        }
      }
      return {
        width: canvas.width,
        height: canvas.height,
        total,
        actorForeign,
        samples: [...samples],
      };
    },
    {
      shot: buffer.toString('base64'),
      terrainFiles,
      spriteFiles,
      tolerance: TOLERANCE,
      source: PALETTE_SOURCE,
    },
  );
}

/** 结构断言：角色 / 小蛇子树内不得出现 transform。 */
async function checkNoTransform(page) {
  return page.evaluate(() => {
    const roots = [
      document.querySelector('.map-character'),
      document.querySelector('.map-pet'),
    ].filter(Boolean);
    const offenders = [];
    for (const root of roots) {
      for (const node of [root, ...root.querySelectorAll('*')]) {
        const transform = getComputedStyle(node).transform;
        if (transform && transform !== 'none') {
          offenders.push((node.className || node.tagName) + ': ' + transform);
        }
      }
    }
    const stage = document.querySelector('.map-stage');
    return {
      offenders,
      stageImageRendering: getComputedStyle(stage).imageRendering,
    };
  });
}

function tag(status, browserName, viewport, label, detail) {
  console.log(
    status + ' [' + browserName + ' | ' + viewport.name + '] ' + label + detail,
  );
}

async function run() {
  let failures = 0;

  for (const [browserName, browserType, launchOptions] of BROWSERS) {
    for (const viewport of VIEWPORTS) {
      const browser = await browserType.launch(launchOptions);
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.dpr,
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });

      await page.goto(URL, { waitUntil: 'networkidle' });
      await page.click('[data-action="enter-interactive"]');
      // 进图迎宾挥手（300ms 延迟 + 1040ms 时长）后再等小蛇钻出（2.5s）
      await page.waitForTimeout(5200);

      const hasGround = await page.evaluate(() =>
        Boolean(document.querySelector('.map-ground')),
      );

      // ---- 1) 地表：canvas 后备像素 ----
      if (hasGround) {
        const ground = await checkGroundCanvas(page, {
          terrainFiles: TERRAIN_FILES,
          tolerance: TOLERANCE,
        });
        const pure = ground.foreign === 0;
        if (!pure) failures += 1;
        tag(
          pure ? 'PASS' : 'FAIL',
          browserName,
          viewport,
          'terrain palette: ',
          '插值像素 ' +
            ground.foreign +
            '/' +
            ground.total +
            (ground.samples.length ? ' samples=' + ground.samples.join(' ') : ''),
        );

        const aligned = ground.aligned && ground.smoothing === false;
        if (!aligned) failures += 1;
        tag(
          aligned ? 'PASS' : 'FAIL',
          browserName,
          viewport,
          'terrain device-align: ',
          'backing=' +
            ground.backing.width +
            'x' +
            ground.backing.height +
            ' deviceRect=' +
            ground.deviceRect.width.toFixed(3) +
            'x' +
            ground.deviceRect.height.toFixed(3) +
            ' smoothing=' +
            ground.smoothing,
        );
      } else {
        tag(
          'SKIP',
          browserName,
          viewport,
          'terrain: ',
          '未找到 .map-ground canvas',
        );
      }

      // ---- 2) 角色 / 小蛇的插值中间色统计 ----
      const actors = await page.evaluate(() => {
        const character = document.querySelector('.map-character');
        const pet = document.querySelector('.map-pet');
        const characterBox = character.getBoundingClientRect();
        const petBox = pet.getBoundingClientRect();
        const petVisible =
          pet.dataset.state !== 'hidden' && petBox.width > 0 && petBox.height > 0;
        return {
          petState: pet.dataset.state,
          petVisible,
          character: {
            x: characterBox.left,
            y: characterBox.top,
            width: characterBox.width,
            height: characterBox.height,
          },
          pet: {
            x: petBox.left,
            y: petBox.top,
            width: petBox.width,
            height: petBox.height,
          },
        };
      });

      const left = Math.min(
        actors.character.x,
        actors.petVisible ? actors.pet.x : actors.character.x,
      );
      const top = Math.min(
        actors.character.y,
        actors.petVisible ? actors.pet.y : actors.character.y,
      );
      const actorClip = {
        x: left,
        y: top,
        width:
          Math.max(
            actors.character.x + actors.character.width,
            actors.petVisible ? actors.pet.x + actors.pet.width : 0,
          ) - left,
        height:
          Math.max(
            actors.character.y + actors.character.height,
            actors.petVisible ? actors.pet.y + actors.pet.height : 0,
          ) - top,
      };

      const actorShot = await page.screenshot({ clip: actorClip });
      const analysis = await analyzeShot(page, actorShot, {
        terrainFiles: TERRAIN_FILES,
        spriteFiles: [...CHAR_FILES, ...PET_FILES],
        tolerance: TOLERANCE,
      });
      const actorRatio = analysis.actorForeign / Math.max(1, analysis.total);
      const actorSharp = actorRatio < 0.02;
      if (!actorSharp) failures += 1;
      tag(
        actorSharp ? 'PASS' : 'FAIL',
        browserName,
        viewport,
        'actor palette: ',
        '插值像素 ' +
          analysis.actorForeign +
          '/' +
          analysis.total +
          ' (' +
          (actorRatio * 100).toFixed(3) +
          '%)' +
          (analysis.samples.length ? ' samples=' + analysis.samples.join(' ') : ''),
      );

      // ---- 3) 结构断言：角色 / 小蛇子树内没有 transform ----
      const structure = await checkNoTransform(page);
      const noTransform = structure.offenders.length === 0;
      if (!noTransform) failures += 1;
      tag(
        noTransform ? 'PASS' : 'FAIL',
        browserName,
        viewport,
        'no-transform: ',
        'stageImageRendering=' +
          structure.stageImageRendering +
          (structure.offenders.length
            ? ' offenders=' + structure.offenders.join(' | ')
            : ''),
      );

      // ---- 4) 零闪白：连续帧里角色像素不能消失 ----
      const charSamples = [];
      for (let i = 0; i < 14; i += 1) {
        const shot = await page.screenshot({ clip: actors.character });
        const count = await page.evaluate(
          async ({ shot: raw }) => {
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
            let dark = 0;
            for (let i = 0; i < data.length; i += 4) {
              // 角色配色以深色为主：统计明显深于草地的像素作为"角色在场"的证据
              if (data[i] < 160 && data[i + 1] < 160) dark += 1;
            }
            return dark;
          },
          { shot: shot.toString('base64') },
        );
        charSamples.push(count);
        await page.waitForTimeout(55);
      }

      const minCharPixels = Math.min(...charSamples);
      const noFlash = minCharPixels > 0;
      if (!noFlash) failures += 1;
      tag(
        noFlash ? 'PASS' : 'FAIL',
        browserName,
        viewport,
        'no-blank-frame: ',
        'minCharacterPixels=' +
          minCharPixels +
          ' petState=' +
          actors.petState,
      );

      if (errors.length) {
        failures += 1;
        tag(
          'FAIL',
          browserName,
          viewport,
          'runtime errors: ',
          errors.join(' | '),
        );
      }

      await browser.close();
    }
  }

  console.log(
    '\n' + (failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'),
  );
  process.exit(failures === 0 ? 0 : 1);
}

run();
