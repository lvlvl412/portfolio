/**
 * 像素锐度自动校验。
 *
 * 判定：
 * 1) terrain palette：地表 canvas 后备像素必须全部来自源贴图的合法合成；
 * 2) terrain device-align：canvas 设备矩形必须等于后备尺寸且落在整数设备像素上；
 * 3) terrain paint path：地表绘制不得对地图 canvas 做 drawImage / createPattern 放大，
 *    必须走 putImageData；
 * 4) actor canvas：角色 / 小蛇由 1:1 物理像素 Actor canvas 以整数 fillRect 绘制，
 *    DOM 中零动画节点、零 CSS @keyframes、零 transform 祖先；
 * 5) actor palette：Actor canvas 不透明像素必须来自源精灵色；
 * 6) labels-above-actors：地标招牌层级高于 Actor canvas；
 * 7) no-blank-frame：连续采样中角色像素不得消失。
 *
 * 用法：npm run build && npx vite preview --port 4173
 *      node scripts/verify-pixel-sharpness.mjs
 */

import fs from 'node:fs';
import { chromium, webkit } from 'playwright';

const URL = process.env.VERIFY_URL || 'http://localhost:4173/';

const BROWSERS = [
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

const AUDIT_INIT = () => {
  const audit = {
    groundScaledDraws: 0,
    groundCreatePattern: 0,
    groundPutImageData: 0,
    actorScaledDraws: 0,
    actorFillRect: 0,
    actorNonIntegerFill: 0,
  };
  window.__pixelAudit = audit;

  const proto = CanvasRenderingContext2D.prototype;
  const originalDrawImage = proto.drawImage;
  const originalCreatePattern = proto.createPattern;
  const originalPutImageData = proto.putImageData;
  const originalFillRect = proto.fillRect;

  function isMapCanvas(canvas, className) {
    return canvas && canvas.classList && canvas.classList.contains(className);
  }

  proto.drawImage = function (...args) {
    const canvas = this.canvas;
    if (isMapCanvas(canvas, 'map-ground') || isMapCanvas(canvas, 'map-actors-canvas')) {
      let scaled = false;
      if (args.length >= 8) {
        scaled = args[3] !== args[6] || args[4] !== args[7];
      } else if (args.length >= 4) {
        const image = args[0];
        const dw = args[3];
        const dh = args[4];
        const sw = image && (image.naturalWidth || image.width);
        const sh = image && (image.naturalHeight || image.height);
        scaled = dw !== sw || dh !== sh;
      }
      if (scaled) {
        if (isMapCanvas(canvas, 'map-ground')) audit.groundScaledDraws += 1;
        else audit.actorScaledDraws += 1;
      }
    }
    return originalDrawImage.apply(this, args);
  };

  proto.createPattern = function (...args) {
    if (isMapCanvas(this.canvas, 'map-ground')) audit.groundCreatePattern += 1;
    return originalCreatePattern.apply(this, args);
  };

  proto.putImageData = function (...args) {
    if (isMapCanvas(this.canvas, 'map-ground')) audit.groundPutImageData += 1;
    return originalPutImageData.apply(this, args);
  };

  proto.fillRect = function (x, y, w, h) {
    if (isMapCanvas(this.canvas, 'map-actors-canvas')) {
      audit.actorFillRect += 1;
      if (![x, y, w, h].every((value) => Number.isInteger(value))) {
        audit.actorNonIntegerFill += 1;
      }
    }
    return originalFillRect.call(this, x, y, w, h);
  };
};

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
        paintMode: canvas.dataset.paintMode,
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

async function checkActorCanvas(page, { spriteFiles, tolerance }) {
  return page.evaluate(
    async ({ spriteFiles, tolerance, source }) => {
      const factory = new Function(
        source + '\nreturn { readPixels, buildPixelIndex, isSourcePixel };',
      );
      const helpers = factory();
      const canvas = document.querySelector('.map-actors-canvas');
      if (!canvas) return { skipped: true };

      const spritePixels = await helpers.readPixels(spriteFiles);
      const index = helpers.buildPixelIndex(spritePixels);
      const context = canvas.getContext('2d');
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;

      let opaque = 0;
      let foreign = 0;
      const samples = new Set();
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        opaque += 1;
        if (!helpers.isSourcePixel(index, data[i], data[i + 1], data[i + 2], data[i + 3])) {
          foreign += 1;
          if (samples.size < 6) {
            samples.add(data[i] + ',' + data[i + 1] + ',' + data[i + 2] + ',' + data[i + 3]);
          }
        }
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      return {
        opaque,
        foreign,
        samples: [...samples],
        paintMode: canvas.dataset.paintMode,
        aligned:
          Math.abs(rect.width * dpr - canvas.width) < 0.02 &&
          Math.abs(rect.height * dpr - canvas.height) < 0.02,
        backing: { width: canvas.width, height: canvas.height },
      };
    },
    {
      spriteFiles,
      tolerance: TOLERANCE,
      source: PALETTE_SOURCE,
    },
  );
}

async function checkStructure(page) {
  return page.evaluate(() => {
    const actorCanvas = document.querySelector('.map-actors-canvas');
    const labels = document.querySelector('.map-labels');
    const character = document.querySelector('.map-character');
    const pet = document.querySelector('.map-pet');
    const spriteFrames = document.querySelectorAll('.map-sprite-frame, .map-sprite-set');
    const keyframeStyles = [...document.querySelectorAll('style')].filter((style) =>
      /@keyframes\s+(character|pet)-/.test(style.textContent || ''),
    );

    function transformAncestors(node) {
      const offenders = [];
      let current = node;
      while (current && current !== document.documentElement) {
        const transform = getComputedStyle(current).transform;
        if (transform && transform !== 'none') {
          offenders.push((current.className || current.tagName) + ': ' + transform);
        }
        current = current.parentElement;
      }
      return offenders;
    }

    const actorZ = actorCanvas ? Number(getComputedStyle(actorCanvas).zIndex) : -1;
    const labelsZ = labels ? Number(getComputedStyle(labels).zIndex) : -1;
    const honors = document.querySelector('.map-label--honors');
    let honorsOnTop = false;
    if (honors) {
      const box = honors.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      honorsOnTop = Boolean(hit && (hit === honors || honors.contains(hit)));
    }

    return {
      spriteFrameCount: spriteFrames.length,
      keyframeStyleCount: keyframeStyles.length,
      actorAncestors: actorCanvas ? transformAncestors(actorCanvas) : ['missing-actor-canvas'],
      characterAncestors: character ? transformAncestors(character) : ['missing-character'],
      petAncestors: pet ? transformAncestors(pet) : ['missing-pet'],
      actorZ,
      labelsZ,
      labelsAboveActors: labelsZ > actorZ,
      honorsOnTop,
      hasActorCanvas: Boolean(actorCanvas),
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
      await context.addInitScript(AUDIT_INIT);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });

      await page.goto(URL, { waitUntil: 'networkidle' });
      await page.click('[data-action="enter-interactive"]');
      await page.waitForTimeout(5200);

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

      const audit = await page.evaluate(() => window.__pixelAudit);
      const paintPath =
        ground.paintMode === 'putImageData' &&
        audit.groundPutImageData > 0 &&
        audit.groundScaledDraws === 0 &&
        audit.groundCreatePattern === 0;
      if (!paintPath) failures += 1;
      tag(
        paintPath ? 'PASS' : 'FAIL',
        browserName,
        viewport,
        'terrain putImageData: ',
        'putImageData=' +
          audit.groundPutImageData +
          ' scaledDrawImage=' +
          audit.groundScaledDraws +
          ' createPattern=' +
          audit.groundCreatePattern,
      );

      const actors = await checkActorCanvas(page, {
        spriteFiles: [...CHAR_FILES, ...PET_FILES],
        tolerance: TOLERANCE,
      });
      const actorPaint =
        actors.paintMode === 'fillRect' &&
        actors.aligned &&
        actors.opaque > 0 &&
        actors.foreign === 0 &&
        audit.actorScaledDraws === 0 &&
        audit.actorFillRect > 0 &&
        audit.actorNonIntegerFill === 0;
      if (!actorPaint) failures += 1;
      tag(
        actorPaint ? 'PASS' : 'FAIL',
        browserName,
        viewport,
        'actor canvas fillRect: ',
        'opaque=' +
          actors.opaque +
          ' foreign=' +
          actors.foreign +
          ' fillRect=' +
          audit.actorFillRect +
          ' nonInteger=' +
          audit.actorNonIntegerFill +
          (actors.samples.length ? ' samples=' + actors.samples.join(' ') : ''),
      );

      const structure = await checkStructure(page);
      const noAnimDom =
        structure.hasActorCanvas &&
        structure.spriteFrameCount === 0 &&
        structure.keyframeStyleCount === 0 &&
        structure.actorAncestors.length === 0 &&
        structure.characterAncestors.length === 0 &&
        structure.petAncestors.length === 0;
      if (!noAnimDom) failures += 1;
      tag(
        noAnimDom ? 'PASS' : 'FAIL',
        browserName,
        viewport,
        'no-css-actor-animation: ',
        'frames=' +
          structure.spriteFrameCount +
          ' keyframes=' +
          structure.keyframeStyleCount +
          ' actorAncestors=' +
          structure.actorAncestors.join('|') +
          ' characterAncestors=' +
          structure.characterAncestors.join('|'),
      );

      const labelsOk = structure.labelsAboveActors && structure.honorsOnTop;
      if (!labelsOk) failures += 1;
      tag(
        labelsOk ? 'PASS' : 'FAIL',
        browserName,
        viewport,
        'labels-above-actors: ',
        'actorZ=' +
          structure.actorZ +
          ' labelsZ=' +
          structure.labelsZ +
          ' honorsOnTop=' +
          structure.honorsOnTop,
      );

      const charSamples = [];
      for (let i = 0; i < 14; i += 1) {
        const count = await page.evaluate(() => {
          const canvas = document.querySelector('.map-actors-canvas');
          const character = document.querySelector('.map-character');
          if (!canvas || !character) return 0;
          const canvasRect = canvas.getBoundingClientRect();
          const charRect = character.getBoundingClientRect();
          const dpr = window.devicePixelRatio || 1;
          const sx = Math.max(0, Math.floor((charRect.left - canvasRect.left) * dpr));
          const sy = Math.max(0, Math.floor((charRect.top - canvasRect.top) * dpr));
          const sw = Math.max(1, Math.round(charRect.width * dpr));
          const sh = Math.max(1, Math.round(charRect.height * dpr));
          const context = canvas.getContext('2d');
          const data = context.getImageData(sx, sy, sw, sh).data;
          let opaque = 0;
          for (let p = 3; p < data.length; p += 4) {
            if (data[p] > 0) opaque += 1;
          }
          return opaque;
        });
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
        'minCharacterPixels=' + minCharPixels,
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
