from datetime import datetime

from sqlalchemy import Column, Date, DateTime, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import relationship

from ..database import Base


class Payslip(Base):
    __tablename__ = "payslips"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    period_start = Column(Date, nullable=False)
    period_end = Column(Date, nullable=False)
    gross = Column(Numeric(12, 2), default=0)
    deductions = Column(Numeric(12, 2), default=0)
    net = Column(Numeric(12, 2), default=0)
    currency = Column(String(10), default="USD")
    status = Column(String(20), default="draft")  # draft | issued | paid
    pdf_url = Column(String(500))
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee = relationship("Employee")
