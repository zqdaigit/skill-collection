# 阶段 3：设计稿交付包（核心阶段）

> 角色帽：**平台设计师**（移动端 / 平板端 / Web 端）。目标：产出「看一眼就懂、照着能做」的设计稿交付包——**图面产物 + 文字规格**。
> 一句话原则：**交付包 = 单一真源 plan + 结构图 + 每页视觉稿 + 每页状态图 + 弹窗图 + 交互文档，双写界面库与变更快照。**

## 0. 开工顺序（强制）

1. 读 `src/resources/<产品>-需求文档.md`（页面清单 + 功能点 + 验收标准）与 `<产品>-设计文档.md`（令牌 + 组件 + 平台变体）。
2. 读本文件与 `references/platform-hard-constraints.md`（平台硬约束）。
3. 缺需求文档或设计文档 → **停下来补，不要凭空设计**。
4. 写 `design-plan.json`（本阶段的单一真源，见下）。

## 1. 单一真源：design-plan.json

放在工作目录根（如 `<项目根>/design-plan.json`）。结构图与门禁校验全部由它推导，**禁止口头约定页面/状态/弹窗**。

```json
{
  "product": "巡检助手", "platform": "mobile", "version": "v1.0", "changeTopic": "初版设计",
  "style": { "dataUi": "usk-default", "dataTheme": "minimal-saas", "dataMode": "light" },
  "pages": [{
    "id": "P01", "name": "设备列表", "file": "p01-device-list",
    "purpose": "查看全部设备状态并进入详情", "entry": "底部 Tab「设备」",
    "states": [{ "name": "默认态", "trigger": "…", "behavior": "…", "exit": "…", "overlays": ["OV-01"], "motion": ["下拉刷新"] }],
    "overlays": ["OV-01"],
    "transitions": [{ "to": "P02", "action": "点击设备卡片" }]
  }],
  "overlays": [{ "id": "OV-01", "name": "筛选弹层", "file": "ov-01-filter", "page": "P01",
                 "type": "底部弹层", "trigger": "点击筛选", "content": "…", "buttons": "重置/确定", "exit": "…" }]
}
```

规则：`file` 用小写英文 kebab-case；每页 `states` ≥3；`page.overlays` 与 `overlay.page` 双向一致；`id` 唯一。

完整示例见 `references/templates/design-plan.example.json`。

## 2. 交付包结构（五件套，缺一不可）

```
src/resources/<产品>-界面库/                     ← 当前真源（始终完整最新）
├── interaction-map.html / .png                ① 页面总览图（统计行 + 页面清单表 + SVG 跳转图 + 缩略图）
├── <page>.html / .png                         ② 每页视觉稿（390×844 框架内的高保真静态稿）
├── <page>-states.html / .png                  ③ 每页状态流转图
└── overlays/
    ├── ov-index.html / .png                   ④ 弹窗/提示总清单
    └── ov-<NN>-<name>.html / .png             ⑤ 每个弹窗/提示独立视觉稿

src/resources/changes/<版本>-<变更主题>/visual/   ← 本次变更快照（与界面库同步，只增不删）
src/resources/changes/<版本>-<变更主题>/交互文档.md ← 文字规格（8 章节）
```

**完整性基准**：`interaction-map` 页面数 = 需求文档页面清单数；`ov-index` 弹窗数 = 各页规格引用的 OV 总数。对不上 = 不合格，禁止提审。

## 3. 各交付物要求

### ① 页面总览图 interaction-map（脚本生成）
含产品/平台/版本、统计行（总页数/总状态数/总弹窗数）、页面清单表、**SVG 跳转关系图**（节点=页面、箭头=跳转、箭头旁标触发操作，禁止 ASCII 线框图）、每页缩略图。需求方第一眼看的就是它。

### ② 每页视觉稿（手写，核心交付物）
- **静态高保真 HTML**，复制 `assets/phone-frame.html`（或 tablet/web 基线）后改造内容区：真实呈现页面结构、组件、间距、层级、颜色、状态。
- 规则（详见 `references/platform-hard-constraints.md`）：框架固定尺寸、内容框架内滚动、滚动条隐藏、**禁 `100vh` / `position:fixed`**、8 点网格、触控 ≥44×44、色值只取设计文档令牌表。
- **禁止**：文字描述代替视觉稿、ASCII 布局稿、空壳占位、模板感拼装（信息卡要卡片化、入口要图标+副标题+箭头、关键数据要有层级与质感）。
- 纯静态：不写业务逻辑、不发请求、不做路由。
- 多关键状态的页面，每个状态一张 PNG（如 `<page>-empty.png`）。

### ③ 每页状态与流转图（脚本生成）
每个状态一张卡片：状态名 + **触发条件**（怎么进入这个状态）+ 表现要点 + **出口**（离开后去哪）；弹窗触点（`此处触发 OV-xx`）、动效触点（`动效：xxx`）以标签标注。状态数 ≥3 且与规格状态清单一致。
- **不要画状态之间的顺序箭头**：状态之间没有固定先后（如「空态」并非从「默认态」流过来），按列表顺序连线会伪造出并不存在的流转关系。流转关系写在各状态的触发/出口字段里，图例已注明这一点。
- 头部统计必须是**本页**数据（本页状态数 / 本页弹窗·提示 / 本页动效触点）；单页图上出现全局页面数会让需求方误读。

### ④⑤ 弹窗/提示视觉稿（手写）
每个弹窗一个文件，呈现**弹出后的完整页面状态**（页面 + 遮罩 + 弹层），标注 OV 编号/触发/内容/按钮/出口；覆盖对话框、底部弹层、Toast、错误横幅、空态引导、菜单/浮层、下拉刷新态等。`ov-index` 由脚本生成。

### ⑥ 交互文档（8 章节，固定结构）
`布局要点 / 交互规则 / 状态清单 / 弹窗·提示清单 / 动效清单 / 逻辑闭环表 / 令牌引用与精确数值 / 验收标准`。
- 模板：`references/templates/interaction-doc.md`。
- **逻辑闭环表**（硬核查项）：功能点 | 操作 | 响应 | 结果（跳转页面 / 弹窗 OV-xx / 提示 / 状态切换）。**禁止悬空操作**——每个操作必须有响应，每个响应必须有对应设计。
- **动效清单** ≥3 类（按压反馈 / 页面过渡 / 状态切换 / 数据滚动 / loading），含触发、时长、缓动、参数。
- 令牌引用必须**同时给精确数值**（`--usk-primary: #2563eb`、`--usk-radius-md: 12px`）。
- 多状态页面写明「交互模拟控制台」需求（给实现方切换状态用）。

## 4. 执行命令序列（复制即用）

```bash
SKILL_ROOT="<skill 目录绝对路径>"
PROJ="<项目根>"                        # 例如 ./my-app
LIB="$PROJ/src/resources/<产品>-界面库"
VIS="$PROJ/src/resources/changes/<版本>-<变更主题>/visual"

# ① 手写：design-plan.json、每页 <page>.html、每个 overlays/ov-xx.html
# ② 生成结构图（interaction-map / <page>-states / ov-index）
node "$SKILL_ROOT/scripts/build-diagrams.mjs" --plan design-plan.json --lib "$LIB"
# ③ 渲染全部 PNG（页面与弹窗用平台视口，总览/状态/清单用桌面视口；零依赖）
node "$SKILL_ROOT/scripts/render-shots.mjs"  --plan design-plan.json --lib "$LIB"
# ④ 双写：把本次界面同步为变更快照
node "$SKILL_ROOT/scripts/sync-snapshot.mjs" --plan design-plan.json --lib "$LIB" --visual "$VIS"
# ⑤ 门禁：完整性 + 硬约束 + 实测渲染
node "$SKILL_ROOT/scripts/check-deliverable.mjs" --plan design-plan.json --project "$PROJ"
```

注意事项：
- 渲染顺序是「页面/弹窗 PNG → 总览/清单 PNG」（脚本已按此排序；单独重渲总览图前先确保页面 PNG 已生成，否则缩略图会破图）。
- `check-deliverable.mjs` 退出码非 0 = 有 FAIL，**必须修完再提审**；WARN 需人工判断是否接受。
- 修改后重跑 ②③④⑤（结构图与 PNG 都是生成物，不要手改 PNG）。

## 5. 自检清单（提审前逐项过，与门禁脚本互为补充）

**完整度**
- [ ] interaction-map 页面数 = 需求文档页面清单数；ov-index 弹窗数 = 各页引用数
- [ ] 每页有视觉稿（HTML+PNG）、状态图（HTML+PNG）、交互文档段落
- [ ] 每页状态 ≥3 且与状态图一致；每页动效 ≥3 类；逻辑闭环表无悬空操作
- [ ] 界面库与变更快照**同名同内容**（双写到位）

**质量**
- [ ] 视觉焦点明确；无裸文本网格、无纯文字行、无静态占位
- [ ] 同类组件样式一致（按钮/列表项/卡片高度、间距、圆角统一）
- [ ] 页面内无重复功能（同一功能不在多处出现）
- [ ] 字号 ≤4 级、字重 ≤2 种；文字不截断、不变形

**平台硬约束**（移动端逐条，见 references/platform-hard-constraints.md）
- [ ] 框架 390×844 未被拉伸；外框圆角/状态栏/底部完整不裁切
- [ ] 内容框架内滚动、滚动条不可见、无横向溢出
- [ ] 底部导航贴框架底部（absolute，非 fixed）；主按钮 48 / 次按钮 44 / 输入框 44
- [ ] 触控目标 ≥44×44；间距均为 4/8 倍数

**看图自查（强制）**
- [ ] 已用图像查看能力打开每张 PNG：真实渲染、无空白、无样式丢失、无残留滚动条、框架完整
- [ ] 交付物路径与汇报内容一致（不许说一套存一套）

## 6. 常见失败模式

| 失败 | 后果 | 防法 |
|---|---|---|
| 只给 HTML 不截图 | 需求方看不到，等于没交付 | 每页/每弹窗必须出 PNG |
| `100vh` / `position:fixed` | 手机框被拉长、底部导航跑到浏览器底部 | 门禁脚本已拦截，写完先自查 |
| 自编色值 | 风格与规范脱节、串产品风格 | 色值只取设计文档令牌表；新色先入表 |
| 弹窗只画一个框 | 需求方无法确认弹窗里的上下文 | 必须呈现「页面 + 遮罩 + 弹层」完整状态 |
| 交互文档只写状态名 | 开发无从实现状态机 | 状态清单四列（触发/表现/出口）齐全 |
| 逻辑闭环表有悬空操作 | 开发实现时发现交互没定义，来回扯皮 | 逐行核对：操作→响应→对应设计 |
| 快照与界面库不同步 | 下游按旧稿实现 | 用 sync-snapshot.mjs，别手工拷 |
| 改一处忘同步 | PNG 与 HTML 不一致 | 改完统一重跑 ②③④⑤ |
