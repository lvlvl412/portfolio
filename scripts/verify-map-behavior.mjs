/**
 * 交互回归校验：确保本次像素渲染改造没有影响任何既有交互。
 *
 * 覆盖：进图迎宾挥手 / 150ms 悬停防抖 / 小蛇 2.5s 后钻出 / 走路与到达弹窗 /
 *       广场回中心 / 小蛇单蛇锁与门口避障换侧 / Y 轴遮挡顺序 / 6 处地标热区 /
 *       双模式切换 / 横竖屏重绘 / 走动过程中的零闪白 / 招牌高于 Actor canvas。
 *
 * 用法：npm run build && npx vite preview --port 4173
 *      node scripts/verify-map-behavior.mjs
 */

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

const BUILDINGS = [
  'intro',
  'projectA',
  'projectB',
  'skills',
  'honors',
  'contact',
];

function check(results, name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(
    (ok ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''),
  );
}

async function state(page) {
  return page.evaluate(() => {
    const character = document.querySelector('.map-character');
    const pet = document.querySelector('.map-pet');
    const panel = document.querySelector('.cp-root');
    const viewport = document.querySelector('.map-viewport');
    return {
      animation: character.dataset.animation,
      characterX: Number(character.dataset.x),
      characterY: Number(character.dataset.y),
      characterZ: Number(character.style.zIndex),
      characterFrame: Number(character.dataset.frame),
      petState: pet.dataset.state,
      petSide: pet.dataset.side,
      petX: Number(pet.dataset.x),
      petZ: Number(pet.style.zIndex),
      panelOpen: panel ? !panel.hidden : false,
      mapHidden: viewport.hidden,
      layoutMode: viewport.dataset.layoutMode,
    };
  });
}

async function actorOpaqueCount(page) {
  return page.evaluate(() => {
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
    const data = canvas.getContext('2d').getImageData(sx, sy, sw, sh).data;
    let opaque = 0;
    for (let p = 3; p < data.length; p += 4) {
      if (data[p] > 0) opaque += 1;
    }
    return opaque;
  });
}

async function run() {
  let failures = 0;

  for (const [browserName, browserType, launchOptions] of BROWSERS) {
    for (const viewport of VIEWPORTS) {
      const results = [];
      const browser = await browserType.launch(launchOptions);
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.dpr,
        hasTouch: viewport.dpr > 1,
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });

      await page.goto(URL, { waitUntil: 'networkidle' });
      await page.click('[data-action="enter-interactive"]');

      // 1) 进图迎宾：300ms 延迟后进入 wave 状态
      await page.waitForTimeout(500);
      let current = await state(page);
      check(
        results,
        'entrance-wave',
        current.animation === 'wave',
        'animation=' + current.animation,
      );

      // 2) 挥手结束后，小蛇再等 2.5s 钻出
      await page.waitForTimeout(3500);
      current = await state(page);
      const petAppeared =
        current.petState === 'emerging' || current.petState === 'idle';
      check(
        results,
        'pet-emerge',
        petAppeared,
        'petState=' + current.petState,
      );

      // 3) 小蛇稳定在 idle
      await page.waitForTimeout(700);
      current = await state(page);
      check(
        results,
        'pet-idle',
        current.petState === 'idle',
        'petState=' + current.petState,
      );

      // 4) 单蛇锁：地图上只有一只小蛇
      const petCount = await page.evaluate(
        () => document.querySelectorAll('.map-pet').length,
      );
      check(results, 'single-pet', petCount === 1, 'petNodes=' + petCount);

      // 5) Y 轴遮挡：脚底 Y 更大的一方热区层级更高，且绘制在 Actor canvas 上
      const zOrder = await page.evaluate(() => {
        const character = document.querySelector('.map-character');
        const pet = document.querySelector('.map-pet');
        return {
          characterZ: Number(character.style.zIndex),
          petZ: Number(pet.style.zIndex),
          characterFeet: Number(character.dataset.feetY),
          petFeet: Number(pet.dataset.feetY),
        };
      });
      const yOrderOk =
        zOrder.characterFeet !== zOrder.petFeet
          ? zOrder.characterFeet > zOrder.petFeet
            ? zOrder.characterZ > zOrder.petZ
            : zOrder.petZ > zOrder.characterZ
          : true;
      check(
        results,
        'y-axis-order',
        yOrderOk,
        'characterZ=' +
          zOrder.characterZ +
          ' petZ=' +
          zOrder.petZ +
          ' feet=' +
          zOrder.characterFeet +
          '/' +
          zOrder.petFeet,
      );

      // 6) 150ms 悬停防抖（仅桌面精细指针）
      if (viewport.dpr === 1) {
        await page.waitForTimeout(3200);
        current = await state(page);
        const box = await page.locator('.map-character').boundingBox();
        if (box && current.animation === 'idle') {
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.waitForTimeout(80);
          const early = await state(page);
          await page.waitForTimeout(120);
          const late = await state(page);
          check(
            results,
            'hover-dwell-150ms',
            early.animation !== 'wave' && late.animation === 'wave',
            'early=' + early.animation + ' late=' + late.animation,
          );
          await page.mouse.move(8, 8);
          await page.waitForTimeout(1200);
        } else {
          check(
            results,
            'hover-dwell-150ms',
            false,
            'character box missing or animation=' + current.animation,
          );
        }
      } else {
        check(results, 'hover-dwell-150ms', true, 'skipped on coarse pointer');
      }

      // 7) 点击地标：角色走路 -> 到达后弹窗打开
      await page.click('.map-building--skills');
      await page.waitForTimeout(260);
      current = await state(page);
      const walking = current.animation === 'walk';
      check(results, 'walk-state', walking, 'animation=' + current.animation);

      const petDuringWalk = current.petState;
      check(
        results,
        'pet-retreat-on-walk',
        petDuringWalk === 'retreating' || petDuringWalk === 'hidden',
        'petState=' + petDuringWalk,
      );

      // 8) 走路过程零闪白：Actor canvas 上角色像素始终存在
      let blank = 0;
      for (let i = 0; i < 8; i += 1) {
        const opaque = await actorOpaqueCount(page);
        if (opaque <= 0) blank += 1;
        await page.waitForTimeout(90);
      }
      check(results, 'walk-no-blank-frame', blank === 0, 'blankFrames=' + blank);

      // 9) 走路时帧号确实在推进
      const seenFrames = new Set();
      for (let i = 0; i < 10; i += 1) {
        const frame = await page.evaluate(() =>
          Number(document.querySelector('.map-character').dataset.frame),
        );
        if (Number.isFinite(frame)) seenFrames.add(frame);
        await page.waitForTimeout(70);
      }
      check(
        results,
        'walk-frames-advance',
        seenFrames.size >= 2,
        'distinctFrames=' + seenFrames.size,
      );

      // 10) 到达后弹出对应分区内容
      await page.waitForTimeout(1600);
      current = await state(page);
      check(
        results,
        'landmark-panel',
        current.panelOpen,
        'panelOpen=' + current.panelOpen,
      );
      const panelTitle = await page.evaluate(() => {
        const title = document.querySelector('.cp-frame h2, .cp-frame h3');
        return title ? title.textContent : '';
      });
      check(results, 'panel-title', panelTitle.length > 0, 'title=' + panelTitle);

      await page.click('.cp-root button[aria-label], .cp-close, .cp-frame button');
      await page.waitForTimeout(400);

      // 11) 门口避障：到达技能楼后小蛇重新出现，且落在角色左侧或右侧
      await page.waitForTimeout(3200);
      current = await state(page);
      const petOffset = Math.abs(current.petX - current.characterX);
      check(
        results,
        'pet-door-side',
        (current.petState === 'emerging' || current.petState === 'idle') &&
          (current.petSide === 'left' || current.petSide === 'right') &&
          petOffset >= 8,
        'petState=' +
          current.petState +
          ' side=' +
          current.petSide +
          ' dx=' +
          petOffset,
      );

      // 12) 招牌层级高于 Actor canvas，且技能楼招牌可点中
      const labelsOnTop = await page.evaluate(() => {
        const actor = document.querySelector('.map-actors-canvas');
        const labels = document.querySelector('.map-labels');
        const skills = document.querySelector('.map-label--skills');
        const actorZ = Number(getComputedStyle(actor).zIndex);
        const labelsZ = Number(getComputedStyle(labels).zIndex);
        const box = skills.getBoundingClientRect();
        const hit = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        return {
          actorZ,
          labelsZ,
          hitLabel: Boolean(hit && (hit === skills || skills.contains(hit))),
        };
      });
      check(
        results,
        'labels-above-actors',
        labelsOnTop.labelsZ > labelsOnTop.actorZ && labelsOnTop.hitLabel,
        'actorZ=' +
          labelsOnTop.actorZ +
          ' labelsZ=' +
          labelsOnTop.labelsZ +
          ' hitLabel=' +
          labelsOnTop.hitLabel,
      );

      // 13) 6 处地标热区齐全
      const buildingCount = await page.evaluate(
        () => document.querySelectorAll('.map-building').length,
      );
      const buildingIds = await page.evaluate(() =>
        [...document.querySelectorAll('.map-building')].map((node) =>
          node.dataset.building,
        ),
      );
      check(
        results,
        'six-landmarks',
        buildingCount === 6 &&
          BUILDINGS.every((id) => buildingIds.includes(id)),
        'count=' + buildingCount + ' ids=' + buildingIds.join(','),
      );

      // 14) 广场按钮：回到中心
      const beforePlaza = await state(page);
      await page.click('.map-plaza');
      await page.waitForTimeout(1800);
      current = await state(page);
      check(
        results,
        'plaza-return',
        current.animation === 'idle' && current.characterX !== beforePlaza.characterX,
        'x=' + current.characterX + ' (was ' + beforePlaza.characterX + ')',
      );

      // 15) 双模式切换：切到文字版简历，再切回来
      await page.click('.tb-btn--mode');
      await page.waitForTimeout(400);
      current = await state(page);
      check(
        results,
        'switch-to-text',
        current.mapHidden === true,
        'mapHidden=' + current.mapHidden,
      );
      await page.click('.tb-btn--mode');
      await page.waitForTimeout(600);
      current = await state(page);
      check(
        results,
        'switch-to-map',
        current.mapHidden === false && current.layoutMode !== '',
        'mapHidden=' + current.mapHidden + ' mode=' + current.layoutMode,
      );

      // 16) 小蛇重新出现
      await page.waitForTimeout(3200);
      current = await state(page);
      check(
        results,
        'pet-respawn',
        current.petState !== 'hidden',
        'petState=' + current.petState,
      );

      // 17) 横竖屏切换后地表 / 角色画布仍在，布局模式随之改变
      const swapped =
        viewport.width > viewport.height
          ? { width: viewport.height, height: viewport.width }
          : { width: viewport.height, height: viewport.width };
      await page.setViewportSize(swapped);
      await page.waitForTimeout(500);
      const afterRotate = await page.evaluate(() => {
        const viewportEl = document.querySelector('.map-viewport');
        const ground = document.querySelector('.map-ground');
        const actors = document.querySelector('.map-actors-canvas');
        const character = document.querySelector('.map-character');
        return {
          layoutMode: viewportEl.dataset.layoutMode,
          ground: Boolean(ground && ground.width > 0),
          actors: Boolean(actors && actors.width > 0),
          frame: character.dataset.frame,
        };
      });
      const expectedMode = swapped.width > swapped.height ? 'landscape' : 'portrait';
      check(
        results,
        'orientation-redraw',
        afterRotate.layoutMode === expectedMode &&
          afterRotate.ground &&
          afterRotate.actors,
        'mode=' + afterRotate.layoutMode + ' expected=' + expectedMode,
      );

      check(
        results,
        'no-runtime-errors',
        errors.length === 0,
        errors.join(' | '),
      );

      const failed = results.filter((result) => !result.ok).length;
      failures += failed;
      console.log(
        '--- ' +
          browserName +
          ' | ' +
          viewport.name +
          ': ' +
          (results.length - failed) +
          '/' +
          results.length +
          ' passed\n',
      );

      await browser.close();
    }
  }

  console.log(
    '\n' + (failures === 0 ? 'ALL BEHAVIOR CHECKS PASSED' : failures + ' CHECK(S) FAILED'),
  );
  process.exit(failures === 0 ? 0 : 1);
}

run();
