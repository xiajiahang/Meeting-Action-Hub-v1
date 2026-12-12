import re
from datetime import date
from io import BytesIO
from openpyxl import load_workbook
from .schema import Meeting, Utterance

LINE = re.compile(r'^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[｜|]?\s*([^:：|｜]+?)\s*[:：|｜]\s*(.+)$')

def parse_text(value: str) -> list[Utterance]:
    rows = []
    for line in value.splitlines():
        line = line.strip()
        if not line:
            continue
        match = LINE.fullmatch(line)
        stamp, speaker, content = match.groups() if match else ("", "", line)
        rows.append(Utterance(id=len(rows)+1, timestamp=stamp, speaker=speaker, text=content))
    if not rows:
        raise ValueError("转写内容为空")
    return rows

def parse_workbook(data: bytes) -> dict[str, Meeting]:
    book = load_workbook(BytesIO(data), read_only=True, data_only=True)
    try:
        metadata = {}
        if "会议列表" in book:
            for key, title, day, _, _, kind, *_ in book["会议列表"].iter_rows(min_row=2, values_only=True):
                if key:
                    metadata[str(key)] = (str(title), date.fromisoformat(str(day)[:10]) if day else None, kind or "其他")
        sheet = book["转写文本"] if "转写文本" in book else book.active
        groups: dict[str, list[Utterance]] = {}
        for key, index, stamp, speaker, content, *_ in sheet.iter_rows(min_row=2, values_only=True):
            if not content:
                continue
            groups.setdefault(str(key), []).append(Utterance(id=int(index), timestamp=str(stamp or ""), speaker=str(speaker or ""), text=str(content)))
        if not groups or any(len({r.id for r in rows}) != len(rows) for rows in groups.values()):
            raise ValueError("转写为空或发言行号重复")
        return {key: Meeting(title=title, date=day, kind=kind, utterances=rows)
                for key, rows in groups.items()
                for title, day, kind in [metadata.get(key, (key, None, "其他"))]}
    finally:
        book.close()
