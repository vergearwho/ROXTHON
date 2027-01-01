import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
};

const HARNESS_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>ROXTHON GLB Validator</title>
    <script type="importmap">
      {
        "imports": {
          "three": "/__three/build/three.module.js",
          "three/addons/": "/__three/examples/jsm/",
          "three/examples/jsm/": "/__three/examples/jsm/"
        }
      }
    </script>
  </head>
  <body>
    <script type="module">
      import * as THREE from 'three';
      import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

      function formatError(err) {
        if (err instanceof Error) return err.message;
        if (err && typeof err === 'object') {
          if (typeof err.message === 'string' && err.message.length > 0) {
            return err.message;
          }
          if (typeof err.type === 'string') {
            return 'Resource load error (' + err.type + ')';
          }
        }
        return String(err);
      }

      function disposeObject3D(root) {
        const geometries = new Set();
        const materials = new Set();
        const textures = new Set();

        root.traverse((obj) => {
          if (obj.geometry && !geometries.has(obj.geometry)) {
            geometries.add(obj.geometry);
            obj.geometry.dispose();
          }
          if (obj.material) {
            const list = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mat of list) {
              if (!mat || materials.has(mat)) continue;
              materials.add(mat);
              for (const value of Object.values(mat)) {
                if (value instanceof THREE.Texture && !textures.has(value)) {
                  textures.add(value);
                  value.dispose();
                }
              }
              mat.dispose();
            }
          }
        });
      }

      function inspectDecodedTextures(root) {
        const textures = new Map();
        root.traverse((obj) => {
          if (!obj.material) return;
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of list) {
            if (!mat) continue;
            for (const [slot, value] of Object.entries(mat)) {
              if (value instanceof THREE.Texture && !textures.has(value)) {
                textures.set(value, {
                  material: mat.name || '(unnamed)',
                  slot,
                });
              }
            }
          }
        });

        let decodedTextureCount = 0;
        const failedTextures = [];
        for (const [texture, meta] of textures.entries()) {
          const img = texture.image;
          const width = img && (typeof img.naturalWidth === 'number' ? img.naturalWidth : img.width);
          const height = img && (typeof img.naturalHeight === 'number' ? img.naturalHeight : img.height);
          if (typeof width === 'number' && width > 0 && typeof height === 'number' && height > 0) {
            decodedTextureCount += 1;
          } else {
            failedTextures.push(meta.material + '.' + meta.slot);
          }
        }

        return {
          textureCount: textures.size,
          decodedTextureCount,
          failedTextures,
        };
      }

      window.__roxthonValidateGlb = async (url) => {
        const response = await fetch(url);
        if (!response.ok) {
          return {
            ok: false,
            error: 'HTTP ' + response.status + ' ' + response.statusText + ' while fetching ' + url,
          };
        }

        const buffer = await response.arrayBuffer();
        const loader = new GLTFLoader();

        let gltf;
        try {
          gltf = await new Promise((resolve, reject) => {
            loader.parse(buffer, '', resolve, reject);
          });
        } catch (err) {
          return {
            ok: false,
            error: formatError(err),
          };
        }

        try {
          let meshCount = 0;
          let skinnedMeshCount = 0;
          const bones = new Set();

          gltf.scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh) meshCount += 1;
            if (obj instanceof THREE.SkinnedMesh) {
              skinnedMeshCount += 1;
              if (obj.skeleton) {
                for (const bone of obj.skeleton.bones) {
                  bones.add(bone);
                }
              }
            }
            if (obj instanceof THREE.Bone) bones.add(obj);
          });

          const texInfo = inspectDecodedTextures(gltf.scene);

          return {
            ok: texInfo.failedTextures.length === 0,
            error:
              texInfo.failedTextures.length > 0
                ? 'Embedded textures failed to decode: ' + texInfo.failedTextures.join(', ')
                : null,
            sceneChildCount: gltf.scene.children.length,
            meshCount,
            skinnedMeshCount,
            boneCount: bones.size,
            animationCount: gltf.animations.length,
            animationNames: gltf.animations.map((clip) => clip.name),
            textureCount: texInfo.textureCount,
            decodedTextureCount: texInfo.decodedTextureCount,
            failedTextures: texInfo.failedTextures,
          };
        } finally {
          disposeObject3D(gltf.scene);
        }
      };

      window.__roxthonValidatorReady = true;
    </script>
  </body>
</html>
`;

function parseRevisionNumber(dirName) {
  const match = /-(\d+)$/.exec(dirName);
  return match ? Number(match[1]) : -1;
}

function findPlaywrightCachedChromium(cacheDir) {
  if (!fs.existsSync(cacheDir)) return null;

  let entries;
  try {
    entries = fs.readdirSync(cacheDir, { withFileTypes: true });
  } catch {
    return null;
  }

  const dirs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => parseRevisionNumber(b) - parseRevisionNumber(a));

  const candidates = [
    {
      prefix: 'chromium-',
      relPaths: [
        path.join('chrome-linux64', 'chrome'),
        path.join('chrome-linux', 'chrome'),
      ],
    },
    {
      prefix: 'chromium_headless_shell-',
      relPaths: [
        path.join('chrome-headless-shell-linux64', 'chrome-headless-shell'),
        path.join('chrome-linux', 'headless_shell'),
      ],
    },
  ];

  for (const spec of candidates) {
    for (const dirName of dirs) {
      if (!dirName.startsWith(spec.prefix)) continue;
      for (const rel of spec.relPaths) {
        const full = path.join(cacheDir, dirName, rel);
        if (fs.existsSync(full)) {
          return { executablePath: full, source: `playwright-cache:${cacheDir}` };
        }
      }
    }
  }

  return null;
}

/**
 * Resolves an available Chromium executable without downloading browsers.
 * Checks explicit env overrides, Playwright's default binary, cached Playwright
 * Chromium / headless-shell builds, and common Linux system binaries.
 */
export function resolveChromiumExecutablePath() {
  const envOverride =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROME_PATH;
  if (envOverride) {
    if (!fs.existsSync(envOverride)) {
      throw new Error(
        `Configured Chromium override path does not exist: ${envOverride}`,
      );
    }
    return { executablePath: envOverride, source: 'env-override' };
  }

  try {
    const defaultExec = chromium.executablePath();
    if (defaultExec && fs.existsSync(defaultExec)) {
      return { executablePath: defaultExec, source: 'playwright-default' };
    }
  } catch {
    // Fall through to cache/system probes.
  }

  const cacheDirs = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    '/ms-playwright',
    path.join(os.homedir(), '.cache', 'ms-playwright'),
  ].filter((d) => typeof d === 'string' && d.length > 0 && d !== '0');

  for (const cacheDir of cacheDirs) {
    const found = findPlaywrightCachedChromium(cacheDir);
    if (found) return found;
  }

  for (const sysPath of [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ]) {
    if (fs.existsSync(sysPath)) {
      return { executablePath: sysPath, source: 'system' };
    }
  }

  return { executablePath: null, source: null };
}

function isPathInsideRoot(rootDir, targetPath) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  return (
    resolvedTarget === resolvedRoot ||
    resolvedTarget.startsWith(resolvedRoot + path.sep)
  );
}

function startStaticValidatorServer({ publicDir, threeDir }) {
  const server = http.createServer((req, res) => {
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?')[0];

    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
      res.end(HARNESS_HTML);
      return;
    }

    let filePath = null;
    if (pathname.startsWith('/__three/')) {
      const rel = decodeURIComponent(pathname.slice('/__three/'.length));
      const candidate = path.join(threeDir, rel);
      if (isPathInsideRoot(threeDir, candidate)) {
        filePath = candidate;
      }
    } else if (pathname.startsWith('/assets/')) {
      const rel = decodeURIComponent(pathname.slice(1));
      const candidate = path.join(publicDir, rel);
      if (isPathInsideRoot(path.join(publicDir, 'assets'), candidate)) {
        filePath = candidate;
      }
    }

    if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Failed to bind ephemeral validator HTTP server.'));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

/**
 * Validates one or more GLB files through real Three.js GLTFLoader.parse()
 * inside headless Chromium so embedded textures, Blob URLs, skins, and
 * animations are verified in an authentic browser runtime.
 *
 * Each entry in `targets` must have `{ assetId, urlPath }` where `urlPath`
 * starts with `/assets/` and resolves under `publicDir`.
 */
export async function validateGlbsWithBrowser(
  targets,
  { publicDir, threeDir },
) {
  const results = new Map();
  if (targets.length === 0) {
    return {
      browserExecutablePath: null,
      browserSource: null,
      results,
    };
  }

  const { executablePath, source } = resolveChromiumExecutablePath();
  if (!executablePath) {
    throw new Error(
      'No Chromium executable found for browser-based GLB validation. ' +
        'Install Playwright Chromium (`npx playwright install chromium`) or set ' +
        'PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.',
    );
  }

  const { server, port } = await startStaticValidatorServer({
    publicDir,
    threeDir,
  });

  let browser = null;
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const context = await browser.newContext();
    const page = await context.newPage();

    let activeConsoleErrors = [];
    let activePageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        activeConsoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      activePageErrors.push(err instanceof Error ? err.message : String(err));
    });

    await page.goto(`http://127.0.0.1:${port}/`, {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForFunction(
      () => globalThis.__roxthonValidatorReady === true,
      null,
      {
        timeout: 15_000,
      },
    );

    if (activePageErrors.length > 0) {
      throw new Error(
        `Browser GLB validator harness failed to initialize: ${activePageErrors.join('; ')}`,
      );
    }

    for (const target of targets) {
      activeConsoleErrors = [];
      activePageErrors = [];
      const encodedPath = target.urlPath
        .split('/')
        .map((segment, index) => (index === 0 ? segment : encodeURIComponent(segment)))
        .join('/');

      let outcome;
      try {
        outcome = await page.evaluate(
          (url) => globalThis.__roxthonValidateGlb(url),
          encodedPath,
        );
      } catch (err) {
        outcome = {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }

      const runtimeErrors = [...activePageErrors, ...activeConsoleErrors];
      if (!outcome.ok && runtimeErrors.length > 0 && !outcome.error) {
        outcome = {
          ...outcome,
          error: runtimeErrors.join('; '),
        };
      } else if (outcome.ok && runtimeErrors.length > 0) {
        outcome = {
          ...outcome,
          ok: false,
          error: runtimeErrors.join('; '),
        };
      }

      results.set(target.assetId, {
        ...outcome,
        consoleErrors: activeConsoleErrors,
        pageErrors: activePageErrors,
      });
    }

    await context.close();

    return {
      browserExecutablePath: executablePath,
      browserSource: source,
      results,
    };
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    await closeServer(server);
  }
}
