#!/usr/bin/env node
/**
 * check-deliverable.mjs — 设计交付包门禁（阶段准出自动核查）
 *
 * 用法：
 *   node check-deliverable.mjs --plan <design-plan.json> --project <项目根> [--lib <界面库目录>] [--visual <快照目录>]
 *                               [--no-render] [--json]
 *
 * 检查维度：
 *   A 计划合法性        design-plan.json 必填字段、状态数≥3、页面/弹窗互引一致
 *   B 契约文档         需求文档 / 设计文档 / 变更四件套 存在且章节齐全；验收标准为 Given-When-Then
 *   C 交付包完整性     总界面库 + 快照双写，页面数、弹窗数与计划逐项对齐
 *   D HTML 硬约束      移动端禁 100vh / position:fixed、框架尺寸、滚动条隐藏、自包含、色值取自设计文档令牌表
 *   E 渲染实测         真渲染每页/每弹窗，检测横向溢出、空白图（默认开启，--no-render 跳过）
 *
 * 退出码：0 = 通过（允许有 WARN）；1 = 存在 FAIL。
 */
import { existsSync, readFileSync, readdirSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { renderJobs, PLATFORM_VIEWPORT, parseViewport } from './render-shots.mjs';

const pass = [], fail = [], warn = [];
const OK = (m) => pass.push(m);
const BAD = (m) => fail.push(m);
const WARN = (m) => warn.push(m);

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const SIZE = (p) => { try { return statSync(p).size; } catch { return 0; } };

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2); const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) a[k] = true; else { a[k] = v; i++; }
  }
  return a;
}

const hasSection = (text, ...keys) => keys.some((k) => text.includes(k));
const countMatches = (text, re) => (text.match(re) || []).length;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.plan || !args.project) {
    console.error('用法: node check-deliverable.mjs --plan <design-plan.json> --project <项目根> [--lib <dir>] [--visual <dir>] [--no-render] [--json]');
    process.exit(2);
  }
  const planPath = resolve(args.plan);
  if (!existsSync(planPath)) { console.error('design-plan.json 不存在: ' + planPath); process.exit(1); }
  const plan = JSON.parse(readFileSync(planPath, 'utf8'));
  const project = resolve(args.project);
  const product = String(plan.product || '').trim();
  const versionTopic = `${plan.version || ''}-${plan.changeTopic || ''}`.replace(/-$/, '');
  const resources = join(project, 'src', 'resources');
  const lib = resolve(args.lib || join(resources, `${product}-界面库`));
  const visual = resolve(args.visual || join(resources, 'changes', versionTopic, 'visual'));
  const changeDir = join(resources, 'changes', versionTopic);

  plan.pages = plan.pages || [];
  plan.overlays = plan.overlays || [];
  const platform = plan.platform || 'mobile';

  // ---------------- A. 计划合法性 ----------------
  for (const k of ['product', 'platform', 'version', 'changeTopic']) {
    if (!plan[k]) BAD(`[A] design-plan.json 缺少必填字段 ${k}`);
  }
  if (!plan.pages.length) BAD('[A] design-plan.json 没有任何页面（pages 为空）');
  const ids = new Set();
  for (const p of plan.pages) {
    const tag = `[A] 页面 ${p.id || '(无 id)'}`;
    if (!p.id || !p.name || !p.file) BAD(`${tag} 缺少 id/name/file`);
    if (ids.has(p.id)) BAD(`${tag} id 重复`);
    ids.add(p.id);
    const st = (p.states || []).length;
    if (st < 3) BAD(`${tag} 状态数 ${st} < 3（硬约束：每页至少覆盖 3 种状态）`);
    if (!(p.transitions || []).length) WARN(`${tag} 未声明任何跳转（transitions 为空，请确认是否为孤立页面）`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(p.file || ''))) WARN(`${tag} file="${p.file}" 建议使用小写英文 kebab-case（跨平台文件名安全）`);
    for (const o of (p.overlays || [])) if (!plan.overlays.some((x) => x.id === o)) BAD(`${tag} 引用了不存在的弹窗 ${o}`);
  }
  const ovIds = new Set();
  for (const o of plan.overlays) {
    if (!o.id || !o.name || !o.file) BAD(`[A] 弹窗 ${o.id || '(无 id)'} 缺少 id/name/file`);
    if (ovIds.has(o.id)) BAD(`[A] 弹窗 id 重复：${o.id}`);
    ovIds.add(o.id);
    const host = plan.pages.find((p) => p.id === o.page);
    if (!host) BAD(`[A] 弹窗 ${o.id} 的归属页面 "${o.page}" 不存在`);
    else if (!(host.overlays || []).includes(o.id)) BAD(`[A] 弹窗 ${o.id} 归属 ${o.page}，但该页 overlays 未引用它（双向引用必须一致）`);
  }
  if (fail.length === 0) OK(`[A] 计划合法：${plan.pages.length} 页 / ${plan.pages.reduce((n, p) => n + (p.states || []).length, 0)} 状态 / ${plan.overlays.length} 弹窗`);

  // ---------------- B. 契约文档 ----------------
  const reqDoc = join(resources, `${product}-需求文档.md`);
  const designDoc = join(resources, `${product}-设计文档.md`);
  const reqText = read(reqDoc);
  if (!reqText) BAD(`[B] 缺少总需求文档：${reqDoc}`);
  else {
    const need = [['页面清单', ['页面清单']], ['验收标准', ['验收标准', 'Given']], ['功能点', ['功能点', 'User Story', 'As a']]];
    for (const [name, keys] of need) {
      if (hasSection(reqText, ...keys)) OK(`[B] 需求文档含「${name}」`);
      else BAD(`[B] 需求文档缺少「${name}」章节/内容`);
    }
    if (/Given[\s\S]{0,40}When[\s\S]{0,40}Then/i.test(reqText)) OK('[B] 验收标准为 Given-When-Then 格式');
    else BAD('[B] 需求文档未发现 Given-When-Then 验收标准');
    const listed = countMatches(reqText, /^\|\s*(P\d{1,3})\s*\|/gm);
    if (listed && listed !== plan.pages.length) BAD(`[B] 需求文档页面清单行数 ${listed} ≠ 计划页面数 ${plan.pages.length}`);
    else if (listed) OK(`[B] 需求文档页面清单行数 = 计划页面数（${listed}）`);
  }
  const designText = read(designDoc);
  if (!designText) BAD(`[B] 缺少总设计文档：${designDoc}`);
  else if (!/--usk-/.test(designText)) BAD('[B] 设计文档未定义任何 --usk-* 设计令牌');
  else OK('[B] 设计文档含 --usk-* 令牌定义');

  const changeFiles = ['需求变更内容.md', '验收文档.md', '设计文档.md', '交互文档.md'];
  for (const f of changeFiles) {
    if (existsSync(join(changeDir, f))) OK(`[B] 变更留痕齐全：${f}`);
    else BAD(`[B] 缺少变更留痕文件：src/resources/changes/${versionTopic}/${f}`);
  }
  const interText = read(join(changeDir, '交互文档.md'));
  if (interText) {
    const secs = ['布局要点', '交互规则', '状态清单', '弹窗', '动效清单', '逻辑闭环表', '令牌引用', '验收标准'];
    const miss = secs.filter((s) => !interText.includes(s));
    if (miss.length) BAD(`[B] 交互文档缺少章节：${miss.join(' / ')}`);
    else OK('[B] 交互文档 8 个必需章节齐全');
    if (!/--usk-/.test(interText)) BAD('[B] 交互文档未标注 --usk-* 令牌引用');
    const refs = new Set((interText.match(/OV-\d{2}/g) || []));
    const decided = new Set(plan.overlays.map((o) => o.id));
    const missRef = [...decided].filter((x) => !refs.has(x));
    const extraRef = [...refs].filter((x) => !decided.has(x));
    if (missRef.length) BAD(`[B] 交互文档遗漏弹窗引用：${missRef.join(' ')}`);
    if (extraRef.length) BAD(`[B] 交互文档出现计划外弹窗引用：${extraRef.join(' ')}`);
    if (!missRef.length && !extraRef.length) OK(`[B] 交互文档 OV 引用与计划完全一致（${decided.size} 个）`);
  }

  // ---------------- C. 交付包完整性（双写） ----------------
  const needFiles = [];
  needFiles.push(['interaction-map.html', join(lib, 'interaction-map.html')]);
  needFiles.push(['interaction-map.png', join(lib, 'interaction-map.png')]);
  for (const p of plan.pages) {
    const f = p.file || p.id.toLowerCase();
    needFiles.push([`${f}.html`, join(lib, `${f}.html`)]);
    needFiles.push([`${f}.png`, join(lib, `${f}.png`)]);
    needFiles.push([`${f}-states.html`, join(lib, `${f}-states.html`)]);
    needFiles.push([`${f}-states.png`, join(lib, `${f}-states.png`)]);
  }
  needFiles.push(['overlays/ov-index.html', join(lib, 'overlays', 'ov-index.html')]);
  needFiles.push(['overlays/ov-index.png', join(lib, 'overlays', 'ov-index.png')]);
  for (const o of plan.overlays) {
    const f = o.file || `${o.id.toLowerCase()}-overlay`;
    needFiles.push([`overlays/${f}.html`, join(lib, 'overlays', `${f}.html`)]);
    needFiles.push([`overlays/${f}.png`, join(lib, 'overlays', `${f}.png`)]);
  }
  const missingLib = needFiles.filter(([, p]) => !existsSync(p));
  if (missingLib.length) for (const [n] of missingLib) BAD(`[C] 界面库缺少文件：${n}`);
  else OK(`[C] 界面库交付包齐全（${needFiles.length} 个文件：总览/每页/状态/弹窗）`);

  const missingVisual = needFiles.filter(([n]) => !existsSync(join(visual, n)));
  if (missingVisual.length) {
    for (const [n] of missingVisual) BAD(`[C] 变更快照缺少文件：${n}（双写要求：界面库与快照必须同步）`);
  } else OK(`[C] 变更快照与界面库同步（${needFiles.length} 个文件）`);

  const emptyPng = needFiles.filter(([n, p]) => n.endsWith('.png') && existsSync(p) && SIZE(p) < 3000);
  for (const [n, p] of emptyPng) BAD(`[C] PNG 过小疑似空白图：${n}（${SIZE(p)}B）`);

  // interaction-map 页面行数 / ov-index 行数 与实际核对
  const mapHtml = read(join(lib, 'interaction-map.html'));
  if (mapHtml) {
    const mapPages = countMatches(mapHtml, /<code>P\d{1,3}<\/code>/g);
    if (mapPages && mapPages !== plan.pages.length) BAD(`[C] interaction-map 页面数 ${mapPages} ≠ 计划 ${plan.pages.length}`);
    else if (mapPages) OK(`[C] interaction-map 页面数 = 计划页面数（${mapPages}）`);
  }
  const ovHtml = read(join(lib, 'overlays', 'ov-index.html'));
  if (ovHtml) {
    const ovRows = countMatches(ovHtml, /<code>OV-\d{2}<\/code>/g);
    if (ovRows && ovRows !== plan.overlays.length) WARN(`[C] ov-index 表行数 ${ovRows} ≠ 计划弹窗数 ${plan.overlays.length}（缩略图区可能重复计数，请人工确认）`);
    else if (ovRows) OK(`[C] ov-index 弹窗数 = 计划弹窗数（${ovRows}）`);
  }

  // ---------------- D. HTML 硬约束 ----------------
  // 白名单：黑白 + 呈现外壳色（画布/机身，不属于产品色）；其余 hex 必须登记在设计文档令牌表
  const allowedHex = new Set(['#fff', '#ffffff', '#000', '#000000', '#f0f0f0', '#0b0b0c']);
  if (designText) {
    for (const m of designText.match(/#[0-9a-fA-F]{3,8}\b/g) || []) allowedHex.add(m.toLowerCase());
  }
  const pageHtmlFiles = needFiles.filter(([n]) => n.endsWith('.html') && !n.endsWith('-states.html') && !n.startsWith('overlays/') && n !== 'interaction-map.html');
  const allHtml = needFiles.filter(([n]) => n.endsWith('.html'));
  let overflowChecks = 0;
  for (const [n, p] of allHtml) {
    if (!existsSync(p)) continue;
    const t = readFileSync(p, 'utf8');
    const isPageShot = pageHtmlFiles.some(([pn]) => pn === n);
    if (isPageShot) {
      if (/100vh/.test(t)) BAD(`[D] ${n} 出现 100vh（框架会被浏览器高度拉伸，禁止）`);
      if (/position\s*:\s*fixed/i.test(t)) BAD(`[D] ${n} 出现 position:fixed（应相对手机框架 absolute 定位）`);
      if (platform === 'mobile') {
        if (!/390/.test(t) || !/844/.test(t)) BAD(`[D] ${n} 未发现 390×844 手机框架尺寸`);
      }
      if (!/scrollbar-width\s*:\s*none|-webkit-scrollbar/.test(t)) BAD(`[D] ${n} 未隐藏滚动条（需 scrollbar-width/::-webkit-scrollbar）`);
      const ext = t.match(/(?:src|href)\s*=\s*["']https?:\/\//gi) || [];
      if (ext.length) BAD(`[D] ${n} 引用外部网络资源 ${ext.length} 处（视觉稿必须自包含）`);
      // 色值必须来自设计文档令牌表
      const hexes = new Set((t.match(/#[0-9a-fA-F]{3,8}\b/g) || []).map((x) => x.toLowerCase()));
      const stray = [...hexes].filter((h) => !allowedHex.has(h));
      if (stray.length) BAD(`[D] ${n} 使用设计文档未定义的色值：${stray.slice(0, 6).join(' ')}${stray.length > 6 ? ` 等 ${stray.length} 个` : ''}`);
      if (!/--usk-/.test(t)) WARN(`[D] ${n} 未引用 --usk-* 令牌（建议用令牌 + 精确数值落地）`);
      overflowChecks++;
    } else {
      if (/position\s*:\s*fixed/i.test(t) && platform === 'mobile' && n.includes('ov-')) BAD(`[D] ${n} 弹窗视觉稿出现 position:fixed`);
    }
  }
  if (overflowChecks) OK(`[D] 静态硬约束检查完成（${overflowChecks} 张页面视觉稿）`);

  // ---------------- E. 渲染实测（横向溢出 / 空白） ----------------
  let renderReport = null;
  if (!args['no-render']) {
    const jobsAll = [];
    const pv = PLATFORM_VIEWPORT[platform] || PLATFORM_VIEWPORT.mobile;
    for (const [n, p] of pageHtmlFiles) {
      if (!existsSync(p)) continue;
      jobsAll.push({ kind: 'page', html: p, out: join(tmpdir(), 'ids-check', n.replace(/[\\/]/g, '_') + '.png'), ...pv });
    }
    for (const o of plan.overlays) {
      const f = o.file || `${o.id.toLowerCase()}-overlay`;
      const p = join(lib, 'overlays', `${f}.html`);
      if (existsSync(p)) jobsAll.push({ kind: 'overlay', html: p, out: join(tmpdir(), 'ids-check', `ov_${f}.png`), ...pv });
    }
    if (jobsAll.length) {
      try {
        const res = await renderJobs(jobsAll);
        renderReport = res.map((r) => ({ html: basename(r.html), ok: r.ok, error: r.error, bytes: r.bytes, doc: r.metrics ? `${r.metrics.scrollWidth}x${r.metrics.scrollHeight}` : null, viewport: r.viewport }));
        const vp = parseViewport(pv.viewport);
        for (const r of res) {
          if (!r.ok) { BAD(`[E] 渲染失败 ${basename(r.html)}: ${r.error}`); continue; }
          if (r.bytes < 3000) BAD(`[E] ${basename(r.html)} 渲染结果过小（${r.bytes}B），疑似空白/加载失败`);
          if (r.metrics && r.metrics.scrollWidth > vp.width + 1) BAD(`[E] ${basename(r.html)} 横向溢出：文档宽 ${r.metrics.scrollWidth}px > 视口 ${vp.width}px`);
        }
        OK(`[E] 实测渲染 ${res.filter((r) => r.ok).length}/${res.length} 张（视口 ${pv.viewport}）：无横向溢出即通过`);
      } catch (e) {
        WARN(`[E] 渲染实测未执行：${e.message}（浏览器不可用时可用 --no-render 跳过）`);
      } finally {
        try { rmSync(join(tmpdir(), 'ids-check'), { recursive: true, force: true }); } catch {}
      }
    }
  } else {
    WARN('[E] 已按 --no-render 跳过实测渲染（横向溢出与空白图未验证）');
  }

  // ---------------- 输出 ----------------
  const verdict = fail.length ? '需要修改' : (warn.length ? '可以交付（有告警）' : '可以交付');
  const out = [];
  out.push(`结论：${verdict}`);
  out.push(`范围：产品「${product}」· 平台 ${platform} · ${versionTopic}`);
  out.push(`路径：界面库 ${lib}`);
  out.push(`      快照   ${visual}`);
  out.push('');
  if (fail.length) { out.push(`FAIL（${fail.length}）`); fail.forEach((m) => out.push('  ✗ ' + m)); out.push(''); }
  if (warn.length) { out.push(`WARN（${warn.length}）`); warn.forEach((m) => out.push('  ! ' + m)); out.push(''); }
  out.push(`PASS（${pass.length}）`);
  pass.forEach((m) => out.push('  ✓ ' + m));
  const text = out.join('\n');
  console.log(text);

  if (args.json) {
    const jsonPath = resolve(args.json === true ? 'check-result.json' : args.json);
    mkdirSync(join(jsonPath, '..'), { recursive: true });
    writeFileSync(jsonPath, JSON.stringify({ verdict, product, platform, versionTopic, pass, fail, warn, renderReport }, null, 2), 'utf8');
    console.log(`\nJSON 报告：${jsonPath}`);
  }
  process.exit(fail.length ? 1 : 0);
}

main().catch((e) => { console.error('ERROR: ' + e.message); process.exit(1); });
