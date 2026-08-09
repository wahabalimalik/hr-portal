from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from ..database import Base


# Canonical menu keys assignable to access groups.
AVAILABLE_MENUS = [
    {"key": "dashboard", "label": "Dashboard"},
    {"key": "employees", "label": "Employees"},
    {"key": "attendance", "label": "Attendance"},
    {"key": "leaves", "label": "Leaves"},
    {"key": "leaves.types", "label": "Leaves › Time Off Types"},
    {"key": "leaves.accrual_plans", "label": "Leaves › Accrual Plans"},
    {"key": "leaves.allocations", "label": "Leaves › Allocations"},
    {"key": "leaves.reports", "label": "Leaves › Reports"},
    {"key": "payroll", "label": "Payroll"},
    {"key": "documents", "label": "Documents"},
    {"key": "announcements", "label": "Announcements"},
    {"key": "profile", "label": "Profile"},
    {"key": "settings", "label": "Settings"},
    {"key": "settings.users", "label": "Settings › Users"},
    {"key": "settings.company", "label": "Settings › Company"},
    {"key": "settings.access_groups", "label": "Settings › Access Groups"},
    {"key": "settings.public_holidays", "label": "Settings › Public Holidays"},
]

AVAILABLE_MENU_KEYS = {m["key"] for m in AVAILABLE_MENUS}


class AccessGroup(Base):
    __tablename__ = "access_groups"

    id = Column(String(50), primary_key=True)
    name = Column(String(150), nullable=False, unique=True)
    description = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    users = relationship("AccessGroupUser", back_populates="group", cascade="all, delete-orphan")
    menus = relationship("AccessGroupMenu", back_populates="group", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<AccessGroup {self.name}>"


class AccessGroupUser(Base):
    __tablename__ = "access_group_users"
    __table_args__ = (UniqueConstraint("group_id", "user_id", name="uq_access_group_user"),)

    id = Column(String(50), primary_key=True)
    group_id = Column(String(50), ForeignKey("access_groups.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(50), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    group = relationship("AccessGroup", back_populates="users")


class AccessGroupMenu(Base):
    __tablename__ = "access_group_menus"
    __table_args__ = (UniqueConstraint("group_id", "menu_key", name="uq_access_group_menu"),)

    id = Column(String(50), primary_key=True)
    group_id = Column(String(50), ForeignKey("access_groups.id", ondelete="CASCADE"), nullable=False)
    menu_key = Column(String(100), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    group = relationship("AccessGroup", back_populates="menus")
