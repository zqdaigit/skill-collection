---
name: interaction-design-squad
description: >-
  把产品需求（一句话或文档）变成可交付、可逐页确认的高保真交互设计交付包：需求分析（页面清单 + 验收标准）
  → 设计规范（令牌）→ 设计稿（总览图 / 每页视觉稿 / 状态图 / 弹窗 / 交互文档）→ 需求方确认。
  单 agent 依次戴上需求分析师、规范官、平台设计师、设计负责人的角色帽，完成整条设计链路。
  自带零依赖截图（Chrome/Edge headless）与交付包门禁校验脚本，产物按「界面库 + 变更快照」双写。
  适用于：设计 App / Web / 平板界面稿、出交互规格文档、UI 设计评审、把需求转成页面功能说明与验收标准、
  需求变更后重出设计稿。
---

# 交互设计小队（单 agent 版）

一个把「需求 → 设计稿」全流程做扎实的 skill：**先对齐需求，再定规范，再出图，最后逐页确认**。
四个阶段各有准出条件，两道需求方确认关卡不可跳过，交付包有脚本门禁兜底。

## 何时用 / 何时不用

**用**：用户要「做个界面设计」「出设计稿」「把需求拆成页面」「画状态图/弹窗」「出交互文档」「评审设计稿」「需求改版重出稿」。
**不用**：只需要一段文案、一个数据图表、或纯代码实现（那是开发阶段的事，本 skill 只到设计稿 + 交接材料为止）。

## 交付物契约（一眼看清）

```
<项目根>/src/resources/
├── <产品>-需求文档.md            ← 验收标准唯一真源（累计）
├── <产品>-设计文档.md            ← 视觉规范唯一真源（令牌 + 组件 + 平台变体）
├── <产品>-界面库/                ← 设计稿当前真源
│   ├── interaction-map.html/.png       ① 页面总览（页面清单表 + SVG 跳转图 + 缩略图）
│   ├── <page>.html/.png                ② 每页视觉稿（高保真静态稿）
│   ├── <page>-states.html/.png         ③ 每页状态与流转图（状态卡：触发/表现/出口）
│   └── overlays/ov-index.html/.png     ④ 弹窗总清单
│       overlays/ov-NN-<name>.html/.png ⑤ 每个弹窗/提示视觉稿
└── changes/<版本>-<变更主题>/           ← 本次变更留痕（只增不删）
    ├── 需求变更内容.md  ├── 验收文档.md  ├── 设计文档.md
    ├── 交互文档.md                   ← 文字规格（8 章节，给实现方读）
    └── visual/                       ← 界面快照（与界面库双写，内容一致）
```

工作根另有 **`design-plan.json`**：页面清单 / 每页状态 / 弹窗清单 / 跳转关系的**单一真源**，结构图与门禁都由它推导。

> 目录前缀（`src/resources`）是默认契约；项目里有别的约定时，用 `--lib` / `--visual` 参数指向实际路径即可，其余规则不变。

## 流程：4 阶段 + 2 关卡 + 门禁

| 阶段 | 角色帽 | 主要产出 | 准出门槛 |
|---|---|---|---|
| **1 需求分析** | 需求分析师 | 页面清单 + 功能点（User Story + MoSCoW）+ 验收标准（Given-When-Then）+ 待确认项 | 硬约束逐条过 → **需求方确认**（关卡①） |
| **2 设计规范** | 规范官 | `<产品>-设计文档.md`（令牌 / 组件 / 平台变体） | 令牌表覆盖设计稿要用到的全部色值 |
| **3 设计稿** | 平台设计师 | design-plan + 交付包五件套（结构图由脚本生成，视觉稿手写） | `check-deliverable.mjs` 无 FAIL + 看图自查 |
| **4 需求方确认** | 设计负责人 | 三层提审（总览 → 逐页 → 弹窗）+ 确认记录 | **需求方逐页确认**（关卡②）→ 交接材料 |

动手前**必读**对应阶段的 reference（见文末索引）；每个阶段结束前逐项过准出清单。**上一阶段没过，不进下一阶段。**

## 30 秒上手（命令）

```bash
SKILL_ROOT="<本 skill 目录绝对路径>"
LIB="<项目根>/src/resources/<产品>-界面库"
VIS="<项目根>/src/resources/changes/<版本>-<变更主题>/visual"

# ① 先写 design-plan.json + 每页 <page>.html + overlays/ov-xx.html（手写设计部分）
# ② 生成结构图（interaction-map / <page>-states / ov-index）
node "$SKILL_ROOT/scripts/build-diagrams.mjs" --plan design-plan.json --lib "$LIB"
# ③ 渲染全部 PNG（页面/弹窗用平台视口，总览/状态/清单用桌面视口；自动探测 Chrome/Edge，零依赖）
node "$SKILL_ROOT/scripts/render-shots.mjs"  --plan design-plan.json --lib "$LIB"
# ④ 双写：同步本次界面为变更快照
node "$SKILL_ROOT/scripts/sync-snapshot.mjs" --plan design-plan.json --lib "$LIB" --visual "$VIS"
# ⑤ 门禁：完整性 + 硬约束 + 实测渲染（退出码非 0 = 有 FAIL，必须修完）
node "$SKILL_ROOT/scripts/check-deliverable.mjs" --plan design-plan.json --project "<项目根>"
```

依赖：**Node ≥ 21**（内置 WebSocket）+ 系统 **Chrome 或 Edge**。都没有时设 `RENDER_BROWSER=<浏览器路径>`。
Windows 上用 PowerShell 等价命令；路径含空格要加引号。

单张出图也可：`node scripts/render-shots.mjs --html a.html --out a.png --viewport 470x924 --dsf 2`
（默认**全页截图**，设计稿必须完整；只想截首屏加 `--viewport-only`）

## 关键规则（违反即返工）

1. **两道关卡不可自判通过**：需求确认、设计稿确认只能由需求方给出；AI 说「已完成」不算。
2. **单一真源**：页面数/状态数/弹窗数只在 `design-plan.json` 里定义一次，需求文档、结构图、交互文档三方必须一致。
3. **色值只取设计文档令牌表**：需要新颜色 → 先写进 `<产品>-设计文档.md` 令牌表再用（门禁会拦）。
4. **设计稿规则**：框架固定尺寸（移动端 390×844，禁 `100vh`、禁 `position:fixed`）、滚动条隐藏、8 点网格、触控 ≥44×44、自包含静态 HTML（不发请求、不做路由）。
5. **每个界面都要有 PNG**：只给 HTML 不截图 = 不合格；改完 HTML 必须重渲。
6. **弹窗要出完整状态**：页面 + 遮罩 + 弹层，不是孤零零一个框。
7. **双写**：界面库（当前真源）与 `changes/<版本>/visual/`（快照）必须同步且内容一致。
8. **只改被要求的范围**：不顺手重构、不改无关页面；越界要在汇报里标 `[越界]`。
9. **不放空话**：汇报只给「文件路径 + 结论 + 待确认项」，规格细节指向文件，不把正文抄进对话。

## 角色帽（依次切换，各自读自己的 reference）

| 帽子 | 心里要盯的事 |
|---|---|
| 需求分析师 | 页面清单完整吗？每个功能点有角色和价值吗？验收标准能逐条勾吗？还有哪些歧义没问？ |
| 规范官 | 一产品一规范；令牌表齐不齐？平台变体定义了吗？色值有没有编造？ |
| 平台设计师 | 框架没被拉伸吧？状态够 3 个吗？弹窗都出图了吗？逻辑闭环有没有断点？视觉够不够「设计过」？ |
| 设计负责人 | 门禁过了吗？图我亲眼看过了吗？提审按「总览→逐页→弹窗」组织了吗？确认记录写了吗？ |

## 文件索引（按需读，不要一次全读）

| 文件 | 什么时候读 |
|---|---|
| `references/stage1-requirement-analysis.md` | 阶段 1 开工前（硬约束清单 + 落盘位置） |
| `references/stage2-design-system.md` | 阶段 2 开工前（令牌体系 + 何时需要建规范） |
| `references/stage3-design-deliverables.md` | 阶段 3 开工前（**核心**：交付包要求 + 命令序列 + 自检） |
| `references/stage4-signoff.md` | 阶段 4 开工前（提审组织 + 确认处理 + 交接材料） |
| `references/platform-hard-constraints.md` | 出视觉稿前（三端硬约束 + 框架视口 + 弹窗呈现） |
| `references/quality-gates.md` | 每次交付前（门禁项 + 评审清单 + 五问自检 + 失败模式） |
| `references/templates/*.md` | 写文档时直接套模板 |
| `references/templates/design-plan.example.json` | 写 plan 时照抄结构 |
| `assets/tokens.css` | 建立/补齐设计文档令牌表 |
| `assets/phone-frame.html` / `tablet-frame.html` / `web-frame.html` | 出视觉稿时复制基线改造 |
| `scripts/*.mjs` | 见上「30 秒上手」 |

## 快速自检（收尾前 6 问）

1. 产物**真的存在**吗（列目录核实，不凭记忆）？
2. 每张 PNG 我**打开看过**吗（框架完整、无空白、无溢出）？
3. 页面数 / 状态数 / 弹窗数与 `design-plan.json`、需求文档**对得上**吗？
4. `check-deliverable.mjs` **退出码是 0** 吗？
5. 界面库与快照**内容一致**吗？
6. 有没有**我没验证到的部分**（要如实说明，别把「没查」说成「没问题」）？

## 范围边界

- 本 skill 到**设计稿 + 交接材料**为止：不写业务实现代码、不做运行排障、不部署。
- 交付给实现方时，明确「视觉稿是设计呈现物，不是生产代码」，并要求按交互文档规格重写。
