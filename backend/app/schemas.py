from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import AliasChoices, AliasPath, BaseModel, ConfigDict, EmailStr, Field, SecretStr, computed_field, field_validator


class EmployeeCreate(BaseModel):
    name: str
    department: str
    role: str = "Colaborador"
    email: EmailStr | None = None

    @field_validator("name", "department", "role")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Este campo é obrigatório.")
        return value


class EmployeeUpdate(BaseModel):
    name: str | None = None
    department: str | None = None
    role: str | None = None
    email: EmailStr | None = None
    status: Literal["ativo", "inativo"] | None = None


class EmployeeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    department: str
    role: str
    email: str | None
    status: str
    created_at: datetime


class OccurrenceCreate(BaseModel):
    employee_id: int
    category: Literal["Atraso", "Falta", "Atestado", "Advertência", "Saída antecipada", "Outros"]
    occurrence_date: date
    description: str
    time: str | None = None

    @field_validator("description")
    @classmethod
    def description_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("A justificativa é obrigatória.")
        return value


class OccurrenceUpdate(BaseModel):
    category: Literal["Atraso", "Falta", "Atestado", "Advertência", "Saída antecipada", "Outros"] | None = None
    occurrence_date: date | None = None
    description: str | None = None
    status: Literal["aberta", "em_analise", "concluida"] | None = None
    time: str | None = None


class OccurrenceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: int
    category: str
    occurrence_date: date
    description: str
    status: str
    time: str | None
    created_at: datetime

    @computed_field
    @property
    def employee_name(self) -> str:
        return self.employee.name


class StudentCreate(BaseModel):
    name: str
    instrument: str
    level: str = "Iniciante"
    email: EmailStr | None = None
    phone: str | None = None
    guardian_name: str | None = None
    enrolled_at: date = Field(default_factory=date.today)

    @field_validator("name", "instrument", "level")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Este campo é obrigatório.")
        return value


class StudentUpdate(BaseModel):
    name: str | None = None
    instrument: str | None = None
    level: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    guardian_name: str | None = None
    enrolled_at: date | None = None
    status: Literal["ativo", "inativo"] | None = None


class StudentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    instrument: str
    level: str
    email: str | None
    phone: str | None
    guardian_name: str | None
    enrolled_at: date
    status: str
    created_at: datetime


class AttendanceCreate(BaseModel):
    student_id: int
    lesson_date: date
    lesson_time: str
    status: Literal["presente", "ausente", "justificada"] = "presente"
    duration_minutes: int = Field(default=50, ge=50, le=50)
    notes: str | None = None


class AttendanceUpdate(BaseModel):
    lesson_date: date | None = None
    lesson_time: str | None = None
    status: Literal["presente", "ausente", "justificada"] | None = None
    duration_minutes: int | None = Field(default=None, ge=50, le=50)
    notes: str | None = None

    @field_validator("duration_minutes")
    @classmethod
    def duration_must_not_be_null(cls, value: int | None) -> int:
        if value is None:
            raise ValueError("A duração deve ser de 50 minutos.")
        return value


class AttendanceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    lesson_id: int | None = None
    lesson_date: date
    lesson_time: str
    status: str
    duration_minutes: int
    notes: str | None
    created_at: datetime
    student_name: str = Field(validation_alias=AliasChoices("student_name", AliasPath("student", "name")))


class PaymentCreate(BaseModel):
    student_id: int
    reference_month: date
    due_date: date
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    notes: str | None = None

    @field_validator("reference_month")
    @classmethod
    def reference_month_starts_on_first_day(cls, value: date) -> date:
        if value.day != 1:
            raise ValueError("O mês de referência deve usar o primeiro dia do mês.")
        return value


class PaymentUpdate(BaseModel):
    status: Literal["pendente", "pago"]
    notes: str | None = None


class PaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    reference_month: date
    due_date: date
    amount: Decimal
    paid_at: datetime | None
    notes: str | None = None
    created_at: datetime
    student_name: str = Field(validation_alias=AliasChoices("student_name", AliasPath("student", "name")))

    @computed_field
    @property
    def status(self) -> str:
        if self.paid_at:
            return "pago"
        return "atrasado" if self.due_date < date.today() else "pendente"

class ExerciseCreate(BaseModel):
    student_id: int
    title: str
    description: str | None = None
    due_date: date | None = None
    teacher_notes: str | None = None

    @field_validator("title")
    @classmethod
    def title_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("O título é obrigatório.")
        return value


class ExerciseUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    due_date: date | None = None
    status: Literal["pendente", "em_andamento", "concluido"] | None = None
    teacher_notes: str | None = None


class ExerciseRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    title: str
    description: str | None
    due_date: date | None
    status: str
    teacher_notes: str | None = None
    created_at: datetime
    student_name: str = Field(validation_alias=AliasChoices("student_name", AliasPath("student", "name")))


class LoginRequest(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9._-]+$")
    password: SecretStr

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.strip().lower()


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    display_name: str
    role: Literal["admin", "teacher", "student"]
    student_id: int | None
    is_active: bool
    must_change_password: bool


class AccountCreate(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9._-]+$")
    display_name: str
    role: Literal["admin", "teacher", "student"]
    student_id: int | None = None

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("display_name")
    @classmethod
    def display_name_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("O nome é obrigatório.")
        return value


class AccountCreateResult(BaseModel):
    user: UserRead
    temporary_password: str


class AccountStatusUpdate(BaseModel):
    is_active: bool


class ChangePassword(BaseModel):
    current_password: SecretStr
    new_password: str = Field(min_length=12, max_length=256)


class TemporaryPasswordResult(BaseModel):
    temporary_password: str


class StudentApplicationCreate(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9._-]+$")
    password: SecretStr = Field(min_length=12, max_length=256)
    name: str
    instrument: str
    level: str = "Iniciante"
    email: EmailStr | None = None
    phone: str | None = None
    guardian_name: str | None = None

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("name", "instrument", "level")
    @classmethod
    def required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Este campo é obrigatório.")
        return value


class StudentApplicationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    name: str
    instrument: str
    level: str
    email: str | None
    phone: str | None
    guardian_name: str | None
    status: Literal["pending", "approved", "rejected"]
    submitted_at: datetime
    reviewed_at: datetime | None
    review_note: str | None


class StudentApplicationReview(BaseModel):
    decision: Literal["approve", "reject"]
    note: str | None = Field(default=None, max_length=500)


class StudentApplicationSubmission(BaseModel):
    id: int
    username: str
    status: Literal["pending"]
    message: str
