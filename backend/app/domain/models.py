from datetime import date, datetime, timezone
from enum import Enum
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, Field


def now() -> datetime:
    return datetime.now(timezone.utc)


class Stage(str, Enum):
    youth = "youth"
    secondary = "secondary"
    university = "university"


class Role(str, Enum):
    student = "student"
    provider = "provider"
    support = "support"
    admin = "admin"


class Profile(BaseModel):
    id: str
    email: str | None = None
    first_name: str = ""
    last_name: str = ""
    role: Role = Role.student
    organization_id: str | None = None
    stage: Stage | None = None
    grade: str | None = None
    education_system: str | None = None
    track: str | None = None
    governorate: str | None = None
    city: str | None = None
    birth_year: int | None = None
    goal: str | None = None
    avatar_url: str | None = None
    bio: str | None = None
    interests: list[str] = Field(default_factory=list)
    whatsapp_number: str | None = None
    whatsapp_opt_in: bool = False
    notification_channel: str = "web"
    reminder_days_before: int = 1
    onboarding_completed: bool = False


class Opportunity(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    organization_id: str | None = None
    title: str
    provider: str
    description: str
    category: str
    stage: Stage
    grades: list[str]
    education_systems: list[str] = Field(default_factory=list)
    tracks: list[str] = Field(default_factory=list)
    governorates: list[str] = Field(default_factory=list)
    deadline: date
    application_url: str
    source_url: str
    verified: bool = False
    verification_confidence: int | None = None
    last_verified_at: datetime | None = None
    status: str = "published"
    created_by: str | None = None
    created_at: datetime = Field(default_factory=now)


class OpportunityCreate(BaseModel):
    title: str
    provider: str
    description: str
    category: str
    stage: Stage
    grades: list[str]
    education_systems: list[str] = Field(default_factory=list)
    tracks: list[str] = Field(default_factory=list)
    governorates: list[str] = Field(default_factory=list)
    deadline: date
    application_url: str
    source_url: str


class ProfilePatch(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    governorate: str | None = None
    city: str | None = None
    goal: str | None = None
    avatar_url: str | None = Field(default=None, max_length=1000)
    bio: str | None = Field(default=None, max_length=500)
    interests: list[str] | None = None
    whatsapp_number: str | None = None
    whatsapp_opt_in: bool | None = None
    notification_channel: str | None = None
    reminder_days_before: int | None = None
    # Accepted only to reject clearly; locked fields require a stage-change request.
    stage: Stage | None = None
    grade: str | None = None
    education_system: str | None = None
    track: str | None = None


class StageChangeRequestCreate(BaseModel):
    requested_stage: Stage
    requested_grade: str
    requested_education_system: str
    requested_track: str | None = None
    reason: str | None = None


class ConversationCreate(BaseModel):
    channel: str = Field(default="web", pattern="^(web|whatsapp)$")
    subject: str | None = None


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ToolExecute(BaseModel):
    arguments: dict[str, Any] = Field(default_factory=dict)
    confirmed: bool = False


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: str | None = None
    # UI language. The assistant route should use this to select the reply
    # language while keeping the same segment-isolation checks.
    language: str = Field(default="ar", pattern="^(ar|en)$")
