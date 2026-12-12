# 会后行动台

从中文会议转写生成纪要、决策和可追溯待办。在工作台查看风险，在看板维护进度，并下载 Markdown 纪要。

## 获取项目

```bash
git clone https://github.com/xiajiahang/Meeting-Action-Hub-v1.git
cd Meeting-Action-Hub-v1
```

仓库为私有仓库，克隆时需要使用有访问权限的 GitHub 账户。

## 本地启动

需要 Python 3.12、uv 和 Node.js 22.12+。

```bash
uv venv --python 3.12
uv pip install --python .venv/bin/python -r backend/requirements.txt
npm ci --prefix frontend
.venv/bin/uvicorn backend.main:app --port 8000
```

另一个终端运行：

```bash
npm run dev --prefix frontend
```

打开 [会后行动台](http://localhost:5173) 或 [API 文档](http://localhost:8000/docs)。首次启动会从工作簿导入 3 场会议、83 条发言，并附上基于原文的人工标注纪要。样例可直接查看、编辑和导出。若希望从空白数据库开始，在首次启动前设置 `MEETING_SEED_DEMO=0`。该设置只控制自动导入，已有记录会保留。

## 配置分析模型

默认使用本机 Ollama 的 `qwen3.5:4b`，无需 API 密钥。若尚未安装模型，启动 Ollama 后运行 `ollama pull qwen3.5:4b`。通过 `MEETING_LOCAL_MODEL` 可选择其他支持结构化输出的本地模型。

如需启用 DeepAgents，复制 `.env.example` 为 `.env`，取消 `MEETING_MODEL`、`OPENAI_BASE_URL` 和 `OPENAI_API_KEY` 三行的注释，填入密钥并重启后端。示例使用 DeepSeek V4 Flash 的 OpenAI 兼容端点。远程模式会将会议标题、日期及转写发送给该模型服务。

## 前端操作

1. 点击「新建会议」，粘贴转写，或上传 TXT、MD、XLSX 文件。使用项目中的 `D3_会议记录.xlsx` 可在下拉框中选择一场会议。
2. 确认标题、日期及转写预览，点击「生成纪要」。标题、日期及转写一致时会打开已有记录。分析失败时，会议原文仍已保存，可从详情页重试。
3. 在详情页查看摘要和分组决策。在「待办」卡片核对负责人、期限、来源时间戳和承诺类型，点击「查看原文」复核。
4. 在「任务看板」修改任务状态，或回到详情页右上角点击「导出 Markdown」。

粘贴转写示例：

```text
[00:00] 张敏：今天评审上线方案。
[00:31] 李伟：我会在周三前完成接口更新。
```

也支持 UTF-8 TXT、MD 和参照示例表头的 XLSX。多场会议工作簿可在新建页选择一场导入。无结构的一行文本会保留原文，时间戳和说话人留空。

## 数据与实现

- 后端使用 FastAPI、Pydantic、SQLite 与 SQLAlchemy。数据库默认写入项目目录下的 `meeting-hub.sqlite3`。
- DeepAgents 主代理汇总议题、决策、行动三位子代理的输出。后端校验发言行号，将证据绑定到原始转写，并按规则计算日期和风险。
- 自然周为周一至周日。“下周”以会议所在自然周为基准，裸“周几”指会议当日或之后最近一次。缺少会议日期或表达含糊时保留原话。
- 前端使用 React、TypeScript、Vite、Tailwind 与 Radix Slot，按 Stitch 原型实现页面。生产构建运行 `npm run build --prefix frontend`，部署时将 `/api` 转发后端并为页面路由配置 SPA 回退。

## 演示顺序

打开“产品评审会：会员体系2.0”，在决策查看“14 天改为 7 天”的原话。查看“订单中心重构”的延期和最终发布决策。在看板补齐埋点任务负责人和日期，将其设为待开始，然后返回会议详情导出 Markdown。

人工标注保存在 `backend/demo.py`。标注来源为随项目提供的工作簿，可用于展示与复核。远程模式需要有效模型凭据。

## 开发验证

运行后端回归测试并构建前端。

```bash
.venv/bin/python -m unittest discover -s backend/tests
npm run build --prefix frontend
```

测试使用临时数据库和替代模型响应，覆盖样本导入、发言引用校验、生成结果持久化、编辑与 Markdown 导出。
