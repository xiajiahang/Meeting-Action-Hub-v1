import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4
from zipfile import BadZipFile

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import Response
from httpx import ConnectError, TimeoutException
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

load_dotenv()

from .analysis import analyze, task_risks, validate
from .demo import example
from .local import analyze_local
from .schema import DecisionEdit, Meeting, TaskEdit
from .store import Base, Record, engine
from .transcript import parse_text, parse_workbook

SAMPLE = Path(__file__).resolve().parent.parent / "D3_会议记录.xlsx"

@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    if os.getenv("MEETING_SEED_DEMO", "1") != "0":
        with Session(engine) as db:
            for key, meeting in parse_workbook(SAMPLE.read_bytes()).items():
                if not db.get(Record, key):
                    result = validate(meeting, example(key))
                    result["mode"] = "人工标注示例"
                    db.add(Record(id=key, meeting=meeting.model_dump(mode="json"), result=result))
            db.commit()
    yield

app = FastAPI(title="会后行动台", lifespan=lifespan)
API = "/api/v1"

def get_record(db: Session, key: str) -> Record:
    record = db.get(Record, key)
    if not record:
        raise HTTPException(404, "会议不存在")
    return record

def view(record: Record) -> dict:
    return {"id": record.id, **record.meeting, "result": record.result}

class TextInput(BaseModel):
    text: str = Field(max_length=300_000)

@app.post(API + "/parse/text")
def text_preview(data: TextInput):
    try:
        return parse_text(data.text)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

@app.post(API + "/parse/file")
async def file_preview(file: UploadFile = File()):
    data = await file.read(5_000_001)
    if len(data) > 5_000_000:
        raise HTTPException(413, "文件最大支持 5 MB")
    suffix = Path(file.filename or "").suffix.lower()
    try:
        if suffix == ".xlsx":
            return list((await asyncio.to_thread(parse_workbook, data)).values())
        if suffix in {".txt", ".md"}:
            return [{"title": Path(file.filename or "").stem, "kind": "其他", "date": None,
                     "utterances": parse_text(data.decode("utf-8-sig"))}]
    except (ValueError, BadZipFile, InvalidFileException, TypeError, KeyError) as exc:
        raise HTTPException(422, "无法解析文件。请检查编码或参照示例工作簿的列格式。") from exc
    raise HTTPException(415, "支持 TXT、MD 和 XLSX")

@app.get(API + "/meetings")
def list_meetings():
    with Session(engine) as db:
        return [view(record) for record in db.scalars(select(Record).order_by(Record.id.desc()))]

def transcript_key(rows: list[dict]) -> list[tuple[str, str, str]]:
    return [(row["timestamp"], row["speaker"].strip(), row["text"].strip()) for row in rows]

@app.post(API + "/meetings", status_code=201)
def create_meeting(meeting: Meeting):
    if not meeting.title.strip() or len({u.id for u in meeting.utterances}) != len(meeting.utterances):
        raise HTTPException(422, "请填写标题并检查发言行号")
    payload = meeting.model_dump(mode="json")
    payload["title"] = meeting.title.strip()
    transcript = transcript_key(payload["utterances"])
    with Session(engine) as db:
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        candidates = db.scalars(select(Record).where(Record.meeting["title"].as_string() == payload["title"]))
        for existing in candidates:
            original = existing.meeting
            if original["date"] != payload["date"]:
                continue
            if transcript_key(original["utterances"]) == transcript:
                return {**view(existing), "duplicate": True}
        record = Record(id=str(uuid4()), meeting=payload, result=None)
        db.add(record)
        db.commit()
        return view(record)

@app.get(API + "/meetings/{key}")
def meeting_detail(key: str):
    with Session(engine) as db:
        return view(get_record(db, key))

@app.post(API + "/meetings/{key}/analyze")
async def run_analysis(key: str):
    with Session(engine) as db:
        record = get_record(db, key)
        if record.result:
            return view(record)
        meeting = Meeting.model_validate(record.meeting)
    hosted = bool(os.getenv("MEETING_MODEL"))
    try:
        extractor = analyze if hosted else analyze_local
        result = validate(meeting, await asyncio.wait_for(extractor(meeting), timeout=180 if hosted else 300))
        result["mode"] = "DeepAgents" if hosted else "本地 Ollama"
    except ConnectError as exc:
        raise HTTPException(503, "请启动本地 Ollama，或配置远程会议分析模型后重试。") from exc
    except (TimeoutError, TimeoutException) as exc:
        raise HTTPException(504, "会议分析超时，可稍后重试。") from exc
    except Exception as exc:
        logging.exception("Meeting analysis failed")
        raise HTTPException(502, "会议分析失败，请检查模型配置或确认本地模型已安装后重试。") from exc
    with Session(engine) as db:
        from sqlalchemy import update
        db.execute(update(Record).where(Record.id == key, Record.result == None).values(result=result))
        db.commit()
        return view(get_record(db, key))

@app.patch(API + "/meetings/{key}/tasks/{item_id}")
def edit_task(key: str, item_id: int, edit: TaskEdit):
    return edit_item(key, item_id, edit)

@app.patch(API + "/meetings/{key}/decisions/{item_id}")
def edit_decision(key: str, item_id: int, edit: DecisionEdit):
    return edit_item(key, item_id, edit)

def edit_item(key: str, item_id: int, edit: TaskEdit | DecisionEdit):
    category = "tasks" if isinstance(edit, TaskEdit) else "decisions"
    with Session(engine) as db:
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        record = get_record(db, key)
        result = record.result
        item = next((item for item in (result or {}).get(category, []) if item["id"] == item_id), None)
        if not item:
            raise HTTPException(404, "记录不存在")
        item.update(edit.model_dump(mode="json"))
        if category == "tasks":
            item["owner"] = (item["owner"] or "").strip() or None
            item["confirmed"] = item["status"] != "待确认"
            item["risks"] = task_risks(item)
            if item["risks"] and item["status"] != "已完成":
                item["status"] = "待确认"
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(record, "result")
        db.commit()
        return view(record)

@app.get(API + "/meetings/{key}/export")
def export(key: str):
    with Session(engine) as db:
        meeting = view(get_record(db, key))
    result = meeting["result"]
    if not result:
        raise HTTPException(409, "请先生成纪要")
    rows = {u["id"]: u for u in meeting["utterances"]}
    lines = [f'# {meeting["title"]}', "", meeting["date"] or "", "", "## 会议摘要", "", result["summary"]]
    decisions = result["decisions"]
    groups = [
        ("议题", result["topics"]),
        ("已达成决策", [item for item in decisions if item["status"] == "已决定"]),
        ("仍在讨论 / 提议", [item for item in decisions if item["status"] in ("讨论中", "提议")]),
        ("否决 / 被替代", [item for item in decisions if item["status"] in ("否决", "被替代")]),
        ("待办", result["tasks"]),
    ]
    for label, items in groups:
        lines.extend(["", f"## {label}", ""])
        for item in items:
            details = [item.get("status"), item.get("owner"), item.get("due") or item.get("deadline"), item.get("commitment"), *item.get("risks", [])]
            lines.append("- " + " · ".join([item["text"], *(d for d in details if d)]))
            for source in item["sources"]:
                u = rows[source]
                lines.append(f'  - {u["timestamp"]} {u["speaker"]}：{u["text"]}')
    return Response("\n".join(lines), media_type="text/markdown", headers={"Content-Disposition": f'attachment; filename="{key}.md"'})
