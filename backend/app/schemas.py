from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class UserView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    role: str


class RegisterInput(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["patient", "doctor"] = "patient"
    specialization: str | None = Field(default=None, max_length=80)
    experience_years: int = Field(default=5, ge=0, le=70)


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class NurseCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class DoctorView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    specialization: str
    bio: str
    location: str
    experience_years: int
    rating: float


class AppointmentCreate(BaseModel):
    doctor_id: int
    starts_at: datetime
    reason: str = Field(default="", max_length=500)

    @field_validator("starts_at")
    @classmethod
    def require_future_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Appointment time must include a timezone.")
        if value <= datetime.now(timezone.utc):
            raise ValueError("Appointment time must be in the future.")
        return value


class AppointmentUpdate(BaseModel):
    starts_at: datetime

    @field_validator("starts_at")
    @classmethod
    def require_future_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Appointment time must include a timezone.")
        if value <= datetime.now(timezone.utc):
            raise ValueError("Appointment time must be in the future.")
        return value


class AppointmentView(BaseModel):
    id: int
    patient_id: int
    doctor_id: int
    starts_at: datetime
    reason: str
    status: str
    doctor: DoctorView
    patient: UserView | None = None

    model_config = ConfigDict(from_attributes=True)
