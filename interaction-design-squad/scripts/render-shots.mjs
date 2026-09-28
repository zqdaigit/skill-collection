#!/usr/bin/env node
/**
 * render-shots.mjs — 零依赖 HTML → PNG 截图器（Chrome/Edge headless + CDP over WebSocket）
 *
 * 设计目标：不依赖 playwright / puppeteer，只要有系统 Chrome 或 Edge 即可出图。
 *
 * 三种用法：
 *   1) 单文件： node render-shots.mjs --html <in.html> --out <out.png> [--viewport 470x924] [--dsf 2] [--viewport-only]
 *   2) 批量：   node render-shots.mjs --config <jobs.json>
 *   3) 交付包： node render-shots.mjs --plan <design-plan.json> --lib <界面库目录> [--only diagrams,pages,states,overlays]
 *         自动渲染：interaction-map / 每页视觉稿 / 每页状态图 / ov-index / 每个弹窗
 *
 * 环境变量：RENDER_BROWSER=<浏览器可执行文件路径>（默认自动探测 Chrome/Edge）
 * 输出：每条任务一行 OK/FAIL；追加 --json 时最后输出一行 RESULT_JSON=<...> 供脚本消费。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// ---------- 平台视口基线（框架尺寸 + 四周留白，见 references/platform-hard-constraints.md） ----------
export const PLATFORM_VIEWPORT = {
  mobile: { viewport: '470x924', dsf: 2, note: '框架 390x844 + 四周 40px 留白' },
  tablet: { viewport: '1104x848', dsf: 2, note: '横屏框架 1024x768 + 四周 40px 留白' },
  'tablet-portrait': { viewport: '848x1104', dsf: 2, note: '竖屏框架 768x1024 + 四周 40px 留白' },
  web: { viewport: '1440x900', dsf: 2, note: '桌面断点' },
};
const DIAGRAM_VIEWPORT = { viewport: '1440x900', dsf: 2, note: '总览/状态/清单图用桌面视口全页截图' };

// ---------- 浏览器探测 ----------
const WIN_PATHS = [
  '%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe',
  '%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe',
  '%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe',
  '%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe',
  '%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe',
  '%LOCALAPPDATA%\\Microsoft\\Edge\\Application\\msedge.exe',
];
const NIX_PATHS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/snap/bin/chromium',
];

const expandWin = (p) => p.replace(/%([^%]+)%/g, (_, k) => process.env[k] || process.env[k.toUpperCase()] || '');

export function findBrowser() {
  const explicit = process.env.RENDER_BROWSER;
  if (explicit) {
    if (!existsSync(explicit)) throw new Error(`RENDER_BROWSER 指向的文件不存在: ${explicit}`);
    return explicit;
  }
  const list = process.platform === 'win32' ? WIN_PATHS.map(expandWin) : NIX_PATHS;
  for (const p of list) if (p && existsSync(p)) return p;
  throw new Error('未找到 Chrome / Edge；请设置环境变量 RENDER_BROWSER 指向浏览器可执行文件');
}

// ---------- 极简 CDP 客户端（Node >= 21 内置 WebSocket） ----------
class CDP {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.seq = 0; this.pending = new Map(); this.listeners = new Map(); }
  connect() {
    if (typeof WebSocket === 'undefined') throw new Error('当前 Node 无内置 WebSocket（需 Node >= 21）');
    return new Promise((res, rej) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => res());
      ws.addEventListener('error', () => rej(new Error('CDP 连接失败')));
      ws.addEventListener('message', (ev) => {
        let msg; try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve: r, reject: j } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) j(new Error(msg.error.message || JSON.stringify(msg.error))); else r(msg.result);
        } else if (msg.method) {
          for (const fn of (this.listeners.get(msg.method) || [])) fn(msg.params, msg.sessionId);
        }
      });
      ws.addEventListener('close', () => {
        for (const { reject } of this.pending.values()) reject(new Error('CDP 连接已关闭'));
        this.pending.clear();
      });
    });
  }
  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP 超时: ${method}`)); } }, 60000);
    });
  }
  close() { try { this.ws && this.ws.close(); } catch {} }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseViewport(s) {
  const m = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(s || '').trim());
  if (!m) throw new Error(`viewport 格式应为 WxH（如 470x924），收到: ${s}`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

async function launchBrowser(browserPath) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'ids-shot-'));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--force-color-profile=srgb',
    '--allow-file-access-from-files', '--remote-allow-origins=*', '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`, 'about:blank',
  ];
  const proc = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  const wsUrl = await new Promise((res, rej) => {
    let buf = '';
    const timer = setTimeout(() => rej(new Error('等待 DevTools 端口超时（20s）')), 20000);
    proc.stderr.on('data', (d) => {
      buf += d.toString();
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) { clearTimeout(timer); res(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); rej(new Error(`浏览器进程退出，code=${code}`)); });
  });
  return { proc, wsUrl, userDataDir };
}

/** 渲染任务列表；失败不中断其余任务，逐条记录 error */
export async function renderJobs(jobs, opts = {}) {
  const results = [];
  const browserPath = opts.browserPath || findBrowser();
  const { proc, wsUrl, userDataDir } = await launchBrowser(browserPath);
  const cdp = new CDP(wsUrl);
  try {
    await cdp.connect();
    for (const job of jobs) {
      const out = resolve(job.out);
      const html = resolve(job.html);
      try {
        if (!existsSync(html)) throw new Error(`HTML 不存在: ${html}`);
        const vp = parseViewport(job.viewport || opts.viewport || '470x924');
        const dsf = Number(job.deviceScaleFactor || job.dsf || opts.dsf || 2);
        const fullPage = job.fullPage !== undefined ? !!job.fullPage : (opts.fullPage !== undefined ? !!opts.fullPage : true);
        const delay = Number(job.delay ?? opts.delay ?? 700);
        mkdirSync(dirname(out), { recursive: true });

        const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
        try {
          await cdp.send('Page.enable', {}, sessionId);
          await cdp.send('Runtime.enable', {}, sessionId);
          await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: vp.width, height: vp.height, deviceScaleFactor: dsf, mobile: false,
            screenWidth: vp.width, screenHeight: vp.height,
          }, sessionId);
          await cdp.send('Emulation.setScrollbarsHidden', { hidden: true }, sessionId);

          const loaded = new Promise((res) => cdp.on('Page.loadEventFired', res));
          await cdp.send('Page.navigate', { url: pathToFileURL(html).href }, sessionId);
          await Promise.race([loaded, sleep(15000)]);
          await cdp.send('Runtime.evaluate', {
            expression: 'document.fonts ? document.fonts.ready.then(()=>1) : 1', awaitPromise: true,
          }, sessionId).catch(() => {});
          await sleep(delay);

          const shot = await cdp.send('Page.captureScreenshot', {
            format: 'png', captureBeyondViewport: fullPage, optimizeForSpeed: false, fromSurface: true,
          }, sessionId);
          writeFileSync(out, Buffer.from(shot.data, 'base64'));

          const metrics = await cdp.send('Runtime.evaluate', {
            expression: `JSON.stringify({scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,innerWidth:window.innerWidth,innerHeight:window.innerHeight,title:document.title})`,
            returnByValue: true,
          }, sessionId).then((r) => JSON.parse(r.result.value)).catch(() => null);

          results.push({
            html, out, ok: true, bytes: statSync(out).size, viewport: `${vp.width}x${vp.height}`,
            dsf, fullPage, metrics, kind: job.kind || 'shot',
          });
        } finally {
          await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
        }
      } catch (e) {
        results.push({ html, out, ok: false, error: e.message, kind: job.kind || 'shot' });
      }
    }
  } finally {
    cdp.close();
    try { proc.kill(); } catch {}
    await sleep(250);
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
  return results;
}

/** 由 design-plan.json + 界面库目录推导全部渲染任务 */
export function planToJobs(plan, libDir, only = null) {
  const lib = resolve(libDir);
  const pv = PLATFORM_VIEWPORT[plan.platform] || PLATFORM_VIEWPORT.mobile;
  const want = (k) => !only || only.includes(k);
  // 渲染顺序很关键：页面/弹窗 PNG 先出，总览图与 ov-index 的缩略图才不会破图
  const pageJobs = [];
  const overlayJobs = [];
  const diagramJobs = [];
  if (want('diagrams')) {
    diagramJobs.push({ kind: 'diagram', html: join(lib, 'interaction-map.html'), out: join(lib, 'interaction-map.png'), ...DIAGRAM_VIEWPORT });
  }
  for (const page of plan.pages || []) {
    const file = page.file || page.id.toLowerCase();
    if (want('pages')) pageJobs.push({ kind: 'page', html: join(lib, `${file}.html`), out: join(lib, `${file}.png`), ...pv });
    if (want('states')) diagramJobs.push({ kind: 'state', html: join(lib, `${file}-states.html`), out: join(lib, `${file}-states.png`), ...DIAGRAM_VIEWPORT });
  }
  if (want('overlays')) {
    for (const ov of plan.overlays || []) {
      const file = ov.file || `${ov.id.toLowerCase()}-overlay`;
      overlayJobs.push({ kind: 'overlay', html: join(lib, 'overlays', `${file}.html`), out: join(lib, 'overlays', `${file}.png`), ...pv });
    }
    diagramJobs.push({ kind: 'diagram', html: join(lib, 'overlays', 'ov-index.html'), out: join(lib, 'overlays', 'ov-index.png'), ...DIAGRAM_VIEWPORT });
  }
  return [...pageJobs, ...overlayJobs, ...diagramJobs].map((j) => ({ fullPage: true, ...j }));
}

// ---------- CLI ----------
function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const key = k.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) a[key] = true; else { a[key] = next; i++; }
  }
  return a;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let jobs = [];
  if (args.plan) {
    const plan = JSON.parse(readFileSync(resolve(args.plan), 'utf8'));
    if (!args.lib) throw new Error('--plan 模式必须同时提供 --lib <界面库目录>');
    const only = typeof args.only === 'string' ? args.only.split(',').map((s) => s.trim()).filter(Boolean) : null;
    jobs = planToJobs(plan, args.lib, only);
  } else if (args.config) {
    const cfg = JSON.parse(readFileSync(resolve(args.config), 'utf8'));
    jobs = cfg.jobs || [];
  } else if (args.html && args.out) {
    jobs = [{ html: args.html, out: args.out, viewport: args.viewport, dsf: args.dsf, fullPage: args['viewport-only'] !== undefined ? false : undefined, delay: args.delay }];
  } else {
    console.error('用法: render-shots.mjs --html <in> --out <out> [--viewport 470x924] [--dsf 2] [--viewport-only] | --config <jobs.json> | --plan <design-plan.json> --lib <dir> [--only diagrams,pages,states,overlays]');
    process.exit(2);
  }
  if (!jobs.length) throw new Error('没有待渲染任务（检查 plan.json 是否为空）');

  // 默认全页截图（设计稿必须完整）；仅当显式 --viewport-only 时只截首屏
  const opts = { browserPath: args.browser, viewport: args.viewport, dsf: args.dsf, delay: args.delay };
  if (args['viewport-only'] !== undefined) opts.fullPage = false;
  const results = await renderJobs(jobs, opts);
  let fail = 0;
  for (const r of results) {
    if (r.ok) {
      const m = r.metrics ? `, doc ${r.metrics.scrollWidth}x${r.metrics.scrollHeight}` : '';
      console.log(`OK   [${r.kind}] ${basename(r.out)} (${r.bytes}B, ${r.viewport}@${r.dsf}x, fullPage=${r.fullPage}${m})`);
    } else {
      fail++;
      console.log(`FAIL [${r.kind}] ${r.html}: ${r.error}`);
    }
  }
  if (args.json) console.log('RESULT_JSON=' + JSON.stringify(results));
  console.log(`完成：成功 ${results.length - fail} / 失败 ${fail}`);
  process.exit(fail ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((e) => { console.error('ERROR: ' + e.message); process.exit(1); });
}
