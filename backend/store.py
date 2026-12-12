import os
from sqlalchemy import JSON, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

class Base(DeclarativeBase):
    pass

class Record(Base):
    __tablename__ = "meetings"
    id: Mapped[str] = mapped_column(primary_key=True)
    meeting: Mapped[dict] = mapped_column(JSON)
    result: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)

engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./meeting-hub.sqlite3"))
