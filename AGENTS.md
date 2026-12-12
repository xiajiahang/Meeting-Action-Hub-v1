# AGENTS.md

本文件适用于整个会后行动台仓库。

## 项目入口

- `README.md` 记录安装、模型配置和前端操作。
- `D3_会议纪要与待办提取_完整开发方案.md` 保存产品需求和技术方案。
- `D3_会议记录.xlsx` 是原始验收数据，共三场会议和 83 条发言。`stitch_/` 保存界面原型。
- `backend/main.py` 提供 FastAPI 接口，统一使用 `/api/v1`。`backend/schema.py` 定义输入和产出，`backend/store.py` 管理 SQLite 持久化。
- `backend/transcript.py` 解析转写。`backend/analysis.py` 包含 DeepAgents 流程、证据校验和日期规则。`backend/local.py` 接入本地 Ollama。`backend/demo.py` 保存人工标注。
- `frontend/src/main.tsx` 包含页面和路由。`frontend/src/api.ts` 管理接口类型和请求。`frontend/src/ui.tsx` 与 `frontend/src/style.css` 提供共享界面组件和样式。

## 业务约定

- 保留发言 ID、顺序、说话人、原始时间戳和原文。决策和待办必须引用实际发言，证据展示和 Markdown 导出从原始转写查找引用。
- 依据原文区分已决定、提议、讨论中、否决和被替代。口误以最终修正为准，保留前后证据。
- 负责人仅在原文明示指派或有自我承接证据时填入。分别记录明确承诺、明确指派、试探性承诺和待确认。
- 保留期限原话。相对日期基于会议日期和自然周计算。期限或负责人无法确认时保留空字段并标记风险。
- 创建会议时以标题、日期和转写判重。已生成纪要或已人工编辑的记录应继续从原会议打开。
- 模型产出由后端验证并持久化。人工标注用于示例和回归检查，界面保留其来源标签。

## 验证与数据

- 在仓库根目录运行 `.venv/bin/python -m unittest discover -s backend/tests` 和 `npm run build --prefix frontend`。
- 修改页面或 API 时，沿正常入口检查导入、生成、证据、编辑和导出中受影响的流程。需要持久化时使用临时 SQLite 数据库，测试可以显式控制 `MEETING_SEED_DEMO`。
- 模型配置保存在后端环境变量。仓库只跟踪无凭据的 `.env.example`。本地 `.env`、运行数据库和数据库备份应保留在 Git 忽略列表内。
