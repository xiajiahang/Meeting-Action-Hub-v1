from datetime import date as CalendarDate
from typing import Literal
from pydantic import BaseModel, Field

class Utterance(BaseModel):
    id: int
    timestamp: str
    speaker: str
    text: str

class Meeting(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    date: CalendarDate | None = None
    kind: str = "其他"
    utterances: list[Utterance] = Field(min_length=1)

class Cited(BaseModel):
    text: str = Field(min_length=1)
    sources: list[int] = Field(min_length=1)

class Decision(Cited):
    status: Literal["已决定", "提议", "讨论中", "否决", "被替代"]

class Task(Cited):
    owner: str | None
    deadline: str | None
    commitment: Literal["明确承诺", "明确指派", "试探性承诺", "待确认"]

class Analysis(BaseModel):
    summary: str
    topics: list[Cited]
    decisions: list[Decision]
    tasks: list[Task]

class TaskEdit(BaseModel):
    text: str = Field(min_length=1)
    owner: str | None = None
    due: CalendarDate | None = None
    status: Literal["待确认", "待开始", "进行中", "已完成"]

class DecisionEdit(BaseModel):
    text: str = Field(min_length=1)
    status: Literal["已决定", "提议", "讨论中", "否决", "被替代"]
