from datetime import datetime

from sqlalchemy import Column, Date, DateTime, ForeignKey, String
from sqlalchemy.orm import relationship

from ..database import Base


class Attendance(Base):
    """One record per employee per calendar day. Check-in / check-out are
    stored as full timestamps so shift breakdowns work across midnight."""

    __tablename__ = "attendance"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    date = Column(Date, nullable=False, index=True)
    check_in = Column(DateTime, nullable=True)
    check_out = Column(DateTime, nullable=True)
    source = Column(String(20), default="web")  # web | mobile | manual
    status = Column(String(20), default="present")  # present | absent | late | remote
    notes = Column(String(500))
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee = relationship("Employee")
