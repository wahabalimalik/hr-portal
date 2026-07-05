from datetime import datetime

from sqlalchemy import Column, Date, DateTime, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import relationship

from ..database import Base


class Department(Base):
    __tablename__ = "departments"

    id = Column(String(50), primary_key=True)
    name_en = Column(String(150), nullable=False)
    name_ar = Column(String(150))
    manager_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    manager = relationship("Employee", foreign_keys=[manager_id])
    employees = relationship(
        "Employee",
        back_populates="department",
        foreign_keys="Employee.department_id",
    )


class Employee(Base):
    __tablename__ = "employees"

    id = Column(String(50), primary_key=True)
    user_id = Column(String(50), ForeignKey("users.id"), unique=True, nullable=True)
    employee_code = Column(String(50), unique=True, nullable=False, index=True)
    first_name = Column(String(100), nullable=False)
    last_name = Column(String(100), nullable=False)
    job_title = Column(String(150))
    department_id = Column(String(50), ForeignKey("departments.id"), nullable=True)
    manager_id = Column(String(50), ForeignKey("employees.id"), nullable=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    phone = Column(String(50))
    hire_date = Column(Date)
    contract_type = Column(String(50), default="full_time")  # full_time | part_time | contractor | intern
    status = Column(String(50), default="active")  # active | on_leave | terminated
    salary = Column(Numeric(12, 2))
    currency = Column(String(10), default="USD")
    address = Column(Text)
    date_of_birth = Column(Date)
    nationality = Column(String(100))
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    department = relationship(
        "Department",
        back_populates="employees",
        foreign_keys=[department_id],
    )
    manager = relationship("Employee", remote_side=[id], foreign_keys=[manager_id])

    @property
    def full_name(self) -> str:
        return f"{self.first_name or ''} {self.last_name or ''}".strip()
