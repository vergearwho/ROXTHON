import * as THREE from 'three';

export interface TempleMaterialSuite {
  readonly roofColorMap: THREE.CanvasTexture;
  readonly roofBumpMap: THREE.CanvasTexture;
  readonly woodColorMap: THREE.CanvasTexture;
  readonly lacquerRedMap: THREE.CanvasTexture;
  readonly plasterWallMap: THREE.CanvasTexture;
  readonly bambooColorMap: THREE.CanvasTexture;
  readonly bambooLeafMap: THREE.CanvasTexture;
  readonly sakuraCanopyMap: THREE.CanvasTexture;
  readonly pineCanopyMap: THREE.CanvasTexture;
  readonly gravelColorMap: THREE.CanvasTexture;
  readonly gravelBumpMap: THREE.CanvasTexture;
  readonly shojiColorMap: THREE.CanvasTexture;
  readonly duelMarkingsMap: THREE.CanvasTexture;
  readonly petalMap: THREE.CanvasTexture;
  readonly lanternGlowMap: THREE.CanvasTexture;
  readonly groundPoolGlowMap: THREE.CanvasTexture;
  readonly mistRibbonMap: THREE.CanvasTexture;
  readonly farMountainMap: THREE.CanvasTexture;
  readonly midForestMap: THREE.CanvasTexture;
  readonly distantPagodaMap: THREE.CanvasTexture;
  readonly cloudBandMap: THREE.CanvasTexture;
  readonly sakuraBranchMap: THREE.CanvasTexture;
  readonly fallbackStoneColorMap: THREE.CanvasTexture;
  readonly fallbackStoneBumpMap: THREE.CanvasTexture;
  readonly dispose: () => void;
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function createFallbackStoneTextures(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = seeded(4011);
  const color = makeCanvas(size, size);
  const bump = makeCanvas(size, size);

  if (color.ctx && bump.ctx) {
    color.ctx.fillStyle = '#1b1f26';
    color.ctx.fillRect(0, 0, size, size);
    bump.ctx.fillStyle = '#181818';
    bump.ctx.fillRect(0, 0, size, size);

    const rows = 4;
    const cols = 4;
    const cellW = size / cols;
    const cellH = size / rows;
    const gap = 6;

    for (let r = 0; r < rows; r += 1) {
      const offsetX = r % 2 === 1 ? cellW * 0.5 : 0;
      for (let c = -1; c <= cols; c += 1) {
        const x = c * cellW + offsetX + gap * 0.5;
        const y = r * cellH + gap * 0.5;
        const w = cellW - gap;
        const h = cellH - gap;

        const base = 74 + Math.floor((rand() - 0.5) * 18);
        color.ctx.fillStyle = `rgb(${base + 2}, ${base}, ${base + 4})`;
        color.ctx.fillRect(x, y, w, h);

        const bumpVal = 192 + Math.floor((rand() - 0.5) * 24);
        bump.ctx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`;
        bump.ctx.fillRect(x, y, w, h);
      }
    }
  }

  const colorMap = new THREE.CanvasTexture(color.canvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(6, 4.2);
  colorMap.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump.canvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 4.2);

  return { colorMap, bumpMap };
}

function createRoofTileTextures(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const rand = seeded(2143);
  const color = makeCanvas(size, size);
  const bump = makeCanvas(size, size);

  if (color.ctx && bump.ctx) {
    color.ctx.fillStyle = '#151922';
    color.ctx.fillRect(0, 0, size, size);
    bump.ctx.fillStyle = '#242424';
    bump.ctx.fillRect(0, 0, size, size);

    const cols = 10;
    const rows = 8;
    const cw = size / cols;
    const rh = size / rows;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const x = c * cw;
        const y = r * rh;
        const mossTint = rand() > 0.84 ? 8 : 0;
        const grad = color.ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, '#10141c');
        grad.addColorStop(0.42, `rgb(${44 + mossTint}, ${52 + mossTint}, ${66})`);
        grad.addColorStop(0.72, `rgb(${28 + mossTint}, ${34 + mossTint}, ${46})`);
        grad.addColorStop(1, '#0e1218');
        color.ctx.fillStyle = grad;
        color.ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);

        const bGrad = bump.ctx.createLinearGradient(x, y, x + cw, y);
        bGrad.addColorStop(0, '#1c1c1c');
        bGrad.addColorStop(0.5, '#f0f0f0');
        bGrad.addColorStop(1, '#181818');
        bump.ctx.fillStyle = bGrad;
        bump.ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);

        // Tile overlap shadow lip
        color.ctx.fillStyle = 'rgba(6, 8, 12, 0.72)';
        color.ctx.fillRect(x, y + rh - 3, cw, 3);
        bump.ctx.fillStyle = '#121212';
        bump.ctx.fillRect(x, y + rh - 2, cw, 2);
      }
    }
  }

  const colorMap = new THREE.CanvasTexture(color.canvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(4, 2);
  colorMap.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump.canvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 2);

  return { colorMap, bumpMap };
}

function createWoodTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = seeded(8871);
  if (ctx) {
    ctx.fillStyle = '#2d1e17';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 3) {
      const shade = Math.floor((rand() - 0.5) * 16);
      ctx.fillStyle = `rgb(${46 + shade}, ${31 + Math.floor(shade * 0.7)}, ${24 + Math.floor(shade * 0.5)})`;
      ctx.fillRect(0, y, 256, 2 + (rand() > 0.7 ? 1 : 0));
    }
    ctx.fillStyle = 'rgba(10, 6, 4, 0.45)';
    for (let p = 0; p < 4; p += 1) {
      ctx.fillRect(0, p * 64, 256, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLacquerRedTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = seeded(3301);
  if (ctx) {
    // Rich deep urushi vermilion timber grain — resists washing out to salmon under sunset lighting.
    const baseGrad = ctx.createLinearGradient(0, 0, 0, 256);
    baseGrad.addColorStop(0, '#441210');
    baseGrad.addColorStop(0.5, '#661a15');
    baseGrad.addColorStop(1, '#3b0f0c');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 256, 256);

    for (let x = 0; x < 256; x += 2) {
      const delta = Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgba(${98 + delta}, ${24 + Math.floor(delta * 0.3)}, ${18 + Math.floor(delta * 0.2)}, 0.35)`;
      ctx.fillRect(x, 0, 2, 256);
    }
    // Subtle aged horizontal board joints
    ctx.fillStyle = 'rgba(20, 6, 5, 0.48)';
    for (let y = 0; y < 256; y += 64) {
      ctx.fillRect(0, y, 256, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlasterWallTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = seeded(7411);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#aba08e');
    grad.addColorStop(0.65, '#c2b6a2');
    grad.addColorStop(1, '#857b6d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle aged shikkui plaster mottling
    for (let i = 0; i < 480; i += 1) {
      const px = rand() * 256;
      const py = rand() * 256;
      const r = 3 + rand() * 14;
      const dark = rand() > 0.5;
      ctx.fillStyle = dark ? 'rgba(62, 54, 46, 0.06)' : 'rgba(235, 224, 206, 0.06)';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Faint vertical rainwater streaks from tiled eaves
    for (let i = 0; i < 18; i += 1) {
      const sx = rand() * 256;
      const sw = 2 + rand() * 5;
      const sGrad = ctx.createLinearGradient(0, 0, 0, 90 + rand() * 120);
      sGrad.addColorStop(0, 'rgba(42, 36, 30, 0.24)');
      sGrad.addColorStop(1, 'rgba(42, 36, 30, 0)');
      ctx.fillStyle = sGrad;
      ctx.fillRect(sx, 0, sw, 200);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBambooColorTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(64, 256);
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, '#23361e');
    g.addColorStop(0.35, '#466134');
    g.addColorStop(0.65, '#3b542c');
    g.addColorStop(1, '#1d2d18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);

    // Classic bamboo culm node rings
    for (let y = 32; y < 256; y += 36) {
      ctx.fillStyle = '#182414';
      ctx.fillRect(0, y - 2, 64, 3);
      ctx.fillStyle = '#6f8754';
      ctx.fillRect(0, y + 1, 64, 2);
      ctx.fillStyle = 'rgba(20, 32, 16, 0.35)';
      ctx.fillRect(0, y - 5, 64, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBambooLeafTexture(): THREE.CanvasTexture {
  const size = 256;
  const rand = seeded(4813);
  const { canvas, ctx } = makeCanvas(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.55;

    for (let i = 0; i < 28; i += 1) {
      const ang = -Math.PI * 0.9 + rand() * Math.PI * 0.85;
      const len = 58 + rand() * 72;
      const w = 8 + rand() * 7;
      ctx.save();
      ctx.translate(cx + (rand() - 0.5) * 44, cy + (rand() - 0.5) * 32);
      ctx.rotate(ang);
      const shade = Math.floor(rand() * 28);
      ctx.fillStyle = `rgba(${34 + shade}, ${62 + shade}, ${32 + Math.floor(shade * 0.6)}, ${0.8 + rand() * 0.18})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.45, -w, len, 0);
      ctx.quadraticCurveTo(len * 0.45, w, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCanopyClusterTexture(isSakura: boolean): THREE.CanvasTexture {
  const size = 256;
  const rand = seeded(isSakura ? 7057 : 9091);
  const { canvas, ctx } = makeCanvas(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Painterly dark-to-sunset-lit organic foliage mass
    const count = isSakura ? 72 : 64;
    for (let i = 0; i < count; i += 1) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.7) * 78;
      const bx = 128 + Math.cos(angle) * dist * 1.15;
      const by = 132 + Math.sin(angle) * dist * 0.68;
      const r = 16 + rand() * 24;

      const grad = ctx.createRadialGradient(bx, by - 5, 2, bx, by, r);
      if (isSakura) {
        const warm = by < 126;
        grad.addColorStop(0, warm ? 'rgba(244, 178, 192, 0.96)' : 'rgba(182, 98, 122, 0.94)');
        grad.addColorStop(0.65, warm ? 'rgba(192, 102, 128, 0.86)' : 'rgba(116, 52, 74, 0.88)');
        grad.addColorStop(1, 'rgba(68, 28, 44, 0)');
      } else {
        const warm = by < 122;
        grad.addColorStop(0, warm ? 'rgba(68, 92, 58, 0.95)' : 'rgba(34, 52, 36, 0.96)');
        grad.addColorStop(0.65, warm ? 'rgba(42, 62, 42, 0.88)' : 'rgba(20, 34, 24, 0.9)');
        grad.addColorStop(1, 'rgba(12, 20, 14, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGravelTextures(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const rand = seeded(5599);
  const color = makeCanvas(size, size);
  const bump = makeCanvas(size, size);

  if (color.ctx && bump.ctx) {
    color.ctx.fillStyle = '#3b3534';
    color.ctx.fillRect(0, 0, size, size);
    bump.ctx.fillStyle = '#808080';
    bump.ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 16) {
      color.ctx.fillStyle = 'rgba(205, 192, 180, 0.08)';
      color.ctx.fillRect(0, y, size, 5);
      color.ctx.fillStyle = 'rgba(18, 15, 15, 0.18)';
      color.ctx.fillRect(0, y + 6, size, 4);

      bump.ctx.fillStyle = '#cfcfcf';
      bump.ctx.fillRect(0, y, size, 6);
      bump.ctx.fillStyle = '#383838';
      bump.ctx.fillRect(0, y + 6, size, 6);
    }

    for (let i = 0; i < 650; i += 1) {
      const px = rand() * size;
      const py = rand() * size;
      const v = rand() > 0.5 ? 210 : 38;
      color.ctx.fillStyle = `rgba(${v}, ${v - 5}, ${v - 8}, 0.08)`;
      color.ctx.fillRect(px, py, 2, 2);
    }
  }

  const colorMap = new THREE.CanvasTexture(color.canvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(16, 12);
  colorMap.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump.canvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 12);

  return { colorMap, bumpMap };
}

function createShojiTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 512);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#8f5522');
    grad.addColorStop(0.5, '#d68b38');
    grad.addColorStop(1, '#683916');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    ctx.fillStyle = 'rgba(255, 224, 165, 0.14)';
    ctx.fillRect(24, 140, 208, 220);

    ctx.fillStyle = 'rgba(120, 74, 28, 0.1)';
    for (let i = 0; i < 40; i += 1) {
      ctx.fillRect(0, i * 13, 256, 1);
    }

    ctx.fillStyle = '#20120a';
    for (let x = 0; x <= 256; x += 64) {
      ctx.fillRect(x - 4, 0, 8, 512);
    }
    for (let y = 0; y <= 512; y += 64) {
      ctx.fillRect(0, y - 4, 256, 8);
    }
    ctx.fillRect(0, 0, 12, 512);
    ctx.fillRect(244, 0, 12, 512);
    ctx.fillRect(0, 496, 256, 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDuelMarkingsTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.strokeStyle = 'rgba(222, 180, 96, 0.44)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 138, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(176, 48, 38, 0.38)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, 114, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(222, 180, 96, 0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 165);
    ctx.lineTo(cx, cy + 165);
    ctx.stroke();

    ctx.fillStyle = 'rgba(222, 180, 96, 0.32)';
    for (const dx of [-310, -185, 185, 310]) {
      ctx.fillRect(cx + dx - 3, cy - 28, 6, 56);
    }

    for (const bx of [54, w - 54]) {
      ctx.fillStyle = 'rgba(195, 52, 38, 0.65)';
      ctx.fillRect(bx - 10, 26, 20, h - 52);
      ctx.fillStyle = 'rgba(232, 198, 128, 0.58)';
      ctx.fillRect(bx + (bx < cx ? 12 : -18), 26, 6, h - 52);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPetalTexture(): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.translate(size * 0.5, size * 0.5);
    ctx.rotate(-0.4);
    const grad = ctx.createRadialGradient(0, -4, 2, 0, 0, 22);
    grad.addColorStop(0, 'rgba(255, 224, 232, 0.96)');
    grad.addColorStop(0.68, 'rgba(244, 168, 188, 0.85)');
    grad.addColorStop(1, 'rgba(232, 125, 150, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string,
): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.35, midColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistRibbonTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const { canvas, ctx } = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
      [85, 72, 115, 36],
      [195, 64, 150, 44],
      [325, 68, 145, 42],
      [428, 76, 105, 32],
    ];
    for (const [px, py, rx, ry] of puffs) {
      const grad = ctx.createRadialGradient(px, py, 6, px, py, rx);
      grad.addColorStop(0, 'rgba(232, 178, 154, 0.28)');
      grad.addColorStop(0.55, 'rgba(178, 128, 138, 0.14)');
      grad.addColorStop(1, 'rgba(92, 68, 86, 0)');
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// === 2.5D PARALLAX ALPHA-MASKED SCENERY TEXTURES ===

function createFarMountainLayerTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 384;
  const { canvas, ctx } = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 60, 0, h);
    grad.addColorStop(0, 'rgba(116, 76, 94, 0.9)');
    grad.addColorStop(0.55, 'rgba(66, 52, 82, 0.96)');
    grad.addColorStop(1, 'rgba(38, 34, 56, 0.98)');
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(0, h);
    const peaks: ReadonlyArray<readonly [number, number]> = [
      [0, 230], [90, 165], [160, 198], [260, 118], [345, 178],
      [440, 145], [520, 208], [615, 132], [720, 175], [815, 112],
      [920, 170], [1024, 215],
    ];
    for (const [px, py] of peaks) {
      ctx.lineTo(px, py);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Warm sunset rim mist kissing upper ridges
    const mist = ctx.createLinearGradient(0, 95, 0, 260);
    mist.addColorStop(0, 'rgba(255, 174, 110, 0.28)');
    mist.addColorStop(1, 'rgba(242, 162, 108, 0)');
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, 260);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMidForestLayerTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 384;
  const rand = seeded(9187);
  const { canvas, ctx } = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createLinearGradient(0, 150, 0, h);
    grad.addColorStop(0, 'rgba(42, 42, 54, 0.94)');
    grad.addColorStop(1, 'rgba(22, 24, 34, 0.98)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 24) {
      const wave =
        215 +
        Math.sin(x * 0.008) * 38 +
        Math.cos(x * 0.022) * 18 -
        Math.exp(-Math.pow((x - 190) / 140, 2)) * 50 -
        Math.exp(-Math.pow((x - 840) / 150, 2)) * 58;
      ctx.lineTo(x, wave);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Jagged Japanese cedar / pine treetop fringe along the ridge
    ctx.fillStyle = '#242936';
    for (let i = 0; i < 86; i += 1) {
      const tx = (i / 86) * w + (rand() - 0.5) * 12;
      const baseY =
        218 +
        Math.sin(tx * 0.008) * 38 +
        Math.cos(tx * 0.022) * 18 -
        Math.exp(-Math.pow((tx - 190) / 140, 2)) * 50 -
        Math.exp(-Math.pow((tx - 840) / 150, 2)) * 58;
      const th = 22 + rand() * 34;
      const tw = 9 + rand() * 8;
      ctx.beginPath();
      ctx.moveTo(tx, baseY - th);
      ctx.lineTo(tx - tw, baseY + 12);
      ctx.lineTo(tx + tw, baseY + 12);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle misty waterfall streams tucked into valley flanks
    const waterfalls: ReadonlyArray<readonly [number, number, number]> = [
      [148, 222, 12],
      [878, 212, 14],
    ];
    for (const [wx, wy, ww] of waterfalls) {
      const wf = ctx.createLinearGradient(0, wy, 0, h - 20);
      wf.addColorStop(0, 'rgba(232, 226, 240, 0.58)');
      wf.addColorStop(0.7, 'rgba(184, 194, 224, 0.35)');
      wf.addColorStop(1, 'rgba(215, 220, 238, 0)');
      ctx.fillStyle = wf;
      ctx.fillRect(wx - ww * 0.5, wy, ww, h - wy);
      ctx.fillStyle = 'rgba(220, 222, 240, 0.18)';
      ctx.beginPath();
      ctx.arc(wx, h - 38, 34, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDistantPagodaLayerTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 384;
  const { canvas, ctx } = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    ctx.fillStyle = 'rgba(42, 30, 44, 0.9)';
    ctx.fillRect(cx - 2.5, 24, 5, 54);
    for (let i = 0; i < 5; i += 1) {
      const y = 78 + i * 54;
      const bodyW = 46 + i * 8;
      const roofW = 104 + i * 18;
      ctx.fillStyle = 'rgba(248, 174, 88, 0.45)';
      ctx.fillRect(cx - bodyW * 0.22, y + 16, bodyW * 0.44, 18);
      ctx.fillStyle = 'rgba(46, 30, 42, 0.92)';
      ctx.fillRect(cx - bodyW * 0.5, y + 14, bodyW, 38);
      ctx.fillStyle = 'rgba(30, 24, 38, 0.96)';
      ctx.beginPath();
      ctx.moveTo(cx - roofW * 0.58, y + 20);
      ctx.quadraticCurveTo(cx - roofW * 0.22, y + 8, cx - bodyW * 0.42, y);
      ctx.lineTo(cx + bodyW * 0.42, y);
      ctx.quadraticCurveTo(cx + roofW * 0.22, y + 8, cx + roofW * 0.58, y + 20);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(cx - 48, 344, 96, 40);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCloudBandTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const { canvas, ctx } = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
      [110, 92, 95, 34],
      [210, 74, 120, 42],
      [330, 86, 110, 36],
      [410, 96, 82, 28],
    ];
    for (const [px, py, rx, ry] of puffs) {
      const grad = ctx.createRadialGradient(px, py - 8, 8, px, py, rx);
      grad.addColorStop(0, 'rgba(255, 210, 168, 0.36)');
      grad.addColorStop(0.55, 'rgba(202, 132, 118, 0.22)');
      grad.addColorStop(1, 'rgba(130, 92, 112, 0)');
      ctx.fillStyle = grad;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSakuraBranchTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const rand = seeded(6029);
  const { canvas, ctx } = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(34, 22, 26, 0.94)';
    ctx.lineCap = 'round';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(0, 62);
    ctx.quadraticCurveTo(140, 112, 310, 82);
    ctx.quadraticCurveTo(385, 70, 458, 128);
    ctx.stroke();

    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(158, 96);
    ctx.quadraticCurveTo(220, 165, 290, 198);
    ctx.stroke();

    for (let i = 0; i < 42; i += 1) {
      const bx = 28 + rand() * 435;
      const by = 45 + Math.sin(bx * 0.014) * 35 + (rand() - 0.35) * 95;
      const r = 16 + rand() * 24;
      const grad = ctx.createRadialGradient(bx, by - 4, 2, bx, by, r);
      grad.addColorStop(0, 'rgba(248, 192, 206, 0.88)');
      grad.addColorStop(0.62, 'rgba(208, 122, 146, 0.7)');
      grad.addColorStop(1, 'rgba(128, 62, 86, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTempleMaterialSuite(): TempleMaterialSuite {
  const roof = createRoofTileTextures();
  const woodColorMap = createWoodTexture();
  const lacquerRedMap = createLacquerRedTexture();
  const plasterWallMap = createPlasterWallTexture();
  const bambooColorMap = createBambooColorTexture();
  const bambooLeafMap = createBambooLeafTexture();
  const sakuraCanopyMap = createCanopyClusterTexture(true);
  const pineCanopyMap = createCanopyClusterTexture(false);
  const gravel = createGravelTextures();
  const shojiColorMap = createShojiTexture();
  const duelMarkingsMap = createDuelMarkingsTexture();
  const petalMap = createPetalTexture();
  const lanternGlowMap = createRadialGlowTexture(
    'rgba(255, 232, 178, 0.85)',
    'rgba(255, 148, 56, 0.32)',
    'rgba(255, 92, 24, 0)',
  );
  const groundPoolGlowMap = createRadialGlowTexture(
    'rgba(255, 186, 98, 0.42)',
    'rgba(255, 134, 48, 0.16)',
    'rgba(255, 100, 32, 0)',
  );
  const mistRibbonMap = createMistRibbonTexture();
  const farMountainMap = createFarMountainLayerTexture();
  const midForestMap = createMidForestLayerTexture();
  const distantPagodaMap = createDistantPagodaLayerTexture();
  const cloudBandMap = createCloudBandTexture();
  const sakuraBranchMap = createSakuraBranchTexture();
  const fallbackStone = createFallbackStoneTextures();

  const textures = [
    roof.colorMap,
    roof.bumpMap,
    woodColorMap,
    lacquerRedMap,
    plasterWallMap,
    bambooColorMap,
    bambooLeafMap,
    sakuraCanopyMap,
    pineCanopyMap,
    gravel.colorMap,
    gravel.bumpMap,
    shojiColorMap,
    duelMarkingsMap,
    petalMap,
    lanternGlowMap,
    groundPoolGlowMap,
    mistRibbonMap,
    farMountainMap,
    midForestMap,
    distantPagodaMap,
    cloudBandMap,
    sakuraBranchMap,
    fallbackStone.colorMap,
    fallbackStone.bumpMap,
  ];

  return {
    roofColorMap: roof.colorMap,
    roofBumpMap: roof.bumpMap,
    woodColorMap,
    lacquerRedMap,
    plasterWallMap,
    bambooColorMap,
    bambooLeafMap,
    sakuraCanopyMap,
    pineCanopyMap,
    gravelColorMap: gravel.colorMap,
    gravelBumpMap: gravel.bumpMap,
    shojiColorMap,
    duelMarkingsMap,
    petalMap,
    lanternGlowMap,
    groundPoolGlowMap,
    mistRibbonMap,
    farMountainMap,
    midForestMap,
    distantPagodaMap,
    cloudBandMap,
    sakuraBranchMap,
    fallbackStoneColorMap: fallbackStone.colorMap,
    fallbackStoneBumpMap: fallbackStone.bumpMap,
    dispose: () => {
      for (const tex of textures) {
        tex.dispose();
      }
    },
  };
}
