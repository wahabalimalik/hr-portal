"""Time Off / Leave domain — Odoo 19-inspired accrual workflow.

Flow:
  LeaveType (bucket + approval rules)
    → AccrualPlan + AccrualMilestone (earning rules)
    → LeaveAllocation (links employee to type/plan)
    → Accrual engine posts to LeaveBalance
    → LeaveRequest consumes balance when approved
"""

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
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from ..database import Base


class LeaveType(Base):
    """Time Off Type — the leave bucket employees consume."""

    __tablename__ = "leave_types"

    id = Column(String(50), primary_key=True)
    name_en = Column(String(100), nullable=False)
    name_ar = Column(String(100))
    default_days_per_year = Column(Numeric(5, 1), default=0)
    is_paid = Column(Boolean, default=True)
    color = Column(String(20), default="#3b82f6")

    # Duration: day | half_day | hours
    duration_type = Column(String(20), default="day")
    # Count as: worked_time | absence (affects worked-time accrual)
    count_as = Column(String(20), default="absence")

    # Allocation controls
    requires_allocation = Column(Boolean, default=True)
    allow_employee_allocation_request = Column(Boolean, default=False)
    # none | officer | employee_approver | both
    request_approval = Column(String(40), default="officer")
    allocation_approval = Column(String(40), default="officer")

    # Balance / policy controls
    allow_negative = Column(Boolean, default=False)
    negative_cap = Column(Numeric(5, 1), default=0)
    require_supporting_document = Column(Boolean, default=False)
    ignore_public_holidays = Column(Boolean, default=False)
    hide_on_dashboard = Column(Boolean, default=False)
    eligible_for_accrual_rate = Column(Boolean, default=True)
    is_active = Column(Boolean, default=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class AccrualPlan(Base):
    """Accrual plan — when/how employees earn leave."""

    __tablename__ = "accrual_plans"

    id = Column(String(50), primary_key=True)
    name = Column(String(150), nullable=False, unique=True)
    description = Column(Text)
    # start_of_period | end_of_period
    accrued_gain_time = Column(String(30), default="end_of_period")
    based_on_worked_time = Column(Boolean, default=False)
    # start_of_year | allocation_date | custom
    carry_over_time = Column(String(30), default="start_of_year")
    carry_over_month = Column(Integer, nullable=True)  # 1-12 when custom
    carry_over_day = Column(Integer, nullable=True)  # 1-31 when custom
    # allocation_date | hire_date — when "after period" milestones unlock
    seniority_from = Column(String(30), default="allocation_date")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    milestones = relationship(
        "AccrualMilestone",
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="AccrualMilestone.sequence",
    )


class AccrualMilestone(Base):
    """Milestone / earning rule inside an accrual plan."""

    __tablename__ = "accrual_milestones"

    id = Column(String(50), primary_key=True)
    plan_id = Column(String(50), ForeignKey("accrual_plans.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(150))
    sequence = Column(Integer, default=10)

    # When milestone becomes active relative to allocation start
    # immediate | after_period
    milestone_start = Column(String(30), default="immediate")
    after_value = Column(Integer, default=0)
    after_unit = Column(String(20), default="years")  # days | months | years

    # Earning
    accrual_amount = Column(Numeric(8, 2), nullable=False, default=0)
    # hourly | per_hour_worked | daily | weekly | monthly | twice_month | twice_year | yearly
    frequency = Column(String(30), default="monthly")
    # weekly: weekday 0=Mon..6=Sun; monthly/twice_month/yearly/twice_year: day of month
    frequency_day = Column(Integer, nullable=True)
    frequency_day_2 = Column(Integer, nullable=True)  # twice_month second day; twice_year second day
    frequency_month = Column(Integer, nullable=True)  # yearly / twice_year first month (1-12)
    frequency_month_2 = Column(Integer, nullable=True)  # twice_year second month (1-12)

    # Caps
    yearly_cap = Column(Numeric(8, 2), nullable=True)
    balance_cap = Column(Numeric(8, 2), nullable=True)

    # Carry-over: lost | unlimited | limited
    carry_over_policy = Column(String(30), default="limited")
    carry_over_limit = Column(Numeric(8, 2), nullable=True)
    carry_over_validity_value = Column(Integer, nullable=True)
    carry_over_validity_unit = Column(String(20), nullable=True)  # days | months

    created_at = Column(DateTime, default=datetime.utcnow)

    plan = relationship("AccrualPlan", back_populates="milestones")


class LeaveAllocation(Base):
    """Grants an employee a balance and optionally links an accrual plan."""

    __tablename__ = "leave_allocations"

    id = Column(String(50), primary_key=True)
    name = Column(String(200), nullable=False)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    leave_type_id = Column(String(50), ForeignKey("leave_types.id"), nullable=False)
    # regular | accrual
    allocation_type = Column(String(20), default="regular")
    accrual_plan_id = Column(String(50), ForeignKey("accrual_plans.id"), nullable=True)
    # Opening / fixed amount for regular allocations; optional seed for accrual
    number_of_days = Column(Numeric(8, 2), default=0)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=True)
    # Odoo-style: draft → confirm → validate | refuse | cancel
    status = Column(String(20), default="draft")
    notes = Column(Text)
    last_accrual_date = Column(Date, nullable=True)
    accrued_this_year = Column(Numeric(8, 2), default=0)
    # both-route: approver_pending → officer_pending → (validated)
    approval_stage = Column(String(40), nullable=True)
    first_approver_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    second_approver_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee = relationship("Employee", foreign_keys=[employee_id])
    leave_type = relationship("LeaveType")
    accrual_plan = relationship("AccrualPlan")
    first_approver = relationship("Employee", foreign_keys=[first_approver_id])
    second_approver = relationship("Employee", foreign_keys=[second_approver_id])


class LeaveBalance(Base):
    """Per employee / leave type / year balance snapshot."""

    __tablename__ = "leave_balances"
    __table_args__ = (
        UniqueConstraint("employee_id", "leave_type_id", "year", name="uq_leave_balance_emp_type_year"),
    )

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    leave_type_id = Column(String(50), ForeignKey("leave_types.id"), nullable=False)
    year = Column(Integer, nullable=False)
    entitled = Column(Numeric(8, 2), default=0)  # total available pool (allocated + accrued + carried)
    allocated = Column(Numeric(8, 2), default=0)
    accrued = Column(Numeric(8, 2), default=0)
    carried_over = Column(Numeric(8, 2), default=0)
    taken = Column(Numeric(8, 2), default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee = relationship("Employee")
    leave_type = relationship("LeaveType")

    @property
    def remaining(self) -> float:
        return float(self.entitled or 0) - float(self.taken or 0)


class LeaveRequest(Base):
    __tablename__ = "leave_requests"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    leave_type_id = Column(String(50), ForeignKey("leave_types.id"), nullable=False)
    from_date = Column(Date, nullable=False)
    to_date = Column(Date, nullable=False)
    days = Column(Numeric(5, 1), nullable=False)
    # Copied from LeaveType at creation: day | half_day | hours
    duration_type = Column(String(20), default="day")
    half_day_period = Column(String(5), nullable=True)  # am | pm
    start_time = Column(Time, nullable=True)
    end_time = Column(Time, nullable=True)
    reason = Column(Text)
    status = Column(String(20), default="pending")  # pending | approved | rejected | cancelled
    approver_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    approver_note = Column(Text)
    # Supporting document (required when LeaveType.require_supporting_document)
    document_id = Column(String(50), ForeignKey("employee_documents.id"), nullable=True)
    # both-route: approver_pending → officer_pending → (approved)
    approval_stage = Column(String(40), nullable=True)
    first_approver_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    second_approver_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    submitted_at = Column(DateTime, default=datetime.utcnow)
    decided_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee = relationship("Employee", foreign_keys=[employee_id])
    approver = relationship("Employee", foreign_keys=[approver_id])
    first_approver = relationship("Employee", foreign_keys=[first_approver_id])
    second_approver = relationship("Employee", foreign_keys=[second_approver_id])
    leave_type = relationship("LeaveType")
    document = relationship("EmployeeDocument", foreign_keys=[document_id])


class AccrualLedger(Base):
    """Audit trail of accrual / allocation / carry-over postings."""

    __tablename__ = "accrual_ledger"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    leave_type_id = Column(String(50), ForeignKey("leave_types.id"), nullable=False)
    allocation_id = Column(String(50), ForeignKey("leave_allocations.id"), nullable=True)
    # accrual | allocation | carry_over | adjustment | usage
    entry_type = Column(String(30), nullable=False)
    amount = Column(Numeric(8, 2), nullable=False)
    entry_date = Column(Date, nullable=False)
    note = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)


class CarriedOverLot(Base):
    """A discrete carry-over credit that may expire independently of allocated/accrued days."""

    __tablename__ = "carried_over_lots"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    leave_type_id = Column(String(50), ForeignKey("leave_types.id"), nullable=False, index=True)
    allocation_id = Column(String(50), ForeignKey("leave_allocations.id"), nullable=True)
    year = Column(Integer, nullable=False)  # destination LeaveBalance year
    amount = Column(Numeric(8, 2), nullable=False, default=0)  # original credit
    remaining = Column(Numeric(8, 2), nullable=False, default=0)  # still unused
    carry_date = Column(Date, nullable=False)
    expiry_date = Column(Date, nullable=True, index=True)  # null = never expires
    is_expired = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    employee = relationship("Employee")
    leave_type = relationship("LeaveType")
    allocation = relationship("LeaveAllocation")


class PublicHoliday(Base):
    """Company (or global) public holiday — skipped in day counts when LeaveType.ignore_public_holidays is True."""

    __tablename__ = "public_holidays"
    __table_args__ = (
        UniqueConstraint("company_id", "date", name="uq_public_holiday_company_date"),
    )

    id = Column(String(50), primary_key=True)
    name_en = Column(String(150), nullable=False)
    name_ar = Column(String(150), nullable=True)
    date = Column(Date, nullable=False, index=True)
    # NULL company_id = applies to all companies
    company_id = Column(String(50), ForeignKey("companies.id"), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    company = relationship("Company")
