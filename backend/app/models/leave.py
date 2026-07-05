from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from ..database import Base


class LeaveType(Base):
    __tablename__ = "leave_types"

    id = Column(String(50), primary_key=True)
    name_en = Column(String(100), nullable=False)
    name_ar = Column(String(100))
    default_days_per_year = Column(Numeric(5, 1), default=0)
    is_paid = Column(Boolean, default=True)
    color = Column(String(20), default="#3b82f6")
    created_at = Column(DateTime, default=datetime.utcnow)


class LeaveRequest(Base):
    __tablename__ = "leave_requests"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    leave_type_id = Column(String(50), ForeignKey("leave_types.id"), nullable=False)
    from_date = Column(Date, nullable=False)
    to_date = Column(Date, nullable=False)
    days = Column(Numeric(5, 1), nullable=False)
    reason = Column(Text)
    status = Column(String(20), default="pending")  # pending | approved | rejected | cancelled
    approver_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    approver_note = Column(Text)
    submitted_at = Column(DateTime, default=datetime.utcnow)
    decided_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee = relationship("Employee", foreign_keys=[employee_id])
    approver = relationship("Employee", foreign_keys=[approver_id])
    leave_type = relationship("LeaveType")


class LeaveBalance(Base):
    __tablename__ = "leave_balances"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    leave_type_id = Column(String(50), ForeignKey("leave_types.id"), nullable=False)
    year = Column(Integer, nullable=False)
    entitled = Column(Numeric(5, 1), default=0)
    taken = Column(Numeric(5, 1), default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee = relationship("Employee")
    leave_type = relationship("LeaveType")
