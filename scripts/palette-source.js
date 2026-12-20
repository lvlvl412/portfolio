/**
 * 在页面上下文中运行的工具：读源 PNG 像素并构造"合法颜色"判定。
 *
 * 合法颜色 = 源图自身的像素（含 alpha）叠加后能产生的颜色，
 * 因此判定为"非法"的像素一定是插值造出来的中间色。
 */

/** 读取若干 PNG 的全部不透明像素（含 alpha），去重。 */
async function readPixels(files) {
  const pixels = new Map();
  for (const file of files) {
    const image = new Image();
    image.src = '/assets/pixel/' + file;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < data.length; i += 4) {
      const key =
        data[i] + ',' + data[i + 1] + ',' + data[i + 2] + ',' + data[i + 3];
      pixels.set(key, [data[i], data[i + 1], data[i + 2], data[i + 3] / 255]);
    }
  }
  return [...pixels.values()];
}

function composite(fg, alpha, bg) {
  return [
    Math.round(alpha * fg[0] + (1 - alpha) * bg[0]),
    Math.round(alpha * fg[1] + (1 - alpha) * bg[1]),
    Math.round(alpha * fg[2] + (1 - alpha) * bg[2]),
  ];
}

/** 地表层：草地 / 土路 / 广场 / 路缘叠加出来的全部颜色。 */
function buildTerrainColors(terrainPixels) {
  const seen = new Set();
  const layer1 = [];
  const push = (rgb) => {
    const key = rgb.join(',');
    if (seen.has(key)) return;
    seen.add(key);
    layer1.push(rgb);
  };
  for (const pixel of terrainPixels) {
    if (pixel[3] === 1) push([pixel[0], pixel[1], pixel[2]]);
  }
  push([99, 199, 77]);

  const layer2 = [];
  for (const pixel of terrainPixels) {
    for (const bg of layer1) {
      const rgb = composite([pixel[0], pixel[1], pixel[2]], pixel[3], bg);
      const key = rgb.join(',');
      if (!seen.has(key)) {
        seen.add(key);
        layer2.push(rgb);
      }
    }
  }

  const layer3 = [];
  for (const pixel of terrainPixels) {
    for (const bg of layer2) {
      const rgb = composite([pixel[0], pixel[1], pixel[2]], pixel[3], bg);
      const key = rgb.join(',');
      if (!seen.has(key)) {
        seen.add(key);
        layer3.push(rgb);
      }
    }
  }

  const base = layer1.concat(layer2, layer3);

  // 路缘描边叠加（画在道路外沿的半透明色带）
  const curb = [];
  for (const bg of base) {
    curb.push(composite([76, 79, 40], 0.25, bg));
  }

  return { all: base.concat(curb), base: base };
}

/** 把颜色集合装进空间哈希，便于按容差查询。 */
function buildHash(colors) {
  const hash = new Map();
  for (const color of colors) {
    const key = (color[0] >> 3) + ',' + (color[1] >> 3) + ',' + (color[2] >> 3);
    let bucket = hash.get(key);
    if (!bucket) {
      bucket = [];
      hash.set(key, bucket);
    }
    bucket.push(color);
  }
  return hash;
}

function isAllowed(hash, r, g, b, tolerance) {
  const br = r >> 3;
  const bg = g >> 3;
  const bb = b >> 3;
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dg = -1; dg <= 1; dg += 1) {
      for (let db = -1; db <= 1; db += 1) {
        const bucket = hash.get((br + dr) + ',' + (bg + dg) + ',' + (bb + db));
        if (!bucket) continue;
        for (const color of bucket) {
          if (
            Math.abs(color[0] - r) <= tolerance &&
            Math.abs(color[1] - g) <= tolerance &&
            Math.abs(color[2] - b) <= tolerance
          ) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

/**
 * 按 alpha 分桶索引源像素：用于校验 canvas 后备像素是否"只含源像素"。
 * 8 位预乘 alpha 会让低透明度的回读值有几级误差，因此容差随 alpha 放大。
 */
function buildPixelIndex(pixels) {
  const index = new Map();
  for (const pixel of pixels) {
    const key = Math.round(pixel[3] * 255);
    let bucket = index.get(key);
    if (!bucket) {
      bucket = [];
      index.set(key, bucket);
    }
    bucket.push(pixel);
  }
  return index;
}

/** 判断一个像素是否就是某个源像素（允许预乘 alpha 的回读误差）。 */
function isSourcePixel(index, r, g, b, a) {
  const alpha = Math.round(a);
  for (let delta = -3; delta <= 3; delta += 1) {
    const bucket = index.get(alpha + delta);
    if (!bucket) continue;
    const tolerance = Math.max(2, Math.ceil(3 / Math.max(0.05, alpha / 255)));
    for (const pixel of bucket) {
      if (
        Math.abs(pixel[0] - r) <= tolerance &&
        Math.abs(pixel[1] - g) <= tolerance &&
        Math.abs(pixel[2] - b) <= tolerance
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 判断屏幕上的一个像素能否由"精灵像素叠在地表色上"得到。
 * 反解出隐含的背景色，再去地表色集合里查，避免枚举所有组合。
 */
function isActorPixelAllowed(terrainHash, spritePixels, r, g, b, tolerance) {
  for (const pixel of spritePixels) {
    const fr = pixel[0];
    const fgc = pixel[1];
    const fb = pixel[2];
    const a = pixel[3];

    if (a >= 0.999) {
      if (
        Math.abs(fr - r) <= tolerance &&
        Math.abs(fgc - g) <= tolerance &&
        Math.abs(fb - b) <= tolerance
      ) {
        return true;
      }
      continue;
    }

    const inv = 1 / (1 - a);
    const br = (r - a * fr) * inv;
    const bg = (g - a * fgc) * inv;
    const bb = (b - a * fb) * inv;
    if (
      isAllowed(
        terrainHash,
        Math.round(br),
        Math.round(bg),
        Math.round(bb),
        tolerance,
      )
    ) {
      return true;
    }
  }
  return false;
}
