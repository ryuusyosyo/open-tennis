<div align="center">
  <img src="./public/favicon.svg" alt="OpenTennis Icon" width="76" height="76" />
  <h1>🎾 OpenTennis</h1>
  <p>
    <strong>开源网球乱数排表与现场调度助手 · テニス乱数表＆大会ドロー · Mobile-First Tennis Rotation &amp; Draw Scheduler</strong>
  </p>
  <p>
    <a href="https://open-tennis.pages.dev"><strong>🌐 在线体验 / Live Demo (open-tennis.pages.dev)</strong></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/PWA-Offline%20Ready-0F4C3A?style=flat-square" alt="PWA Offline Ready" />
    <img src="https://img.shields.io/badge/i18n-%E4%B8%AD%20%7C%20%E6%97%A5%20%7C%20EN-1E3A8A?style=flat-square" alt="i18n ZH JA EN" />
    <img src="https://img.shields.io/badge/Vitest-43%20Tests%20Passing-16A34A?style=flat-square" alt="Vitest 43 Tests" />
    <img src="https://img.shields.io/badge/License-MIT-slate?style=flat-square" alt="MIT License" />
  </p>
</div>

> **OpenTennis** 是一款参考 TennisBear（テニスベア）设计的轻量级纯前端网球排表 PWA，专为球场边 390px 手机端高频单手操作打造。无需注册、无后端依赖、支持 **PWA 离线使用** 与 **中 / 日 / 英三语实时切换**，打开即可排表并一键导出高清紧凑对战图发微信群 / LINE 群。
>
> *A lightweight, pure-frontend PWA inspired by TennisBear for court-side tennis doubles/singles rotation, round-robin leagues, knockout brackets, and live court dispatch — works offline with LocalStorage and instant PNG/JSON export.*

---

## 📱 手机端界面预览（Mobile Preview · 390×844）

| 极速乱数表（中文 · 15人3场12轮） | クイック乱数表（日本語UI） | 一键高清紧凑海报（单栏大字） | 8签淘汰赛签表（BYE 自动晋级） |
| :---: | :---: | :---: | :---: |
| <img src="./docs/screenshots/01-quick-draw-zh.png" alt="Quick Draw ZH" width="210" /> | <img src="./docs/screenshots/02-quick-draw-ja.png" alt="Quick Draw JA" width="210" /> | <img src="./docs/screenshots/03-poster-export.png" alt="Compact Poster Export" width="210" /> | <img src="./docs/screenshots/04-knockout-bracket.png" alt="Knockout Bracket" width="210" /> |

---

## ✨ 核心功能亮点

- **📶 PWA 离线可用 + 手机主屏幕专属图标**
  - 完整配置 Web App Manifest 与 Workbox Service Worker，手机打开一次后即使在地下球场或公园信号差时也能**彻底断网使用**。
  - 在 Safari / Chrome 点击「添加到主屏幕」，即可生成带 OpenTennis 专属网球图标的独立全屏应用。
- **🌐 中 / 日 / 英三语实时切换（中文 · 日本語 · English）**
  - 顶部一键切换界面与导出海报语言，内置地道网球术语（如日语 `4G消化` / `ノーアド` / `予選リーグ` / `トーナメント`）。
- **⚡ 编号极速排表（免录名单 · 一键出图）**
  - 无需输入姓名，直接设定「双打 / 单打」、人数（2～24 人）、场地面数（1～6 片）与轮数（1～24 轮），毫秒级生成均衡对战表。
  - 默认输出 **单栏大字 2× 高清 PNG**（手机群里免放大即清，并支持切换「双栏更短」）。
- **👥 选手管理与群接龙智能粘贴**
  - 支持每行一人、空格分隔、纯数字分隔（如 `1张三 2 李四3王五 赵六`）及带序号群接龙（如 `1.shuo 2.淼 3.千里 4.🍊 6.セシル🐎`），完整保留中/英/日文及 Emoji，自动识别性别与 `#种子`。
  - 一键循环切换「已签到 / 迟到 / 缺席」，缺席自动保留历史战绩并加删除线。
- **🔀 名单双打乱数表（Whist / Social Golfer 最小冲突优化）**
  - 严格保证出场次数差 ≤ 1、零连续轮空、搭档与对手最小重复（含防跨圈整轮复读 `EXACT_MATCHUP_REPEAT`）及多片场地全局均衡轮转；支持自由组合与混双优先。
  - 支持指定轮数批量生成、**中途迟到/早退一键从下一轮按最新名单重排**（完整保留前序轮次与比分）。
  - 支持 4 种球场常用局数：**4局消化（每人1发球局·可平）**、**3局先胜**、**4局先胜（无占先·可平）**、**6局先胜**。
- **🏆 正式赛制：小组循环赛 + 淘汰赛签表**
  - 小组循环赛（3/4/5 人组）严格按「胜场数 > 得失局差 > 直接胜负关系（含三人连环套子循环破平）」算榜，支持一键晋级淘汰赛。
  - 淘汰赛（4/8/16 签）采用标准递归折叠种子位与高种子优先 `BYE` 自动晋级，支持点击任意两首轮签位互换、WO 判胜与比分改判安全级联。
- **📋 场地调度（Order of Play）与 JSON 备份**
  - 实时管理 1～6 片场地状态，自动防同人冲突一键推入下一场；支持 JSON 全量导出/恢复，方便球场临时换人接管记分。

---

## 🛠 技术栈与架构

- **React 18** + **TypeScript** + **Vite** + **Tailwind CSS** + **vite-plugin-pwa**
- **纯前端架构**：零后端依赖，数据默认持久化至 `localStorage`
- **算法与 UI 彻底解耦**：所有排表、场地轮转、同分破平、BYE 分配与接龙解析均为纯函数，独立位于 `src/algorithms/`，由 **Vitest** 编写 43 项边界单元测试全覆盖

---

## 🚀 本地运行与测试

```bash
# 安装依赖
npm install

# 启动本地开发服务（默认 http://localhost:5173）
npm run dev

# 运行全部 Vitest 单元测试（6 组测试文件 / 43 个边界用例）
npm test

# 构建生产静态文件与 PWA Service Worker（输出至 dist/）
npm run build
```

---

## ☁️ 部署到 Cloudflare Pages

1. Fork 或推送本仓库至 GitHub。
2. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Pages** → **Connect to Git**。
3. 选择本仓库，配置：
   - **Framework preset**：`React (Vite)`
   - **Build command**：`npm run build`
   - **Build output directory**：`dist`
4. 点击 **Save and Deploy**，每次 `git push` 自动构建上线。

---

## 📄 License

[MIT](./LICENSE) © 2026 OpenTennis Contributors
