#!/usr/bin/env node
/**
 * sync-snapshot.mjs — 把总界面库中的本次界面文件同步为「本次变更快照」
 *
 * 用法： node sync-snapshot.mjs --plan <design-plan.json> --lib <界面库目录> --visual <快照目录>
 *
 * 规则（对应 references/stage3-design-deliverables.md 的双写要求）：
 *   - 界面库 = 当前真源（始终完整最新）；快照 = 本次变更留痕（只增不删）；
 *   - 只同步 design-plan.json 枚举到的文件（interaction-map / 每页视觉稿 / 每页状态图 / overlays），
 *     不做整目录拷贝，避免把历史页面误当本次变更；
 *   - 源文件缺失 = 报错（说明交付包不完整），退出码非 0。
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';

function main() {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2); const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++; }
  }
  if (!args.plan || !args.lib || !args.visual) {
    console.error('用法: node sync-snapshot.mjs --plan <design-plan.json> --lib <界面库目录> --visual <快照目录>');
    process.exit(2);
  }
  const plan = JSON.parse(readFileSync(resolve(args.plan), 'utf8'));
  const lib = resolve(args.lib);
  const visual = resolve(args.visual);

  const rels = ['interaction-map'];
  for (const p of plan.pages || []) {
    const f = p.file || p.id.toLowerCase();
    rels.push(f, `${f}-states`);
  }
  rels.push(join('overlays', 'ov-index'));
  for (const o of plan.overlays || []) {
    rels.push(join('overlays', o.file || `${o.id.toLowerCase()}-overlay`));
  }

  const copied = [];
  const missing = [];
  for (const rel of rels) {
    for (const ext of ['.html', '.png']) {
      const src = join(lib, rel + ext);
      const dst = join(visual, rel + ext);
      if (!existsSync(src)) { missing.push(rel + ext); continue; }
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
      copied.push({ rel: rel + ext, bytes: statSync(dst).size });
    }
  }

  for (const c of copied) console.log(`OK   ${c.rel} (${c.bytes}B)`);
  if (missing.length) {
    console.log(`\n缺失 ${missing.length} 个文件（界面库中不存在，交付包不完整）：`);
    for (const m of missing) console.log('  MISSING ' + m);
    console.log(`\n完成：同步 ${copied.length} 个 / 缺失 ${missing.length} 个  →  ${visual}`);
    process.exit(1);
  }
  console.log(`\n完成：同步 ${copied.length} 个文件  →  ${visual}`);
}

main();
