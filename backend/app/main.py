import hashlib
import hmac
import os
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pwdlib import PasswordHash
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from .database import SessionLocal, get_db
from .models import Attendance, AuthSession, Exercise, LessonStudent, Payment, Student, StudentApplication, StudentFile, TeacherStudent, User
from .schemas import (
    AccountCreate,
    AccountCreateResult,
    AccountStatusUpdate,
    AttendanceCreate,
    AttendanceRead,
    AttendanceUpdate,
    ChangePassword,
    ExerciseCreate,
    ExerciseRead,
    ExerciseUpdate,
    LoginRequest,
    PaymentCreate,
    PaymentRead,
    PaymentUpdate,
    StudentCreate,
    StudentApplicationCreate,
    StudentApplicationRead,
    StudentApplicationReview,
    StudentApplicationSubmission,
    StudentRead,
    StudentUpdate,
    TemporaryPasswordResult,
    UserRead,
)

SESSION_COOKIE = "rimando_session"
CSRF_COOKIE = "rimando_csrf"
SESSION_SECONDS = 12 * 60 * 60
COOKIE_SECURE = os.getenv(
    "COOKIE_SECURE",
    "true" if os.getenv("ENVIRONMENT", "development").lower() == "production" else "false",
).lower() in {"1", "true", "yes"}
password_hash = PasswordHash.recommended()
dummy_password_hash = password_hash.hash(secrets.token_urlsafe(24))


@asynccontextmanager
async def lifespan(_: FastAPI):
    if os.getenv("SEED_DEMO_DATA", "true").lower() in {"1", "true", "yes"}:
        with SessionLocal() as db:
            if db.scalar(select(Student.id).limit(1)) is None:
                students = [
                    Student(name="Lia Martins", instrument="Piano", level="Intermediário", email="lia@rimandonotas.com", phone="(11) 99911-2244"),
                    Student(name="Theo Ribeiro", instrument="Violão", level="Iniciante", email="theo@rimandonotas.com", phone="(11) 99932-1445", guardian_name="Ana Ribeiro"),
                    Student(name="Maya Fernandes", instrument="Canto", level="Avançado", email="maya@rimandonotas.com", phone="(11) 99964-3178"),
                    Student(name="Noah Carvalho", instrument="Bateria", level="Intermediário", email="noah@rimandonotas.com", phone="(11) 99907-2341"),
                    Student(name="Clara Souza", instrument="Violino", level="Iniciante", email="clara@rimandonotas.com", phone="(11) 99945-8076", guardian_name="Paulo Souza"),
                    Student(name="Ravi Oliveira", instrument="Saxofone", level="Intermediário", email="ravi@rimandonotas.com", phone="(11) 99981-0032"),
                ]
                db.add_all(students)
                db.flush()
                today = date.today()
                previous_month = (today.replace(day=1) - timedelta(days=1)).replace(day=1)
                db.add_all([
                    Attendance(student_id=students[0].id, lesson_date=today, lesson_time="09:00", status="presente", duration_minutes=50, notes="Revisou escalas maiores."),
                    Attendance(student_id=students[1].id, lesson_date=today, lesson_time="10:00", status="presente", duration_minutes=50, notes="Primeira troca de acordes completa."),
                    Attendance(student_id=students[2].id, lesson_date=today, lesson_time="11:00", status="justificada", duration_minutes=50, notes="Reposição combinada para sexta-feira."),
                    Attendance(student_id=students[3].id, lesson_date=today - timedelta(days=1), lesson_time="14:00", status="ausente", duration_minutes=50, notes="Sem aviso prévio."),
                    Attendance(student_id=students[4].id, lesson_date=today - timedelta(days=2), lesson_time="15:00", status="presente", duration_minutes=50, notes=""),
                ])
                db.add_all([
                    Payment(student_id=students[0].id, reference_month=today.replace(day=1), due_date=today.replace(day=5), amount=280, paid_at=datetime.now(timezone.utc)),
                    Payment(student_id=students[1].id, reference_month=today.replace(day=1), due_date=today + timedelta(days=5), amount=240),
                    Payment(student_id=students[2].id, reference_month=previous_month, due_date=previous_month.replace(day=5), amount=320),
                    Payment(student_id=students[3].id, reference_month=today.replace(day=1), due_date=today + timedelta(days=8), amount=260),
                ])
                db.add_all([
                    Exercise(student_id=students[0].id, title="Escala de Sol maior", description="Duas oitavas, mãos separadas e juntas.", due_date=today + timedelta(days=3), status="em_andamento"),
                    Exercise(student_id=students[1].id, title="Troca entre G e D", description="Praticar quatro compassos por acorde, a 60 BPM.", due_date=today + timedelta(days=5)),
                    Exercise(student_id=students[2].id, title="Respiração diafragmática", description="Cinco ciclos antes do aquecimento vocal.", due_date=today + timedelta(days=2), status="concluido"),
                    Exercise(student_id=students[4].id, title="Leitura rítmica 3/4", description="Palmas e contagem em voz alta.", due_date=today + timedelta(days=7)),
                ])
                db.commit()
    yield


app = FastAPI(title="Rimando Notas API", version="3.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)
DbSession = Annotated[Session, Depends(get_db)]


def hash_token(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def verify_password(plain_password: str, stored_hash: str) -> bool:
    try:
        return password_hash.verify(plain_password, stored_hash)
    except Exception:
        return False


def require_student(db: Session, student_id: int) -> Student:
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Aluno não encontrado.")
    return student


def get_current_session(request: Request, db: DbSession) -> AuthSession:
    raw_token = request.cookies.get(SESSION_COOKIE)
    if not raw_token:
        raise HTTPException(status_code=401, detail="Autenticação necessária.")
    auth_session = db.scalar(
        select(AuthSession)
        .options(selectinload(AuthSession.user).selectinload(User.student))
        .where(AuthSession.token_hash == hash_token(raw_token), AuthSession.revoked_at.is_(None))
    )
    if (
        not auth_session
        or not auth_session.user.is_active
        or auth_session.user.role == "student"
        and (auth_session.user.student is None or auth_session.user.student.status != "ativo")
    ):
        raise HTTPException(status_code=401, detail="Sessão inválida ou encerrada.")
    expires_at = auth_session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        auth_session.revoked_at = datetime.now(timezone.utc)
        db.commit()
        raise HTTPException(status_code=401, detail="Sessão expirada.")
    return auth_session


CurrentSession = Annotated[AuthSession, Depends(get_current_session)]


def get_current_user(auth_session: CurrentSession) -> User:
    return auth_session.user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: str):
    def role_dependency(user: CurrentUser) -> User:
        if user.must_change_password:
            raise HTTPException(status_code=403, detail="Troque a senha temporária antes de continuar.")
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Seu perfil não tem acesso a esta operação.")
        return user
    return role_dependency


def require_csrf(request: Request, auth_session: CurrentSession) -> None:
    cookie_token = request.cookies.get(CSRF_COOKIE, "")
    header_token = request.headers.get("X-CSRF-Token", "")
    if (
        not cookie_token
        or not header_token
        or not hmac.compare_digest(cookie_token, header_token)
        or not hmac.compare_digest(hash_token(cookie_token), auth_session.csrf_hash)
    ):
        raise HTTPException(status_code=403, detail="Token CSRF ausente ou inválido.")


AdminUser = Annotated[User, Depends(require_roles("admin"))]
TeacherOrAdmin = Annotated[User, Depends(require_roles("teacher", "admin"))]
PaymentUser = Annotated[User, Depends(require_roles("admin", "student"))]
SchoolUser = Annotated[User, Depends(require_roles("admin", "teacher", "student"))]


def teacher_student_ids(user: User):
    return select(TeacherStudent.student_id).where(TeacherStudent.teacher_id == user.id)


def require_teacher_student(db: Session, user: User, student_id: int) -> None:
    if user.role == "teacher" and db.get(TeacherStudent, (user.id, student_id)) is None:
        raise HTTPException(status_code=404, detail="Aluno não encontrado.")


def set_auth_cookies(response: Response, session_token: str, csrf_token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE, session_token, max_age=SESSION_SECONDS, path="/",
        secure=COOKIE_SECURE, httponly=True, samesite="lax",
    )
    response.set_cookie(
        CSRF_COOKIE, csrf_token, max_age=SESSION_SECONDS, path="/",
        secure=COOKIE_SECURE, httponly=False, samesite="lax",
    )


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", secure=COOKIE_SECURE, httponly=True, samesite="lax")
    response.delete_cookie(CSRF_COOKIE, path="/", secure=COOKIE_SECURE, httponly=False, samesite="lax")


@app.get("/api/v1/health")
def health():
    return {"status": "ok", "service": "rimando-notas-api"}


@app.post("/api/v1/auth/login", response_model=UserRead)
def login(payload: LoginRequest, response: Response, db: DbSession):
    normalized_username = payload.username.strip().lower()
    user = db.scalar(select(User).where(User.username == normalized_username))
    stored_hash = user.password_hash if user else dummy_password_hash
    password_valid = verify_password(payload.password.get_secret_value(), stored_hash)
    if not user or not user.is_active or not password_valid:
        raise HTTPException(status_code=401, detail="E-mail ou senha inválidos.")

    now = datetime.now(timezone.utc)
    session_token = secrets.token_urlsafe(32)
    csrf_token = secrets.token_urlsafe(32)
    auth_session = AuthSession(
        user_id=user.id,
        token_hash=hash_token(session_token),
        csrf_hash=hash_token(csrf_token),
        expires_at=now + timedelta(seconds=SESSION_SECONDS),
        last_seen_at=now,
    )
    user.last_login_at = now
    db.add(auth_session)
    db.commit()
    set_auth_cookies(response, session_token, csrf_token)
    return user


@app.get("/api/v1/auth/me", response_model=UserRead)
def current_account(user: CurrentUser):
    return user


@app.post("/api/v1/auth/logout", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_csrf)])
def logout(auth_session: CurrentSession, db: DbSession, response: Response):
    auth_session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    clear_auth_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@app.post("/api/v1/auth/change-password", response_model=UserRead, dependencies=[Depends(require_csrf)])
def change_password(payload: ChangePassword, user: CurrentUser, auth_session: CurrentSession, db: DbSession):
    current_password = payload.current_password.get_secret_value()
    if not verify_password(current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="A senha atual não confere.")
    if current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="Escolha uma senha diferente da atual.")

    user.password_hash = password_hash.hash(payload.new_password)
    user.must_change_password = False
    now = datetime.now(timezone.utc)
    other_sessions = db.scalars(
        select(AuthSession).where(AuthSession.user_id == user.id, AuthSession.id != auth_session.id, AuthSession.revoked_at.is_(None))
    ).all()
    for other_session in other_sessions:
        other_session.revoked_at = now
    db.commit()
    return user


@app.get("/api/v1/auth/accounts", response_model=list[UserRead])
def list_accounts(db: DbSession, _: AdminUser):
    return db.scalars(select(User).order_by(User.display_name)).all()


@app.post("/api/v1/auth/accounts", response_model=AccountCreateResult, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_csrf)])
def create_account(payload: AccountCreate, db: DbSession, _: AdminUser):
    if payload.role == "student":
        if payload.student_id is None:
            raise HTTPException(status_code=422, detail="Vincule a conta a um aluno.")
        student = require_student(db, payload.student_id)
        if student.status != "ativo":
            raise HTTPException(status_code=409, detail="Não é possível criar uma conta para um aluno inativo.")
        if db.scalar(select(User.id).where(User.student_id == payload.student_id)):
            raise HTTPException(status_code=409, detail="Este aluno já tem uma conta.")
    elif payload.student_id is not None:
        raise HTTPException(status_code=422, detail="Somente contas de aluno podem ser vinculadas a um cadastro.")

    temporary_password = secrets.token_urlsafe(12)
    account = User(
        username=payload.username,
        display_name=payload.display_name,
        password_hash=password_hash.hash(temporary_password),
        role=payload.role,
        student_id=payload.student_id,
        must_change_password=True,
    )
    db.add(account)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Já existe uma conta com este nome de usuário.") from error
    db.refresh(account)
    return AccountCreateResult(user=account, temporary_password=temporary_password)


@app.patch("/api/v1/auth/accounts/{user_id}/status", response_model=UserRead, dependencies=[Depends(require_csrf)])
def set_account_status(user_id: int, payload: AccountStatusUpdate, db: DbSession, admin: AdminUser):
    account = db.get(User, user_id)
    if not account:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")
    if account.id == admin.id and not payload.is_active:
        raise HTTPException(status_code=409, detail="Não é possível desativar sua própria conta.")
    account.is_active = payload.is_active
    if not account.is_active:
        now = datetime.now(timezone.utc)
        sessions = db.scalars(select(AuthSession).where(AuthSession.user_id == account.id, AuthSession.revoked_at.is_(None))).all()
        for auth_session in sessions:
            auth_session.revoked_at = now
    db.commit()
    db.refresh(account)
    return account


@app.post("/api/v1/auth/accounts/{user_id}/temporary-password", response_model=TemporaryPasswordResult, dependencies=[Depends(require_csrf)])
def reset_account_password(user_id: int, db: DbSession, _: AdminUser):
    account = db.get(User, user_id)
    if not account:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")
    temporary_password = secrets.token_urlsafe(12)
    account.password_hash = password_hash.hash(temporary_password)
    account.must_change_password = True
    now = datetime.now(timezone.utc)
    sessions = db.scalars(select(AuthSession).where(AuthSession.user_id == account.id, AuthSession.revoked_at.is_(None))).all()
    for auth_session in sessions:
        auth_session.revoked_at = now
    db.commit()
    return TemporaryPasswordResult(temporary_password=temporary_password)


@app.post("/api/v1/student-applications", response_model=StudentApplicationSubmission, status_code=status.HTTP_202_ACCEPTED)
def submit_student_application(payload: StudentApplicationCreate, db: DbSession):
    username = payload.username.strip().lower()
    if db.scalar(select(User.id).where(User.username == username)):
        raise HTTPException(status_code=409, detail="Este nome de usuário já está em uso.")
    if payload.email and db.scalar(select(Student.id).where(Student.email == str(payload.email).lower())):
        raise HTTPException(status_code=409, detail="Este e-mail já está vinculado a um aluno.")

    application = db.scalar(select(StudentApplication).where(StudentApplication.username == username))
    if application and application.status == "pending":
        raise HTTPException(status_code=409, detail="Já existe uma solicitação pendente para este nome de usuário.")

    now = datetime.now(timezone.utc)
    if application:
        application.password_hash = password_hash.hash(payload.password.get_secret_value())
        application.name = payload.name
        application.instrument = payload.instrument
        application.level = payload.level
        application.email = str(payload.email).lower() if payload.email else None
        application.phone = payload.phone
        application.guardian_name = payload.guardian_name
        application.status = "pending"
        application.submitted_at = now
        application.reviewed_at = None
        application.reviewed_by_id = None
        application.review_note = None
    else:
        application = StudentApplication(
            username=username,
            password_hash=password_hash.hash(payload.password.get_secret_value()),
            name=payload.name,
            instrument=payload.instrument,
            level=payload.level,
            email=str(payload.email).lower() if payload.email else None,
            phone=payload.phone,
            guardian_name=payload.guardian_name,
        )
        db.add(application)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Não foi possível registrar: nome de usuário ou e-mail já utilizado.") from error
    db.refresh(application)
    return StudentApplicationSubmission(
        id=application.id,
        username=application.username,
        status="pending",
        message="Solicitação enviada. Aguarde a análise da escola.",
    )


@app.get("/api/v1/student-applications", response_model=list[StudentApplicationRead])
def list_student_applications(
    db: DbSession,
    _: AdminUser,
    status_filter: str = Query(default="pending", alias="status", pattern="^(pending|approved|rejected)$"),
):
    return db.scalars(
        select(StudentApplication)
        .where(StudentApplication.status == status_filter)
        .order_by(StudentApplication.submitted_at.desc())
    ).all()


@app.post("/api/v1/student-applications/{application_id}/review", response_model=StudentApplicationRead, dependencies=[Depends(require_csrf)])
def review_student_application(
    application_id: int,
    payload: StudentApplicationReview,
    db: DbSession,
    admin: AdminUser,
):
    application = db.get(StudentApplication, application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Solicitação não encontrada.")
    if application.status != "pending":
        raise HTTPException(status_code=409, detail="Esta solicitação já foi analisada.")

    now = datetime.now(timezone.utc)
    application.status = "approved" if payload.decision == "approve" else "rejected"
    application.reviewed_at = now
    application.reviewed_by_id = admin.id
    application.review_note = payload.note.strip() if payload.note else None

    try:
        if payload.decision == "approve":
            if not application.password_hash:
                raise HTTPException(status_code=409, detail="A solicitação não possui uma senha válida; peça um novo cadastro.")
            if db.scalar(select(User.id).where(User.username == application.username)):
                raise HTTPException(status_code=409, detail="Este nome de usuário foi reservado por outra conta.")
            if application.email and db.scalar(select(Student.id).where(Student.email == application.email)):
                raise HTTPException(status_code=409, detail="Este e-mail já foi vinculado a outro aluno.")

            student = Student(
                name=application.name,
                instrument=application.instrument,
                level=application.level,
                email=application.email,
                phone=application.phone,
                guardian_name=application.guardian_name,
                status="ativo",
            )
            db.add(student)
            db.flush()
            db.add(User(
                username=application.username,
                display_name=application.name,
                password_hash=application.password_hash,
                role="student",
                student_id=student.id,
                is_active=True,
                must_change_password=False,
            ))
        application.password_hash = None
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Não foi possível aprovar: username ou e-mail já utilizado.") from error

    db.refresh(application)
    return application


@app.get("/api/v1/students", response_model=list[StudentRead])
def list_students(
    db: DbSession,
    user: SchoolUser,
    q: str | None = None,
    instrument: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    statement = select(Student).order_by(Student.name, Student.id).limit(limit).offset(offset)
    if user.role == "student":
        if user.student_id is None:
            raise HTTPException(status_code=403, detail="Esta conta não está vinculada a um aluno.")
        statement = statement.where(Student.id == user.student_id)
    elif user.role == "teacher":
        statement = statement.where(Student.id.in_(teacher_student_ids(user)))
    if q:
        term = f"%{q.strip()}%"
        statement = statement.where(or_(Student.name.ilike(term), Student.instrument.ilike(term), Student.email.ilike(term)))
    if instrument:
        statement = statement.where(Student.instrument == instrument)
    if status_filter:
        statement = statement.where(Student.status == status_filter)
    return db.scalars(statement).all()


@app.post("/api/v1/students", response_model=StudentRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_csrf)])
def create_student(payload: StudentCreate, db: DbSession, _: AdminUser):
    student = Student(**payload.model_dump())
    db.add(student)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Este e-mail já está cadastrado.") from error
    db.refresh(student)
    return student


@app.patch("/api/v1/students/{student_id}", response_model=StudentRead, dependencies=[Depends(require_csrf)])
def update_student(student_id: int, payload: StudentUpdate, db: DbSession, _: AdminUser):
    student = require_student(db, student_id)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(student, key, value)
    if student.status == "inativo" and student.account:
        student.account.is_active = False
        now = datetime.now(timezone.utc)
        sessions = db.scalars(
            select(AuthSession).where(AuthSession.user_id == student.account.id, AuthSession.revoked_at.is_(None))
        ).all()
        for auth_session in sessions:
            auth_session.revoked_at = now
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Este e-mail já está cadastrado.") from error
    db.refresh(student)
    return student


@app.delete("/api/v1/students/{student_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_csrf)])
def delete_student(student_id: int, db: DbSession, _: AdminUser):
    student = require_student(db, student_id)
    related = (
        db.scalar(select(Attendance.id).where(Attendance.student_id == student_id).limit(1))
        or db.scalar(select(Payment.id).where(Payment.student_id == student_id).limit(1))
        or db.scalar(select(Exercise.id).where(Exercise.student_id == student_id).limit(1))
        or db.scalar(select(User.id).where(User.student_id == student_id).limit(1))
        or db.scalar(select(LessonStudent.lesson_id).where(LessonStudent.student_id == student_id).limit(1))
        or db.scalar(select(StudentFile.id).where(StudentFile.student_id == student_id).limit(1))
        or db.scalar(select(TeacherStudent.student_id).where(TeacherStudent.student_id == student_id).limit(1))
    )
    if related:
        raise HTTPException(status_code=409, detail="Aluno com histórico ou conta vinculada não pode ser removido; inative o cadastro.")
    db.delete(student)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/api/v1/attendances", response_model=list[AttendanceRead])
def list_attendances(
    db: DbSession,
    user: SchoolUser,
    student_id: int | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    date_from: date | None = None,
    date_to: date | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    statement = select(Attendance).options(selectinload(Attendance.student)).order_by(Attendance.lesson_date.desc(), Attendance.lesson_time, Attendance.id).limit(limit).offset(offset)
    if user.role == "student":
        if user.student_id is None:
            raise HTTPException(status_code=403, detail="Esta conta não está vinculada a um aluno.")
        statement = statement.where(Attendance.student_id == user.student_id)
    elif user.role == "teacher":
        statement = statement.where(Attendance.student_id.in_(teacher_student_ids(user)))
    if user.role != "student" and student_id is not None:
        statement = statement.where(Attendance.student_id == student_id)
    if status_filter:
        statement = statement.where(Attendance.status == status_filter)
    if date_from:
        statement = statement.where(Attendance.lesson_date >= date_from)
    if date_to:
        statement = statement.where(Attendance.lesson_date <= date_to)
    return db.scalars(statement).all()


@app.post("/api/v1/attendances", response_model=AttendanceRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_csrf)])
def create_attendance(payload: AttendanceCreate, db: DbSession, user: TeacherOrAdmin):
    require_student(db, payload.student_id)
    require_teacher_student(db, user, payload.student_id)
    attendance = Attendance(**payload.model_dump())
    db.add(attendance)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Já existe uma chamada deste aluno para esse horário.") from error
    db.refresh(attendance)
    return attendance


@app.patch("/api/v1/attendances/{attendance_id}", response_model=AttendanceRead, dependencies=[Depends(require_csrf)])
def update_attendance(attendance_id: int, payload: AttendanceUpdate, db: DbSession, user: TeacherOrAdmin):
    attendance = db.scalar(select(Attendance).options(selectinload(Attendance.student)).where(Attendance.id == attendance_id))
    if not attendance:
        raise HTTPException(status_code=404, detail="Registro de frequência não encontrado.")
    require_teacher_student(db, user, attendance.student_id)
    changes = payload.model_dump(exclude_unset=True)
    if attendance.lesson_id is not None and any(
        key in changes and changes[key] != getattr(attendance, key)
        for key in ("lesson_date", "lesson_time", "duration_minutes")
    ):
        raise HTTPException(status_code=409, detail="A data, o horário e a duração são definidos pela aula agendada.")
    for key, value in changes.items():
        setattr(attendance, key, value)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Já existe uma chamada deste aluno para esse horário.") from error
    db.refresh(attendance)
    return attendance


@app.delete("/api/v1/attendances/{attendance_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_csrf)])
def delete_attendance(attendance_id: int, db: DbSession, _: AdminUser):
    attendance = db.get(Attendance, attendance_id)
    if not attendance:
        raise HTTPException(status_code=404, detail="Registro de frequência não encontrado.")
    db.delete(attendance)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/api/v1/payments", response_model=list[PaymentRead])
def list_payments(
    db: DbSession,
    user: PaymentUser,
    student_id: int | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    reference_month: date | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    statement = select(Payment).options(selectinload(Payment.student)).order_by(Payment.due_date, Payment.id).limit(limit).offset(offset)
    if user.role == "student":
        if user.student_id is None:
            raise HTTPException(status_code=403, detail="Esta conta não está vinculada a um aluno.")
        statement = statement.where(Payment.student_id == user.student_id)
    elif student_id is not None:
        statement = statement.where(Payment.student_id == student_id)
    if reference_month:
        statement = statement.where(Payment.reference_month == reference_month.replace(day=1))
    if status_filter == "pago":
        statement = statement.where(Payment.paid_at.is_not(None))
    elif status_filter == "atrasado":
        statement = statement.where(Payment.paid_at.is_(None), Payment.due_date < date.today())
    elif status_filter == "pendente":
        statement = statement.where(Payment.paid_at.is_(None), Payment.due_date >= date.today())
    rows = db.scalars(statement).all()
    if user.role == "student":
        return [
            {
                "id": item.id,
                "student_id": item.student_id,
                "student_name": item.student.name,
                "reference_month": item.reference_month,
                "due_date": item.due_date,
                "amount": item.amount,
                "paid_at": item.paid_at,
                "created_at": item.created_at,
            }
            for item in rows
        ]
    return rows


@app.post("/api/v1/payments", response_model=PaymentRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_csrf)])
def create_payment(payload: PaymentCreate, db: DbSession, _: AdminUser):
    require_student(db, payload.student_id)
    payment = Payment(**payload.model_dump())
    db.add(payment)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Já existe uma mensalidade deste aluno para esse mês.") from error
    db.refresh(payment)
    return payment


@app.patch("/api/v1/payments/{payment_id}", response_model=PaymentRead, dependencies=[Depends(require_csrf)])
def update_payment(payment_id: int, payload: PaymentUpdate, db: DbSession, _: AdminUser):
    payment = db.scalar(select(Payment).options(selectinload(Payment.student)).where(Payment.id == payment_id))
    if not payment:
        raise HTTPException(status_code=404, detail="Mensalidade não encontrada.")
    payment.paid_at = datetime.now(timezone.utc) if payload.status == "pago" else None
    if "notes" in payload.model_fields_set:
        payment.notes = payload.notes
    db.commit()
    db.refresh(payment)
    return payment


@app.get("/api/v1/exercises", response_model=list[ExerciseRead])
def list_exercises(
    db: DbSession,
    user: SchoolUser,
    student_id: int | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    statement = select(Exercise).options(selectinload(Exercise.student)).order_by(Exercise.due_date.is_(None), Exercise.due_date, Exercise.id.desc()).limit(limit).offset(offset)
    if user.role == "student":
        if user.student_id is None:
            raise HTTPException(status_code=403, detail="Esta conta não está vinculada a um aluno.")
        statement = statement.where(Exercise.student_id == user.student_id)
    elif user.role == "teacher":
        statement = statement.where(Exercise.student_id.in_(teacher_student_ids(user)))
    if user.role != "student" and student_id is not None:
        statement = statement.where(Exercise.student_id == student_id)
    if status_filter:
        statement = statement.where(Exercise.status == status_filter)
    rows = db.scalars(statement).all()
    if user.role == "student":
        return [
            {
                "id": item.id,
                "student_id": item.student_id,
                "student_name": item.student.name,
                "title": item.title,
                "description": item.description,
                "due_date": item.due_date,
                "status": item.status,
                "created_at": item.created_at,
            }
            for item in rows
        ]
    return rows


@app.post("/api/v1/exercises", response_model=ExerciseRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_csrf)])
def create_exercise(payload: ExerciseCreate, db: DbSession, user: TeacherOrAdmin):
    require_student(db, payload.student_id)
    require_teacher_student(db, user, payload.student_id)
    exercise = Exercise(**payload.model_dump())
    db.add(exercise)
    db.commit()
    db.refresh(exercise)
    return exercise


@app.patch("/api/v1/exercises/{exercise_id}", response_model=ExerciseRead, dependencies=[Depends(require_csrf)])
def update_exercise(exercise_id: int, payload: ExerciseUpdate, db: DbSession, user: SchoolUser):
    exercise = db.scalar(select(Exercise).options(selectinload(Exercise.student)).where(Exercise.id == exercise_id))
    if not exercise:
        raise HTTPException(status_code=404, detail="Exercício não encontrado.")
    require_teacher_student(db, user, exercise.student_id)
    changes = payload.model_dump(exclude_unset=True)
    if user.role == "student":
        if exercise.student_id != user.student_id:
            raise HTTPException(status_code=404, detail="Exercício não encontrado.")
        if set(payload.model_fields_set) != {"status"} or payload.status is None:
            raise HTTPException(status_code=403, detail="Aluno só pode atualizar o próprio progresso.")
    for key, value in changes.items():
        setattr(exercise, key, value)
    db.commit()
    db.refresh(exercise)
    if user.role == "student":
        return {
            "id": exercise.id,
            "student_id": exercise.student_id,
            "student_name": exercise.student.name,
            "title": exercise.title,
            "description": exercise.description,
            "due_date": exercise.due_date,
            "status": exercise.status,
            "created_at": exercise.created_at,
        }
    return exercise


@app.delete("/api/v1/exercises/{exercise_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_csrf)])
def delete_exercise(exercise_id: int, db: DbSession, user: TeacherOrAdmin):
    exercise = db.get(Exercise, exercise_id)
    if not exercise:
        raise HTTPException(status_code=404, detail="Exercício não encontrado.")
    require_teacher_student(db, user, exercise.student_id)
    db.delete(exercise)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


from .school import router as school_router

app.include_router(school_router, prefix="/api/v1")
