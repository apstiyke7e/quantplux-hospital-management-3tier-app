import os
from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from .database import Base, engine, get_db
from .models import Appointment, Doctor, User
from .schemas import (
    AppointmentCreate,
    AppointmentUpdate,
    AppointmentView,
    DoctorView,
    LoginInput,
    NurseCreate,
    RegisterInput,
    UserView,
)

JWT_SECRET = os.getenv("JWT_SECRET", "local-development-secret-change-me")
JWT_ALGORITHM = "HS256"
TOKEN_LIFETIME_HOURS = 12
password_hash = PasswordHash.recommended()
bearer = HTTPBearer(auto_error=False)

app = FastAPI(
    title="Quantplux Hospital Management API",
    description="REST API for patient care, doctor profiles, and appointment management.",
    version="1.0.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:8080").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


SEED_DOCTORS = [
    ("Dr. Maya Chen", "Cardiology", "Board-certified cardiologist focused on preventive heart health and long-term wellness.", "Quantplux Medical Center", 12, 4.9),
    ("Dr. Ethan Brooks", "Dermatology", "Thoughtful skin care for every stage of life, with a special interest in healthy aging.", "Quantplux Medical Center", 9, 4.9),
    ("Dr. Sofia Patel", "Pediatrics", "Warm, family-centered pediatric care that helps little ones thrive.", "Quantplux Children's Clinic", 11, 5.0),
    ("Dr. Noah Williams", "Neurology", "Helping patients find clarity and practical support for neurological health.", "Quantplux Medical Center", 14, 4.8),
    ("Dr. Olivia Rivera", "Dentistry", "Gentle, comprehensive dentistry with a focus on lifelong oral health.", "Quantplux Dental Studio", 8, 4.9),
    ("Dr. James Okafor", "Orthopedics", "Evidence-based care to keep you moving comfortably and confidently.", "Quantplux Medical Center", 10, 4.8),
]


def initialize_database():
    Base.metadata.create_all(bind=engine)
    with Session(engine) as db:
        if not db.scalar(select(Doctor.id).limit(1)):
            db.add_all(
                Doctor(
                    name=name,
                    specialization=specialization,
                    bio=bio,
                    location=location,
                    experience_years=experience,
                    rating=rating,
                )
                for name, specialization, bio, location, experience, rating in SEED_DOCTORS
            )
        admin_email = os.getenv("ADMIN_EMAIL")
        admin_password = os.getenv("ADMIN_PASSWORD")
        if admin_email and admin_password and not db.scalar(select(User.id).where(User.email == admin_email.lower())):
            db.add(
                User(
                    full_name=os.getenv("ADMIN_NAME", "Quantplux Administrator"),
                    email=admin_email.lower(),
                    password_hash=password_hash.hash(admin_password),
                    role="admin",
                )
            )
        db.commit()


@app.on_event("startup")
def on_startup():
    initialize_database()


def create_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"sub": str(user.id), "role": user.role, "iat": now, "exp": now + timedelta(hours=TOKEN_LIFETIME_HOURS)},
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Please sign in to continue.")
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError) as error:
        raise HTTPException(status_code=401, detail="Your session is invalid or has expired.") from error
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=401, detail="Account not found.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
Database = Annotated[Session, Depends(get_db)]


def require_role(user: User, *roles: str):
    if user.role not in roles:
        raise HTTPException(status_code=403, detail="You do not have permission to do that.")


def appointment_query():
    return select(Appointment).options(
        joinedload(Appointment.doctor),
        joinedload(Appointment.patient),
    )


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "quantplux-api"}


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(data: RegisterInput, db: Database):
    email = str(data.email).lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    if data.role == "doctor" and not data.specialization:
        raise HTTPException(status_code=422, detail="Doctor registration requires a specialization.")
    user = User(
        full_name=data.full_name.strip(),
        email=email,
        password_hash=password_hash.hash(data.password),
        role=data.role,
    )
    db.add(user)
    if data.role == "doctor":
        db.flush()
        db.add(
            Doctor(
                user_id=user.id,
                name=user.full_name,
                specialization=data.specialization.strip(),
                bio=f"Providing thoughtful {data.specialization.strip().lower()} care with a patient-first approach.",
                experience_years=data.experience_years,
            )
        )
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists.") from error
    db.refresh(user)
    return {"access_token": create_token(user), "token_type": "bearer", "user": UserView.model_validate(user)}


@app.post("/api/auth/login")
def login(data: LoginInput, db: Database):
    user = db.scalar(select(User).where(User.email == str(data.email).lower()))
    if not user or not password_hash.verify(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return {"access_token": create_token(user), "token_type": "bearer", "user": UserView.model_validate(user)}


@app.get("/api/doctors", response_model=list[DoctorView])
def list_doctors(
    db: Database,
    search: str | None = Query(default=None, max_length=100),
    specialization: str | None = Query(default=None, max_length=80),
):
    query = select(Doctor).where(Doctor.is_active.is_(True))
    if specialization:
        query = query.where(Doctor.specialization.ilike(f"%{specialization.strip()}%"))
    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(or_(Doctor.name.ilike(pattern), Doctor.specialization.ilike(pattern), Doctor.bio.ilike(pattern)))
    return db.scalars(query.order_by(Doctor.name)).all()


@app.get("/api/doctors/{doctor_id}", response_model=DoctorView)
def get_doctor(doctor_id: int, db: Database):
    doctor = db.get(Doctor, doctor_id)
    if not doctor or not doctor.is_active:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    return doctor


@app.post("/api/appointments", response_model=AppointmentView, status_code=status.HTTP_201_CREATED)
def create_appointment(data: AppointmentCreate, user: CurrentUser, db: Database):
    require_role(user, "patient", "admin")
    doctor = db.get(Doctor, data.doctor_id)
    if not doctor or not doctor.is_active:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    conflict = db.scalar(
        select(Appointment.id).where(
            Appointment.doctor_id == data.doctor_id,
            Appointment.starts_at == data.starts_at,
            Appointment.status == "scheduled",
        )
    )
    if conflict:
        raise HTTPException(status_code=409, detail="That time is no longer available. Please choose another.")
    appointment = Appointment(
        patient_id=user.id,
        doctor_id=data.doctor_id,
        starts_at=data.starts_at,
        reason=data.reason.strip(),
    )
    db.add(appointment)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="That time is no longer available. Please choose another.") from error
    return db.scalar(appointment_query().where(Appointment.id == appointment.id))


@app.get("/api/appointments", response_model=list[AppointmentView])
def list_appointments(user: CurrentUser, db: Database):
    query = appointment_query()
    if user.role == "patient":
        query = query.where(Appointment.patient_id == user.id)
    elif user.role == "doctor":
        profile = db.scalar(select(Doctor).where(Doctor.user_id == user.id))
        if not profile:
            return []
        query = query.where(Appointment.doctor_id == profile.id)
    return db.scalars(query.order_by(Appointment.starts_at.desc())).unique().all()


@app.patch("/api/appointments/{appointment_id}", response_model=AppointmentView)
def reschedule_appointment(appointment_id: int, data: AppointmentUpdate, user: CurrentUser, db: Database):
    appointment = db.scalar(appointment_query().where(Appointment.id == appointment_id))
    if not appointment:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    if user.role != "admin" and appointment.patient_id != user.id:
        raise HTTPException(status_code=403, detail="You can only reschedule your own appointments.")
    if appointment.status != "scheduled":
        raise HTTPException(status_code=409, detail="Only scheduled appointments can be rescheduled.")
    conflict = db.scalar(
        select(Appointment.id).where(
            Appointment.id != appointment.id,
            Appointment.doctor_id == appointment.doctor_id,
            Appointment.starts_at == data.starts_at,
            Appointment.status == "scheduled",
        )
    )
    if conflict:
        raise HTTPException(status_code=409, detail="That time is no longer available. Please choose another.")
    appointment.starts_at = data.starts_at
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="That time is no longer available. Please choose another.") from error
    db.refresh(appointment)
    return appointment


@app.delete("/api/appointments/{appointment_id}", status_code=status.HTTP_200_OK)
def cancel_appointment(appointment_id: int, user: CurrentUser, db: Database):
    appointment = db.get(Appointment, appointment_id)
    if not appointment:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    if user.role != "admin" and appointment.patient_id != user.id:
        raise HTTPException(status_code=403, detail="You can only cancel your own appointments.")
    if appointment.status != "scheduled":
        raise HTTPException(status_code=409, detail="This appointment is already cancelled.")
    appointment.status = "cancelled"
    db.commit()
    return {"message": "Appointment cancelled.", "id": appointment.id, "status": appointment.status}


@app.get("/api/doctor/appointments", response_model=list[AppointmentView])
def doctor_appointments(user: CurrentUser, db: Database):
    require_role(user, "doctor")
    profile = db.scalar(select(Doctor).where(Doctor.user_id == user.id))
    if not profile:
        return []
    return db.scalars(
        appointment_query().where(Appointment.doctor_id == profile.id).order_by(Appointment.starts_at)
    ).unique().all()


@app.get("/api/admin/overview")
def admin_overview(user: CurrentUser, db: Database):
    require_role(user, "admin")
    people = db.scalars(select(User).order_by(User.created_at.desc())).all()
    return {
        "users": [UserView.model_validate(person) for person in people],
        "counts": {
            "patients": sum(person.role == "patient" for person in people),
            "doctors": sum(person.role == "doctor" for person in people),
            "nurses": sum(person.role == "nurse" for person in people),
            "appointments": db.query(Appointment).count(),
        },
    }


@app.post("/api/admin/nurses", response_model=UserView, status_code=status.HTTP_201_CREATED)
def create_nurse(data: NurseCreate, user: CurrentUser, db: Database):
    require_role(user, "admin")
    email = str(data.email).lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    nurse = User(
        full_name=data.full_name.strip(),
        email=email,
        password_hash=password_hash.hash(data.password),
        role="nurse",
    )
    db.add(nurse)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists.") from error
    db.refresh(nurse)
    return nurse
