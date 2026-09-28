#!/usr/bin/env node
/**
 * build-diagrams.mjs — 从 design-plan.json 生成交付包中的三类「结构图」HTML
 *   · interaction-map.html        页面总览图（统计行 + 页面清单表 + SVG 跳转关系图 + 缩略图区）
 *   · <page.file>-states.html     每页状态流转图（状态节点 + 流转箭头 + 弹窗/动效触点）
 *   · overlays/ov-index.html      弹窗/提示/浮层总清单图（缩略图网格 + 清单表）
 *
 * 用法： node build-diagrams.mjs --plan <design-plan.json> --lib <界面库目录>
 *
 * 设计原则：
 *   - 结构图由确定性脚本生成（禁止手搓、禁止 ASCII 线框图），保证「页面数=清单数、OV 引用不遗漏」；
 *   - 页面视觉稿（<page>.html）与弹窗视觉稿（ov-*.html）仍由设计师手工设计，本脚本只管结构图；
 *   - 生成物可重复生成、幂等覆盖；缩略图区引用各页 PNG（先渲染页面 PNG，再渲染本图）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PLATFORM_LABEL = { mobile: '移动端', tablet: '平板端', 'tablet-portrait': '平板端（竖屏）', web: 'Web 端' };

const CSS = `
  *{box-sizing:border-box}
  :root{--ink:#0f172a;--ink2:#475569;--ink3:#94a3b8;--line:#e2e8f0;--bg:#eef1f6;--card:#fff;--brand:#2563eb;--brand-soft:#eff4ff;--ok:#0f9d58;--warn:#d97706}
  html,body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.65 "PingFang SC","Microsoft YaHei",system-ui,-apple-system,"Segoe UI",sans-serif}
  .wrap{max-width:1360px;margin:0 auto;padding:32px 24px 56px}
  header.page{background:linear-gradient(135deg,#1e3a8a,#2563eb);color:#fff;border-radius:18px;padding:26px 30px;box-shadow:0 10px 30px rgba(37,99,235,.18)}
  header.page h1{margin:0 0 8px;font-size:24px;letter-spacing:.2px}
  header.page .sub{opacity:.9;font-size:13px}
  .stats{display:flex;gap:12px;margin-top:18px;flex-wrap:wrap}
  .stat{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);border-radius:12px;padding:10px 18px;min-width:104px}
  .stat b{display:block;font-size:22px;line-height:1.2}
  .stat span{font-size:12px;opacity:.88}
  section.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:22px 24px;margin-top:22px;box-shadow:0 6px 18px rgba(15,23,42,.05)}
  section.card>h2{margin:0 0 4px;font-size:17px}
  section.card>.hint{margin:0 0 16px;color:var(--ink3);font-size:12.5px}
  table{width:100%;border-collapse:collapse;font-size:13.5px}
  th,td{border-bottom:1px solid var(--line);padding:10px 12px;text-align:left;vertical-align:top}
  th{background:#f8fafc;font-weight:600;color:var(--ink2);white-space:nowrap}
  tr:last-child td{border-bottom:none}
  code{background:#f1f5f9;border-radius:6px;padding:1px 6px;font-size:12.5px;color:#334155;font-family:ui-monospace,Menlo,Consolas,monospace}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;margin-top:6px}
  .thumb{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fafbfc}
  .thumb img{display:block;width:100%;height:auto;background:#fff}
  .thumb .cap{padding:8px 10px;font-size:12.5px;color:var(--ink2);border-top:1px solid var(--line)}
  .badge{display:inline-block;border-radius:999px;padding:1px 9px;font-size:11.5px;font-weight:600;margin-right:6px}
  .badge.ov{background:#fff7ed;color:#c2410c;border:1px solid #fed7aa}
  .badge.mo{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}
  .badge.page{background:var(--brand-soft);color:#1d4ed8;border:1px solid #c7d7fe}
  .empty{color:var(--ink3);font-size:13px;padding:14px 0}
  /* 状态清单（不画伪造的顺序箭头：状态之间无固定先后，流转关系写在各状态的「触发 / 出口」里） */
  .flow{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:14px}
  .snode{border:1px solid var(--line);border-radius:12px;padding:14px 16px;background:#fff;box-shadow:0 4px 12px rgba(15,23,42,.04)}
  .snode .t{font-weight:700;font-size:14.5px;margin-bottom:6px}
  .snode .r{font-size:13px;color:var(--ink2);margin-top:2px}
  .snode .r b{color:var(--ink);font-weight:600}
  .snode.start{border-left:4px solid var(--brand)}
  .snode .idx{display:inline-block;min-width:22px;height:22px;line-height:22px;text-align:center;border-radius:999px;
              background:var(--brand-soft);color:#1d4ed8;font-size:12px;font-weight:700;margin-right:8px;vertical-align:1px}
  th.idc,td.idc{white-space:nowrap}
`;

function header(title, sub, stats = []) {
  const cells = stats.filter((s) => s && s.n !== undefined && s.n !== '')
    .map((s) => `<div class="stat"><b>${esc(s.n)}</b><span>${esc(s.label)}</span></div>`).join('');
  return `<header class="page">
    <h1>${esc(title)}</h1>
    <div class="sub">${esc(sub)}</div>
    <div class="stats">${cells}</div>
  </header>`;
}

function globalStats(plan) {
  const pages = plan.pages || [];
  const states = pages.reduce((n, p) => n + ((p.states || []).length), 0);
  return [
    { n: pages.length, label: '页面数' },
    { n: states, label: '状态数' },
    { n: (plan.overlays || []).length, label: '弹窗/提示数' },
  ];
}

/* ---------------- interaction-map ---------------- */
function jumpSvg(plan) {
  const pages = plan.pages || [];
  const n = pages.length;
  if (!n) return '<div class="empty">无页面</div>';
  const cols = Math.min(4, n);
  const rows = Math.ceil(n / cols);
  const NW = 232, NH = 88, GX = 96, GY = 128, PAD = 20;
  const W = PAD * 2 + cols * NW + (cols - 1) * GX;
  const H = PAD * 2 + rows * NH + (rows - 1) * GY;
  const idx = new Map(pages.map((p, i) => [p.id, i]));
  const box = (i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const x = PAD + c * (NW + GX), y = PAD + r * (NH + GY);
    return { x, y, cx: x + NW / 2, cy: y + NH / 2 };
  };
  const defs = `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#93c5fd"/></marker></defs>`;
  let nodes = '';
  pages.forEach((p, i) => {
    const b = box(i);
    const hasIn = pages.some((q) => (q.transitions || []).some((t) => t.to === p.id));
    nodes += `
      <g>
        <rect x="${b.x}" y="${b.y}" width="${NW}" height="${NH}" rx="14" fill="#ffffff" stroke="${hasIn ? '#c7d7fe' : '#e2e8f0'}" stroke-width="1.5"/>
        <text x="${b.x + 18}" y="${b.y + 30}" font-size="15" font-weight="700" fill="#0f172a">${esc(p.name)}</text>
        <text x="${b.x + 18}" y="${b.y + 52}" font-size="12.5" fill="#64748b">${esc(p.id)} · ${(p.states || []).length} 个状态 · ${(p.overlays || []).length} 个弹窗</text>
        <text x="${b.x + 18}" y="${b.y + 72}" font-size="12.5" fill="#94a3b8">${esc((p.entry || '').slice(0, 26))}</text>
      </g>`;
  });
  let links = '';
  pages.forEach((p, i) => {
    const a = box(i);
    for (const tr of (p.transitions || [])) {
      const j = idx.get(tr.to);
      if (j === undefined || j === i) continue;
      const b = box(j);
      const dx = b.cx - a.cx, dy = b.cy - a.cy;
      let sx, sy, tx, ty, path, lx, ly;
      if (Math.abs(dx) >= Math.abs(dy)) {
        const s = Math.sign(dx);
        sx = a.cx + s * (NW / 2); sy = a.cy;
        tx = b.cx - s * (NW / 2); ty = b.cy;
        const c = (tx - sx) * 0.45;
        path = `M${sx},${sy} C${sx + c},${sy} ${tx - c},${ty} ${tx},${ty}`;
        lx = (sx + tx) / 2; ly = (sy + ty) / 2 - 10;
      } else {
        const s = Math.sign(dy);
        sx = a.cx; sy = a.cy + s * (NH / 2);
        tx = b.cx; ty = b.cy - s * (NH / 2);
        const c = (ty - sy) * 0.45;
        path = `M${sx},${sy} C${sx},${sy + c} ${tx},${ty - c} ${tx},${ty}`;
        lx = (sx + tx) / 2 + 12; ly = (sy + ty) / 2;
      }
      links += `<path d="${path}" fill="none" stroke="#93c5fd" stroke-width="1.8" marker-end="url(#ah)"/>
      <text x="${lx}" y="${ly}" font-size="12" fill="#1d4ed8" text-anchor="middle" style="paint-order:stroke;stroke:#fff;stroke-width:4px">${esc(tr.action || '')}</text>`;
    }
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="max-width:100%">${defs}${links}${nodes}</svg>`;
}

function interactionMapHtml(plan) {
  const pages = plan.pages || [];
  const ovs = plan.overlays || [];
  const ovByPage = new Map();
  ovs.forEach((o) => {
    if (!ovByPage.has(o.page)) ovByPage.set(o.page, []);
    ovByPage.get(o.page).push(o.id);
  });
  const rows = pages.map((p) => `<tr>
      <td class="idc"><code>${esc(p.id)}</code></td>
      <td><b>${esc(p.name)}</b>${p.purpose ? `<div style="color:#64748b;font-size:12.5px">${esc(p.purpose)}</div>` : ''}</td>
      <td>${esc(p.entry || '—')}</td>
      <td>${(p.states || []).length}</td>
      <td>${(ovByPage.get(p.id) || []).join(' ') || '—'}</td>
    </tr>`).join('');

  const thumbs = pages.map((p) => {
    const file = p.file || p.id.toLowerCase();
    return `<div class="thumb"><img src="${esc(file)}.png" alt="${esc(p.name)}"><div class="cap"><span class="badge page">${esc(p.id)}</span>${esc(p.name)}</div></div>`;
  }).join('');

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${esc(plan.product)} 页面总览</title><style>${CSS}</style></head>
<body><div class="wrap">
  ${header(`${plan.product} · 页面总览`, `${PLATFORM_LABEL[plan.platform] || plan.platform} · 版本 ${plan.version || '—'} · ${plan.changeTopic || ''}`, globalStats(plan))}
  <section class="card">
    <h2>页面清单</h2>
    <p class="hint">页面总数以本表为准（${pages.length} 页）；设计稿交付包必须与此表逐页对应，缺页/多页即不合格。</p>
    <table><thead><tr><th class="idc">编号</th><th>页面名 / 用途</th><th>入口</th><th>状态数</th><th>弹窗/提示</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">无页面</td></tr>'}</tbody></table>
  </section>
  <section class="card">
    <h2>页面跳转关系</h2>
    <p class="hint">节点 = 页面，箭头 = 跳转，箭头旁为触发操作。所有跳转必须双向可回（有进入必有返回路径）。</p>
    ${jumpSvg(plan)}
  </section>
  <section class="card">
    <h2>页面缩略图</h2>
    <p class="hint">每页视觉稿缩略图；完整尺寸见同目录 <code>&lt;page&gt;.png</code> 与 <code>&lt;page&gt;.html</code>。</p>
    <div class="grid">${thumbs || '<div class="empty">无页面</div>'}</div>
  </section>
</div></body></html>`;
}

/* ---------------- <page>-states ---------------- */
function statesHtml(plan, page) {
  const states = page.states || [];
  const parts = [];
  states.forEach((s, i) => {
    const badges = [];
    if ((s.overlays || []).length) (s.overlays || []).forEach((o) => badges.push(`<span class="badge ov">此处触发 ${esc(o)}</span>`));
    if ((s.motion || []).length) (s.motion || []).forEach((m) => badges.push(`<span class="badge mo">动效：${esc(m)}</span>`));
    parts.push(`<div class="snode${i === 0 ? ' start' : ''}">
      <div class="t"><span class="idx">${i + 1}</span>${esc(s.name)}${i === 0 ? '<span style="font-weight:400;color:#94a3b8;font-size:12.5px"> · 首屏默认状态</span>' : ''}</div>
      <div class="r"><b>触发</b>：${esc(s.trigger || '—')}</div>
      <div class="r"><b>表现</b>：${esc(s.behavior || '—')}</div>
      <div class="r"><b>出口</b>：${esc(s.exit || '—')}</div>
      ${badges.length ? `<div class="r" style="margin-top:8px">${badges.join('')}</div>` : ''}
    </div>`);
  });
  const ovs = (plan.overlays || []).filter((o) => o.page === page.id);
  const motionCount = states.reduce((n, s) => n + ((s.motion || []).length), 0);
  const ovList = ovs.length
    ? `<ul style="margin:6px 0 0;padding-left:18px;color:#475569;font-size:13px">${ovs.map((o) => `<li><span class="badge ov">${esc(o.id)}</span>${esc(o.name)}（触发：${esc(o.trigger || '—')}）</li>`).join('')}</ul>`
    : '<div class="empty">本页无弹窗/提示</div>';

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${esc(page.name)} 状态流转</title><style>${CSS}</style></head>
<body><div class="wrap">
  ${header(`${page.name} · 状态与流转`, `${plan.product} · ${page.id} · ${PLATFORM_LABEL[plan.platform] || plan.platform} · 共 ${states.length} 个状态`, [
    { n: states.length, label: '本页状态数' },
    { n: ovs.length, label: '本页弹窗/提示' },
    { n: motionCount, label: '本页动效触点' },
  ])}
  <section class="card">
    <h2>状态清单与流转</h2>
    <p class="hint">每个状态列出「触发条件 / 表现要点 / 出口（可去向哪里）」——状态的进入条件看<b>触发</b>，离开后的去向看<b>出口</b>；弹窗与动效触点以标签标注。状态编号仅为清单序号，不代表固定的先后顺序。</p>
    <div class="flow">${parts.join('') || '<div class="empty">无状态</div>'}</div>
  </section>
  <section class="card">
    <h2>弹窗 / 提示触点</h2>
    <p class="hint">本页触发的弹窗/提示清单，独立视觉稿见 <code>overlays/</code>。</p>
    ${ovList}
  </section>
</div></body></html>`;
}

/* ---------------- overlays/ov-index ---------------- */
function ovIndexHtml(plan) {
  const ovs = plan.overlays || [];
  const rows = ovs.map((o) => `<tr>
      <td class="idc"><code>${esc(o.id)}</code></td>
      <td><b>${esc(o.name)}</b><div style="color:#64748b;font-size:12.5px">${esc(o.type || '')}</div></td>
      <td><span class="badge page">${esc(o.page || '—')}</span></td>
      <td>${esc(o.trigger || '—')}</td>
      <td>${esc(o.content || '—')}</td>
      <td>${esc(o.buttons || '—')}</td>
      <td>${esc(o.exit || '—')}</td>
    </tr>`).join('');
  const thumbs = ovs.map((o) => {
    const file = o.file || `${o.id.toLowerCase()}-overlay`;
    return `<div class="thumb"><img src="${esc(file)}.png" alt="${esc(o.name)}"><div class="cap"><span class="badge ov">${esc(o.id)}</span>${esc(o.name)}</div></div>`;
  }).join('');
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>弹窗 / 提示总清单</title><style>${CSS}</style></head>
<body><div class="wrap">
  ${header(`${plan.product} · 弹窗 / 提示 / 浮层清单`, `${PLATFORM_LABEL[plan.platform] || plan.platform} · 共 ${ovs.length} 个`, [
    { n: ovs.length, label: '弹窗/提示数' },
    { n: new Set(ovs.map((o) => o.page)).size, label: '归属页面数' },
    { n: new Set(ovs.map((o) => o.type || '未分类')).size, label: '类型数' },
  ])}
  <section class="card">
    <h2>清单</h2>
    <p class="hint">OV 编号与各页状态图、交互文档中的引用必须逐一对应（无遗漏、无多余）。</p>
    <table><thead><tr><th class="idc">编号</th><th>名称</th><th>归属页面</th><th>触发操作</th><th>内容</th><th>按钮/操作</th><th>出口</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="empty">无弹窗/提示</td></tr>'}</tbody></table>
  </section>
  <section class="card">
    <h2>缩略图</h2>
    <div class="grid">${thumbs || '<div class="empty">无弹窗/提示</div>'}</div>
  </section>
</div></body></html>`;
}

/* ---------------- main ---------------- */
function main() {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2); const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++; }
  }
  if (!args.plan || !args.lib) {
    console.error('用法: node build-diagrams.mjs --plan <design-plan.json> --lib <界面库目录>');
    process.exit(2);
  }
  const planPath = resolve(args.plan);
  if (!existsSync(planPath)) throw new Error(`design-plan.json 不存在: ${planPath}`);
  const plan = JSON.parse(readFileSync(planPath, 'utf8'));
  plan.pages = plan.pages || [];
  plan.overlays = plan.overlays || [];
  const lib = resolve(args.lib);
  mkdirSync(join(lib, 'overlays'), { recursive: true });

  const written = [];
  const write = (p, content) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, content, 'utf8'); written.push(p); };

  write(join(lib, 'interaction-map.html'), interactionMapHtml(plan));
  for (const page of plan.pages) {
    const file = page.file || page.id.toLowerCase();
    write(join(lib, `${file}-states.html`), statesHtml(plan, page));
  }
  write(join(lib, 'overlays', 'ov-index.html'), ovIndexHtml(plan));

  console.log(`已生成 ${written.length} 个结构图：`);
  for (const w of written) console.log('  ' + w);
  console.log(`页面数=${plan.pages.length} 弹窗数=${plan.overlays.length}`);
}

main();
