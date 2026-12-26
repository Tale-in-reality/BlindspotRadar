# 盲点雷达 · BlindspotRadar

面向期末突击复习的本地学习工具。把课件、教材和习题放进同一门课，圈定考试范围，从一段原文开始学习，用独立练习找出没掌握的地方，再换题验证。

**当前版本：阶段 1.5。** 已实现资料中心、范围筛选、讲解、练习和订正。根据剩余时间自动排课、跨资料考点统计和自适应复习仍在规划中，详见[项目规划](盲点雷达-零基础期末突击复习系统-项目规划与开发Goals.md)。

## 参与开发

从 [Goal 协作任务单](docs/goals/README.md) 选择任务。当前优先开发 [A2 学习通作业](docs/goals/A2-A3.md#a2) 和 [A3 雨课堂习题与课件](docs/goals/A2-A3.md#a3)。先在 Issue 中说明认领范围，再提交含测试结果的 PR。后续阶段见[完整任务与验收清单](docs/goals/roadmap.md)。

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
- 输入类似「第1～6章、第8章，第4章不考浮点数」的范围。先核对章号不明的内容，再进入讲解、练习、订正与换题验证。
- 终端按 Ctrl+C 停止服务。安装完成后也可以双击 `start.cmd` 启动。若端口被占用，先关闭占用程序；扩展直送使用默认端口 4321。

## 已有功能和限制

| 功能 | 说明 |
|---|---|
| 资料导入 | PDF、PPT/PPTX、DOC/DOCX、TXT、Markdown、图片、截图和单层 ZIP；按内容去重。 |
| 原文核对 | 原页预览、框选、图片归档、原生表格提取和文字校对。旧版 PPT 页面渲染需要本机 PowerPoint。 |
| OCR | 使用 PP-OCRv4 模型，经 RapidOCR 和 ONNX Runtime 在本机 CPU 上识别扫描页。公式、上下标和自动机箭头要对照原图。 |
| 复习 | 原文导读、局部精讲、部分题型的程序化练习、错题订正与历史记录。短答案匹配不适合评价开放式论述。 |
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
node tests/extension15.js
~~~

`test:library`、`test:materials`、`test:ocr` 和 `tests/vision15.js` 是面向本地课程样本的专项验证，依赖另行准备的文件，不属于公开示例的通用测试。

