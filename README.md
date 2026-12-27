# 盲点雷达 · BlindspotRadar

面向期末突击复习的本地学习工具。把课件、教材和习题放进同一门课，圈定考试范围，从一段原文开始学习，用独立练习找出没掌握的地方，再换题验证。

**本地开发版已开放阶段二的三项核心功能。** 确认考试范围后，在「考点地图」核对跨资料来源，去「突击计划」填写考试时间和剩余分钟，再用「盲区复习」找出要补习和复测的内容。详见[使用方法与验证记录](docs/phase2-results.md)和[项目规划](盲点雷达-零基础期末突击复习系统-项目规划与开发Goals.md)。

## 参与开发

每次修改前先查阅[开发进度](PROGRESS.md)，从上次断点继续。修改后同步更新进度和验证结果，详见[项目工作约定](AGENTS.md)。

从 [Goal 协作任务单](docs/goals/README.md) 选择任务。当前优先复验 A4 图形和 A6 章节归类，真人独立作答暂缓，再补齐 2.8 最小前置补课；A2、A3 已有离线实现，已通过[Chrome 保存网页导入](docs/goals/A2-A3.md#saved-page)，待[在线扩展验收](docs/goals/A2-A3.md#l1-l3)。先在 Issue 中说明认领范围，再提交含测试结果的 PR。后续阶段见[完整任务与验收清单](docs/goals/roadmap.md)。

## 旧课件和 Word 页码

新导入的旧 PPT 优先读取活动幻灯片索引；无法核准页序时只提供文本段。之前已入库的课件不会自动重解析。

Word 直接导入按段落定位。需要固定页码时，Windows 安装桌面 Word 后关闭现有 Word 窗口，在项目根目录运行以下 PowerShell 命令，选择本机已有的文档。只需固定页时单独导入 PDF。需要双向跳转时，把原件与工具生成的同名副本（例如 讲义.docx 和 讲义.docx.pdf）导入同一课程，在资料中心打开对应段落或页，点击「固定版式 PDF」或「对应 Word 原文」。跨页段可以选择多个页码。仅匹配规范化后至少 8 字符且可唯一定位的文本；重复、字体转换造成的差异或未校对 OCR 可能无法定位。两份文件仍是独立资料，确认复习范围时避免重复纳入。

~~~powershell
New-Item -ItemType Directory -Force -Path work | Out-Null
./scripts/word-pages.ps1 -Source ./examples/复习资料.docx -OutputDirectory ./work
~~~

工具只读打开源文件，不覆盖已有 PDF。若 Office 拒绝打开，请保留原来的段落定位或向资料提供者索取 PDF。

## 快速启动

推荐 Windows 10/11、Node.js 24、Python 3.11 和 Microsoft Edge。使用 PowerShell 在项目目录执行：

~~~powershell
git clone https://github.com/Tale-in-reality/BlindspotRadar.git
cd BlindspotRadar
npm ci
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-ocr.txt
npm start
~~~

- 打开[课堂](http://127.0.0.1:4321/)，选择「体验示例课」。可先试 Cache 直接映射例题，不需要配置大模型。
- 打开[资料中心](http://127.0.0.1:4321/library)，新建课程，导入文件夹或选择文件。也可在已建课程上追加资料。示例课件在 `examples/`。
- 考试范围可填「第1～6章、第8章，第4章不考浮点数」或「只考3.2」。排除标题会影响同一文件的后续段落，请核对小节边界和勾选结果，再进入课堂。
- 终端按 Ctrl+C 停止服务。安装完成后也可以双击 `start.cmd` 启动。若端口被占用，先关闭占用程序；扩展直送使用默认端口 4321。

## 已有功能和限制

| 功能 | 说明 |
|---|---|
| 资料导入 | PDF、PPT/PPTX、DOC/DOCX、TXT、Markdown、图片、截图和单层 ZIP。质量报告逐文件列出结果、原因和待校对位置。 |
| 原文核对 | 原页预览、框选、图片归档、原生表格提取和文字校对。旧版 PPT 页面渲染需要本机 PowerPoint。 |
| OCR | 使用 PP-OCRv4 模型，经 RapidOCR 和 ONNX Runtime 在本机 CPU 上识别扫描页。公式、上下标和自动机箭头要对照原图。 |
| 考点地图 | 按记忆、理解、计算、应用、综合筛选考点和已匹配的试题。可查看原文、调整分级门槛、撤销人工分级或修改前置关系。 |
| 方法手册 | 从考点地图导出 Markdown，按方法列出第一步、例题、步骤和导读编号。导出涉及的在答题目会记为借助手册。 |
| 分步补习 | FIRST/FOLLOW、LL(1) 分析表和 NFA 确定化支持逐级提示。答错后可点「补习错步并重做原题」，修正后再换题验证。 |
| 试卷分析 | 展开考点地图里的「试卷分析」，查看非预留卷的年份、题号、题型、分值与原文。综合题总分只计一次。 |
| 作业与实验 | 在资料中心给作业和答案填写同一资料组，核对候选答案。实验记录按原理、步骤和思考题等字段回查原始位置。 |
| 突击计划 | 可填写「全课程每日共享上限」，按考试先后安排不重叠的时段。提交计划内练习时，可用手填分钟修正计时。 |
| 盲区复习 | 区分独立答对、提示后答对、看同题答案或解析后答对。切换考点地图保留草稿。独立答对后间隔 24 小时复测。 |
| 资料整理 | 资料中心可按组预留试卷和答案，避开与本地模板题干相同的题。改写题和图片题仍需人工核查。支持截图排序、多联 PDF 拆分、撤销和原页定位。 |
| 采集助手 | 在浏览器中预览已展示的内容，下载采集包或直送资料中心。学习通、雨课堂仅通过离线样例验证，真实页面兼容性待测。 |

## 可选：本地模型

默认不调用外部模型。需要 AI 精讲或视觉解读时，先安装 Ollama，将 `.env.example` 复制为 `.env`。在 PowerShell 运行：

~~~powershell
Copy-Item .env.example .env
$env:OLLAMA_HOST = '127.0.0.1:11485'
ollama serve
~~~

另开一个终端，设置同样的 `OLLAMA_HOST`，运行 `ollama pull qwen2.5:7b-instruct`。如需读图，再运行 `ollama pull qwen2.5vl:3b`。重启应用后按需使用。若已有 `.env`，请手动合并配置，不要覆盖。

可设置 `AI_ENDPOINT`、`AI_MODEL` 和可选 `AI_KEY` 使用兼容服务。**若使用外部服务，主动生成时会把对应资料片段发送给该服务。** 不要提交 `.env` 或密钥。视觉解读使用本地 Ollama，不能替代原图核对。

## 采集扩展

在 Edge 或 Chrome 的扩展管理页开启开发者模式，加载项目的 `extension/` 目录。登录平台后，在已批阅的作业或已开放的课程页面选中需要的内容，点击扩展，检查预览。选择「保存采集包」或「直送到资料中心」，再选择课程导入。扩展不会代替用户登录。无法识别的画布和课件可改用截图或平台提供的打印 PDF。

## 数据与开发

本机服务只监听回环地址。课程、原件与练习记录保存在 `data/`，未加密，适合单人使用。停服后备份整个目录。不要公开课程资料、真实采集包、个人学习记录或测试日志。

- `src/`：Node.js 服务、SQLite 持久化、解析与学习逻辑；Python 负责 OCR 和页面处理。
- `public/`：课堂和资料中心；`extension/`：浏览器采集助手；`tests/`：单元与浏览器测试。
- 测试在 `work/` 下创建独立库。需要本机 Edge 与上述 Python 环境，默认测试不需要登录学习平台。

~~~powershell
npm test
npm run test:ui
npm run test:platforms
npm run test:extension
npm run test:slides
npm run test:phase2
~~~

`test:library`、`test:materials`、`test:ocr` 和 `tests/vision15.js` 是面向本地课程样本的专项验证，依赖另行准备的文件，不属于公开示例的通用测试。

