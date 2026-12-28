from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import os
from pathlib import Path
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from .main import AdminUser, DbSession, SchoolUser, TeacherOrAdmin, require_csrf, require_teacher_student, teacher_student_ids
from .models import Attendance, Lesson, LessonRequest, LessonStudent, Payment, PaymentNotice, Student, StudentFile, TeacherStudent, User

router = APIRouter()
MAX_FILE_SIZE = 20 * 1024 * 1024
ALLOWED_FILE_SUFFIXES = {".pdf", ".png", ".jpg", ".jpeg", ".mp3", ".wav", ".m4a", ".mp4", ".webm"}


class AssignmentCreate(BaseModel):
    teacher_id: int
    student_id: int


class LessonCreate(BaseModel):
    teacher_id: int
    student_ids: list[int] = Field(min_length=1, max_length=50)
    lesson_date: date
    lesson_time: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    duration_minutes: int = Field(default=50, ge=50, le=50)
    room: str | None = Field(default=None, max_length=100)
    repeat_until: date | None = None

    @model_validator(mode="after")
    def validate_dates(self):
        if self.repeat_until and (self.repeat_until < self.lesson_date or self.repeat_until > self.lesson_date + timedelta(days=364)):
            raise ValueError("A repetição deve terminar entre a primeira aula e um ano depois.")
        if len(set(self.student_ids)) != len(self.student_ids):
            raise ValueError("Não repita alunos na mesma aula.")
        hour, minute = map(int, self.lesson_time.split(":"))
        if hour * 60 + minute + self.duration_minutes > 24 * 60:
            raise ValueError("A aula deve terminar no mesmo dia.")
        return self


class LessonUpdate(BaseModel):
    status: Literal["agendada", "concluida", "cancelada"] | None = None
    notes: str | None = Field(default=None, max_length=5000)


class LessonAttendance(BaseModel):
    student_id: int
    status: Literal["presente", "ausente", "justificada"]
    notes: str | None = Field(default=None, max_length=5000)


class RequestCreate(BaseModel):
    lesson_id: int
    kind: Literal["ausencia", "reposicao"]
    reason: str = Field(min_length=1, max_length=1000)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Informe o motivo.")
        return value


class RequestReview(BaseModel):
    decision: Literal["aprovada", "recusada"]
    note: str | None = Field(default=None, max_length=1000)


class PaymentBatch(BaseModel):
    student_id: int
    first_month: date
    last_month: date
    due_day: int = Field(ge=1, le=28)
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)

    @model_validator(mode="after")
    def validate_period(self):
        if self.first_month.day != 1 or self.last_month.day != 1:
            raise ValueError("Informe o primeiro dia dos meses de referência.")
        months = (self.last_month.year - self.first_month.year) * 12 + self.last_month.month - self.first_month.month
        if months < 0 or months >= 12:
            raise ValueError("Escolha um período de até 12 meses.")
        return self


class PaymentNoticeCreate(BaseModel):
    channel: Literal["whatsapp", "email"]
    recipient: str = Field(min_length=1, max_length=254)
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("recipient", "message")
    @classmethod
    def require_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Este campo é obrigatório.")
        return value


def notice_data(item):
    return {
        "id": item.id, "payment_id": item.payment_id, "student_name": item.payment.student.name,
        "reference_month": item.payment.reference_month, "channel": item.channel,
        "recipient": item.recipient, "message": item.message,
        "status": "simulado", "created_at": item.created_at,
    }


@router.get("/payment-notices")
def list_payment_notices(db: DbSession, _: AdminUser):
    rows = db.scalars(select(PaymentNotice).options(
        selectinload(PaymentNotice.payment).selectinload(Payment.student)
    ).order_by(PaymentNotice.id.desc()).limit(50)).all()
    return [notice_data(item) for item in rows]


@router.post("/payments/{payment_id}/notices", status_code=201, dependencies=[Depends(require_csrf)])
def create_payment_notice(payment_id: int, payload: PaymentNoticeCreate, db: DbSession, user: AdminUser):
    payment = db.get(Payment, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Mensalidade não encontrada.")
    if payment.paid_at:
        raise HTTPException(status_code=409, detail="Esta mensalidade já foi paga.")
    notice = PaymentNotice(payment_id=payment.id, created_by_id=user.id, **payload.model_dump())
    db.add(notice)
    db.commit()
    db.refresh(notice)
    return notice_data(notice)


def lesson_options():
    return (selectinload(Lesson.teacher), selectinload(Lesson.participants).selectinload(LessonStudent.student))


def accessible_lesson(db, user, lesson_id):
    lesson = db.scalar(select(Lesson).options(*lesson_options()).where(Lesson.id == lesson_id))
    if not lesson or (user.role == "teacher" and lesson.teacher_id != user.id) or (
        user.role == "student" and not any(p.student_id == user.student_id for p in lesson.participants)
    ) or (
        user.role == "teacher" and not any(db.get(TeacherStudent, (user.id, p.student_id)) for p in lesson.participants)
    ):
        raise HTTPException(status_code=404, detail="Aula não encontrada.")
    return lesson


def lesson_data(lesson, user, db):
    participants = lesson.participants
    if user.role == "student":
        participants = [p for p in participants if p.student_id == user.student_id]
    elif user.role == "teacher":
        participants = [p for p in participants if db.get(TeacherStudent, (user.id, p.student_id))]
    return {
        "id": lesson.id, "teacher_id": lesson.teacher_id, "teacher_name": lesson.teacher.display_name,
        "lesson_date": lesson.lesson_date, "lesson_time": lesson.lesson_time,
        "duration_minutes": lesson.duration_minutes, "room": lesson.room, "status": lesson.status,
        "notes": lesson.notes if user.role != "student" else None,
        "students": [{"id": p.student_id, "name": p.student.name} for p in participants],
    }


def request_data(item):
    return {
        "id": item.id, "lesson_id": item.lesson_id, "student_id": item.student_id,
        "student_name": item.student.name, "lesson_date": item.lesson.lesson_date,
        "lesson_time": item.lesson.lesson_time, "kind": item.kind, "reason": item.reason,
        "status": item.status, "review_note": item.review_note, "created_at": item.created_at,
    }


def file_data(item):
    return {
        "id": item.id, "student_id": item.student_id, "uploaded_by_id": item.uploaded_by_id,
        "filename": item.filename, "size": item.size, "created_at": item.created_at,
    }


def file_directory():
    return Path(os.getenv("RIMANDO_UPLOAD_DIR", str(Path(__file__).resolve().parents[1] / "uploads")))


def require_file_student(db, user, student_id):
    student = db.get(Student, student_id)
    if not student or (user.role == "student" and user.student_id != student_id):
        raise HTTPException(status_code=404, detail="Aluno não encontrado.")
    require_teacher_student(db, user, student_id)


@router.get("/student-files")
def list_files(student_id: int, db: DbSession, user: SchoolUser):
    require_file_student(db, user, student_id)
    rows = db.scalars(select(StudentFile).where(StudentFile.student_id == student_id).order_by(StudentFile.id.desc())).all()
    return [file_data(item) for item in rows]


@router.post("/student-files", status_code=201, dependencies=[Depends(require_csrf)])
async def upload_file(student_id: int, filename: str, request: Request, db: DbSession, user: SchoolUser):
    require_file_student(db, user, student_id)
    if (not filename or len(filename) > 200 or filename in {".", ".."} or
            "/" in filename or "\\" in filename or any(ord(char) < 32 for char in filename) or
            Path(filename).suffix.lower() not in ALLOWED_FILE_SUFFIXES):
        raise HTTPException(status_code=422, detail="Nome ou tipo de arquivo inválido.")
    directory = file_directory()
    directory.mkdir(parents=True, exist_ok=True)
    storage_name = secrets.token_hex(24)
    path = directory / storage_name
    size = 0
    saved = False
    try:
        with path.open("xb") as target:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_FILE_SIZE:
                    raise HTTPException(status_code=413, detail="O arquivo excede o limite de 20 MB.")
                target.write(chunk)
        if not size:
            raise HTTPException(status_code=422, detail="O arquivo está vazio.")
        item = StudentFile(student_id=student_id, uploaded_by_id=user.id, filename=filename,
                           storage_name=storage_name, size=size)
        db.add(item)
        db.commit()
        saved = True
        db.refresh(item)
        return file_data(item)
    finally:
        if not saved:
            path.unlink(missing_ok=True)


@router.get("/student-files/{file_id}/download")
def download_file(file_id: int, db: DbSession, user: SchoolUser):
    item = db.get(StudentFile, file_id)
    if not item:
        raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    require_file_student(db, user, item.student_id)
    path = file_directory() / item.storage_name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Arquivo não encontrado no armazenamento local.")
    return FileResponse(path, filename=item.filename, media_type="application/octet-stream",
                        headers={"X-Content-Type-Options": "nosniff"})


@router.post("/payments/batch", status_code=201, dependencies=[Depends(require_csrf)])
def generate_payments(payload: PaymentBatch, db: DbSession, _: AdminUser):
    student = db.get(Student, payload.student_id)
    if not student or student.status != "ativo":
        raise HTTPException(status_code=404, detail="Aluno ativo não encontrado.")
    existing = set(db.scalars(select(Payment.reference_month).where(
        Payment.student_id == payload.student_id,
        Payment.reference_month >= payload.first_month,
        Payment.reference_month <= payload.last_month,
    )).all())
    month = payload.first_month
    created = 0
    skipped = 0
    while month <= payload.last_month:
        if month in existing:
            skipped += 1
        else:
            db.add(Payment(student_id=student.id, reference_month=month,
                           due_date=month.replace(day=payload.due_day), amount=payload.amount))
            created += 1
        month = date(month.year + (month.month == 12), month.month % 12 + 1, 1)
    db.commit()
    return {"created": created, "skipped": skipped}


@router.get("/assignments")
def list_assignments(db: DbSession, _: AdminUser):
    rows = db.execute(select(TeacherStudent.teacher_id, TeacherStudent.student_id)).all()
    return [{"teacher_id": teacher_id, "student_id": student_id} for teacher_id, student_id in rows]


@router.post("/assignments", status_code=201, dependencies=[Depends(require_csrf)])
def create_assignment(payload: AssignmentCreate, db: DbSession, _: AdminUser):
    teacher = db.get(User, payload.teacher_id)
    student = db.get(Student, payload.student_id)
    if not teacher or teacher.role != "teacher" or not teacher.is_active:
        raise HTTPException(status_code=404, detail="Professor ativo não encontrado.")
    if not student or student.status != "ativo":
        raise HTTPException(status_code=404, detail="Aluno ativo não encontrado.")
    if db.get(TeacherStudent, (teacher.id, student.id)):
        raise HTTPException(status_code=409, detail="Este vínculo já existe.")
    db.add(TeacherStudent(teacher_id=teacher.id, student_id=student.id))
    db.commit()
    return payload


@router.delete("/assignments/{teacher_id}/{student_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_assignment(teacher_id: int, student_id: int, db: DbSession, _: AdminUser):
    assignment = db.get(TeacherStudent, (teacher_id, student_id))
    if not assignment:
        raise HTTPException(status_code=404, detail="Vínculo não encontrado.")
    future = db.scalar(
        select(Lesson.id).join(LessonStudent).where(
            Lesson.teacher_id == teacher_id, LessonStudent.student_id == student_id,
            Lesson.lesson_date >= date.today(), Lesson.status == "agendada",
        ).limit(1)
    )
    if future:
        raise HTTPException(status_code=409, detail="Cancele as aulas futuras antes de remover o vínculo.")
    db.delete(assignment)
    db.commit()
    return Response(status_code=204)


@router.get("/lessons")
def list_lessons(
    db: DbSession, user: SchoolUser,
    date_from: date, date_to: date,
):
    if date_to < date_from or (date_to - date_from).days > 366:
        raise HTTPException(status_code=422, detail="Selecione um intervalo válido de até um ano.")
    query = select(Lesson).options(*lesson_options()).where(
        Lesson.lesson_date >= date_from, Lesson.lesson_date <= date_to
    ).order_by(Lesson.lesson_date, Lesson.lesson_time, Lesson.id)
    if user.role == "teacher":
        query = query.where(Lesson.teacher_id == user.id, Lesson.participants.any(
            LessonStudent.student_id.in_(teacher_student_ids(user))
        ))
    elif user.role == "student":
        query = query.where(Lesson.participants.any(LessonStudent.student_id == user.student_id))
    return [lesson_data(item, user, db) for item in db.scalars(query).unique().all()]


@router.post("/lessons", status_code=201, dependencies=[Depends(require_csrf)])
def create_lessons(payload: LessonCreate, db: DbSession, user: AdminUser):
    teacher = db.get(User, payload.teacher_id)
    if not teacher or teacher.role != "teacher" or not teacher.is_active:
        raise HTTPException(status_code=404, detail="Professor ativo não encontrado.")
    for student_id in payload.student_ids:
        student = db.get(Student, student_id)
        if not student or student.status != "ativo" or not db.get(TeacherStudent, (teacher.id, student_id)):
            raise HTTPException(status_code=422, detail="Todos os alunos devem estar ativos e vinculados ao professor.")
    room = payload.room.strip() if payload.room else None
    room = room or None
    new_start = int(payload.lesson_time[:2]) * 60 + int(payload.lesson_time[3:])
    new_end = new_start + payload.duration_minutes
    dates = []
    current = payload.lesson_date
    while current <= (payload.repeat_until or payload.lesson_date):
        dates.append(current)
        current += timedelta(days=7)
    existing = db.scalars(
        select(Lesson).options(selectinload(Lesson.participants)).where(
            Lesson.lesson_date.in_(dates), Lesson.status != "cancelada"
        )
    ).unique().all()
    for item in existing:
        start = int(item.lesson_time[:2]) * 60 + int(item.lesson_time[3:])
        if new_start < start + item.duration_minutes and start < new_end:
            same_room = room and item.room and room.casefold() == item.room.casefold()
            same_student = bool(set(payload.student_ids) & {p.student_id for p in item.participants})
            if item.teacher_id == teacher.id or same_room or same_student:
                raise HTTPException(status_code=409, detail=f"Conflito de professor, aluno ou sala em {item.lesson_date:%d/%m/%Y} às {item.lesson_time}.")
    lessons = [
        Lesson(teacher_id=teacher.id, lesson_date=day, lesson_time=payload.lesson_time,
               duration_minutes=payload.duration_minutes, room=room, status="agendada",
               participants=[LessonStudent(student_id=student_id) for student_id in payload.student_ids])
        for day in dates
    ]
    db.add_all(lessons)
    db.commit()
    return [lesson_data(item, user, db) for item in lessons]


@router.patch("/lessons/{lesson_id}", dependencies=[Depends(require_csrf)])
def update_lesson(lesson_id: int, payload: LessonUpdate, db: DbSession, user: TeacherOrAdmin):
    lesson = accessible_lesson(db, user, lesson_id)
    if lesson.status == "cancelada" and payload.status and payload.status != "cancelada":
        raise HTTPException(status_code=409, detail="Aulas canceladas não podem ser reabertas; agende uma nova aula.")
    for key, value in payload.model_dump(exclude_unset=True).items():
        if key == "status" and value is None:
            raise HTTPException(status_code=422, detail="Informe uma situação válida.")
        setattr(lesson, key, value)
    db.commit()
    return lesson_data(lesson, user, db)


@router.post("/lessons/{lesson_id}/attendance", dependencies=[Depends(require_csrf)])
def record_lesson_attendance(lesson_id: int, payload: LessonAttendance, db: DbSession, user: TeacherOrAdmin):
    lesson = accessible_lesson(db, user, lesson_id)
    if lesson.status == "cancelada":
        raise HTTPException(status_code=409, detail="Não é possível fazer chamada de aula cancelada.")
    if not any(p.student_id == payload.student_id for p in lesson.participants):
        raise HTTPException(status_code=404, detail="Aluno não participa desta aula.")
    require_teacher_student(db, user, payload.student_id)
    attendance = db.scalar(select(Attendance).where(
        Attendance.student_id == payload.student_id, Attendance.lesson_id == lesson.id,
    ))
    if not attendance:
        attendance = db.scalar(select(Attendance).where(
            Attendance.student_id == payload.student_id, Attendance.lesson_date == lesson.lesson_date,
            Attendance.lesson_time == lesson.lesson_time,
        ))
        if attendance and attendance.lesson_id not in (None, lesson.id):
            raise HTTPException(status_code=409, detail="Esta chamada já está vinculada a outra aula.")
    if not attendance:
        attendance = Attendance(student_id=payload.student_id, lesson_date=lesson.lesson_date,
                                lesson_time=lesson.lesson_time, duration_minutes=lesson.duration_minutes)
        db.add(attendance)
    attendance.lesson_id = lesson.id
    attendance.duration_minutes = lesson.duration_minutes
    attendance.status = payload.status
    if payload.notes is not None:
        attendance.notes = payload.notes
    db.commit()
    return {"id": attendance.id, "status": attendance.status}


@router.get("/lesson-requests")
def list_requests(db: DbSession, user: SchoolUser):
    query = select(LessonRequest).options(selectinload(LessonRequest.lesson), selectinload(LessonRequest.student))
    if user.role == "teacher":
        query = query.join(Lesson).where(
            Lesson.teacher_id == user.id, LessonRequest.student_id.in_(teacher_student_ids(user))
        )
    elif user.role == "student":
        query = query.where(LessonRequest.student_id == user.student_id)
    return [request_data(item) for item in db.scalars(query.order_by(LessonRequest.created_at.desc())).all()]


@router.post("/lesson-requests", status_code=201, dependencies=[Depends(require_csrf)])
def create_request(payload: RequestCreate, db: DbSession, user: SchoolUser):
    if user.role != "student":
        raise HTTPException(status_code=403, detail="Somente alunos podem enviar pedidos.")
    lesson = accessible_lesson(db, user, payload.lesson_id)
    if lesson.status != "agendada":
        raise HTTPException(status_code=409, detail="A aula não está agendada.")
    existing = db.scalar(select(LessonRequest.id).where(
        LessonRequest.lesson_id == lesson.id, LessonRequest.student_id == user.student_id,
        LessonRequest.status == "pendente",
    ))
    if existing:
        raise HTTPException(status_code=409, detail="Já existe um pedido pendente para esta aula.")
    item = LessonRequest(lesson_id=lesson.id, student_id=user.student_id, kind=payload.kind,
                         reason=payload.reason, status="pendente")
    db.add(item)
    db.commit()
    return request_data(item)


@router.post("/lesson-requests/{request_id}/review", dependencies=[Depends(require_csrf)])
def review_request(request_id: int, payload: RequestReview, db: DbSession, user: TeacherOrAdmin):
    item = db.get(LessonRequest, request_id)
    if not item:
        raise HTTPException(status_code=404, detail="Pedido não encontrado.")
    accessible_lesson(db, user, item.lesson_id)
    require_teacher_student(db, user, item.student_id)
    if item.status != "pendente":
        raise HTTPException(status_code=409, detail="Este pedido já foi analisado.")
    item.status = payload.decision
    item.review_note = payload.note
    item.reviewed_at = datetime.now(timezone.utc)
    item.reviewed_by_id = user.id
    db.commit()
    return request_data(item)
