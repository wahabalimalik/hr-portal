from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import relationship

from ..database import Base


class Announcement(Base):
    __tablename__ = "announcements"

    id = Column(String(50), primary_key=True)
    title_en = Column(String(255), nullable=False)
    title_ar = Column(String(255))
    body_en = Column(Text, nullable=False)
    body_ar = Column(Text)
    audience = Column(String(50), default="all")  # all | department:<id>
    published_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    author_id = Column(String(50), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    author = relationship("User")
