/**
 * 交互回归校验：确保本次像素渲染改造没有影响任何既有交互。
 *
 * 覆盖：进图迎宾挥手 / 小蛇 2.5s 后钻出 / 走路与到达弹窗 / 广场回中心 /
 *       小蛇单蛇锁与回避 / Y 轴遮挡顺序 / 6 处地标热区 / 双模式切换 /
 *       走动与转身过程中的零闪白。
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

async function run() {
  let failures = 0;

  for (const [browserName, browserType, launchOptions] of BROWSERS) {
    for (const viewport of VIEWPORTS) {
      const results = [];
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

      // 1) 进图迎宾：300ms 延迟后进入 wave 状态
      await page.waitForTimeout(500);
      let current = await state(page);
      check(
        results,
        'entrance-wave',
        current.animation === 'wave',
        'animation=' + current.animation,
      );

      // 2) 挥手（300ms 延迟 + 1040ms 时长）结束后，小蛇再等 2.5s 钻出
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

      // 5) Y 轴遮挡：角色 / 小蛇的 z-index 跟随脚底 Y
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
      check(
        results,
        'y-axis-order',
        Math.abs(zOrder.characterZ - (10 + Math.round(zOrder.characterFeet))) <= 1 &&
          Math.abs(zOrder.petZ - (10 + Math.round(zOrder.petFeet))) <= 1,
        'characterZ=' +
          zOrder.characterZ +
          ' petZ=' +
          zOrder.petZ,
      );

      // 6) 点击地标：角色走路 -> 到达后弹窗打开
      await page.click('.map-building--skills');
      await page.waitForTimeout(260);
      current = await state(page);
      const walking = current.animation === 'walk';
      check(results, 'walk-state', walking, 'animation=' + current.animation);

      // 走路过程中小蛇退场（单蛇锁）
      const petDuringWalk = current.petState;
      check(
        results,
        'pet-retreat-on-walk',
        petDuringWalk === 'retreating' || petDuringWalk === 'hidden',
        'petState=' + petDuringWalk,
      );

      // 7) 走路过程零闪白：任意时刻都必须恰好有一张帧图可见且已解码
      let blank = 0;
      for (let i = 0; i < 8; i += 1) {
        const visible = await page.evaluate(() => {
          const frames = [...document.querySelectorAll('.map-character .map-sprite-frame')];
          const shown = frames.filter(
            (frame) => getComputedStyle(frame).visibility === 'visible',
          );
          return {
            count: shown.length,
            decoded: shown.every((frame) => frame.naturalWidth > 0),
          };
        });
        if (visible.count !== 1 || !visible.decoded) blank += 1;
        await page.waitForTimeout(90);
      }
      check(results, 'walk-no-blank-frame', blank === 0, 'blankFrames=' + blank);

      // 7b) 走路时帧号确实在推进（切帧动画真的在跑）
      const seenFrames = new Set();
      for (let i = 0; i < 10; i += 1) {
        const frame = await page.evaluate(() => {
          const frames = [...document.querySelectorAll('.map-character .map-sprite-frame')];
          const shown = frames.findIndex(
            (node) => getComputedStyle(node).visibility === 'visible',
          );
          return shown;
        });
        if (frame >= 0) seenFrames.add(frame);
        await page.waitForTimeout(70);
      }
      check(
        results,
        'walk-frames-advance',
        seenFrames.size >= 2,
        'distinctFrames=' + seenFrames.size,
      );

      // 8) 到达后弹出对应分区内容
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

      // 关闭弹窗
      await page.click('.cp-root button[aria-label], .cp-close, .cp-frame button');
      await page.waitForTimeout(400);

      // 9) 6 处地标热区齐全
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

      // 10) 广场按钮：回到中心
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

      // 11) 双模式切换：切到文字版简历，再切回来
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

      // 12) 小蛇重新出现（单蛇锁：切模式会重置，回来后重新钻出）
      await page.waitForTimeout(3200);
      current = await state(page);
      check(
        results,
        'pet-respawn',
        current.petState !== 'hidden',
        'petState=' + current.petState,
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
