import unittest
import os
import tempfile
from datetime import date
from pathlib import Path
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app, password_hash
from app.models import Attendance, Lesson, Student, User


class SchoolFlowTest(unittest.TestCase):
    def setUp(self):
        self.uploads = tempfile.TemporaryDirectory()
        self.previous_upload_dir = os.environ.get("RIMANDO_UPLOAD_DIR")
        os.environ["RIMANDO_UPLOAD_DIR"] = self.uploads.name
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, expire_on_commit=False)
        hashed = password_hash.hash("senha-de-teste-123")
        with self.sessions() as db:
            db.add_all([
                Student(id=1, name="Ana", instrument="Piano", level="Iniciante", status="ativo", enrolled_at=date.today()),
                Student(id=2, name="Bia", instrument="Canto", level="Iniciante", status="ativo", enrolled_at=date.today()),
                User(id=1, username="admin", display_name="Admin", role="admin", password_hash=hashed, is_active=True, must_change_password=False),
                User(id=2, username="professor", display_name="Professor", role="teacher", password_hash=hashed, is_active=True, must_change_password=False),
                User(id=3, username="outro", display_name="Outro", role="teacher", password_hash=hashed, is_active=True, must_change_password=False),
                User(id=4, username="aluna", display_name="Ana", role="student", student_id=1, password_hash=hashed, is_active=True, must_change_password=False),
            ])
            db.commit()

        def db_override():
            with self.sessions() as db:
                yield db

        app.dependency_overrides[get_db] = db_override
        self.clients = []
        self.admin = self.login("admin")
        self.teacher = self.login("professor")
        self.other = self.login("outro")
        self.student = self.login("aluna")

    def tearDown(self):
        for client in self.clients:
            client.close()
        app.dependency_overrides.clear()
        self.engine.dispose()
        if self.previous_upload_dir is None:
            os.environ.pop("RIMANDO_UPLOAD_DIR", None)
        else:
            os.environ["RIMANDO_UPLOAD_DIR"] = self.previous_upload_dir
        self.uploads.cleanup()

    def login(self, username):
        client = TestClient(app)
        self.clients.append(client)
        response = client.post("/api/v1/auth/login", json={"username": username, "password": "senha-de-teste-123"})
        self.assertEqual(response.status_code, 200, response.text)
        client.headers["X-CSRF-Token"] = client.cookies["rimando_csrf"]
        return client

    def post(self, client, path, payload, expected=200):
        response = client.post("/api/v1" + path, json=payload)
        self.assertEqual(response.status_code, expected, response.text)
        return response.json()

    def test_group_recurrence_conflicts_permissions_and_requests(self):
        self.post(self.admin, "/assignments", {"teacher_id": 2, "student_id": 1}, 201)
        self.post(self.admin, "/assignments", {"teacher_id": 2, "student_id": 2}, 201)
        self.assertEqual(len(self.teacher.get("/api/v1/students").json()), 2)
        self.assertEqual(self.other.get("/api/v1/students").json(), [])
        self.post(self.other, "/exercises", {"student_id": 1, "title": "Privado"}, 404)
        payload = {
            "teacher_id": 2, "student_ids": [1, 2], "lesson_date": "2030-01-07",
            "lesson_time": "10:00", "duration_minutes": 50, "room": "A", "repeat_until": "2030-01-21",
        }
        lessons = self.post(self.admin, "/lessons", payload, 201)
        self.assertEqual([item["lesson_date"] for item in lessons], ["2030-01-07", "2030-01-14", "2030-01-21"])
        lesson_id = lessons[0]["id"]
        self.post(self.admin, "/lessons", {**payload, "lesson_time": "10:30", "repeat_until": None}, 409)
        self.post(self.admin, "/lessons", {**payload, "lesson_time": "10:30", "teacher_id": 3, "repeat_until": None}, 422)
        self.post(self.admin, "/assignments", {"teacher_id": 3, "student_id": 1}, 201)
        self.post(self.admin, "/lessons", {**payload, "student_ids": [1], "teacher_id": 3, "lesson_time": "10:30", "repeat_until": None}, 409)

        url = "/api/v1/lessons?date_from=2030-01-01&date_to=2030-01-31"
        self.assertEqual(len(self.teacher.get(url).json()), 3)
        self.assertEqual(self.other.get(url).json(), [])
        student_lesson = self.student.get(url).json()[0]
        self.assertEqual(student_lesson["students"], [{"id": 1, "name": "Ana"}])
        self.post(self.other, f"/lessons/{lesson_id}/attendance", {"student_id": 1, "status": "presente"}, 404)
        self.post(self.teacher, f"/lessons/{lesson_id}/attendance", {"student_id": 1, "status": "presente"})
        self.post(self.teacher, f"/lessons/{lesson_id}/attendance", {"student_id": 1, "status": "ausente"})
        records = self.student.get("/api/v1/attendances").json()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["status"], "ausente")
        self.assertEqual(records[0]["lesson_id"], lesson_id)
        response = self.teacher.patch(f"/api/v1/attendances/{records[0]['id']}", json={"lesson_time": "12:00"})
        self.assertEqual(response.status_code, 409, response.text)

        response = self.teacher.patch(f"/api/v1/lessons/{lesson_id}", json={"notes": "Nota privada"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIsNone(self.student.get(url).json()[0]["notes"])
        request = self.post(self.student, "/lesson-requests", {"lesson_id": lesson_id, "kind": "reposicao", "reason": "Viagem"}, 201)
        self.post(self.student, "/lesson-requests", {"lesson_id": lesson_id, "kind": "ausencia", "reason": "Viagem"}, 409)
        self.post(self.other, f"/lesson-requests/{request['id']}/review", {"decision": "aprovada"}, 404)
        self.post(self.teacher, f"/lesson-requests/{request['id']}/review", {"decision": "aprovada"})
        self.assertEqual(self.student.get("/api/v1/lesson-requests").json()[0]["status"], "aprovada")
        self.post(self.admin, f"/lesson-requests/{request['id']}/review", {"decision": "recusada"}, 409)
        self.assertEqual(self.admin.delete("/api/v1/assignments/2/1").status_code, 409)

    def test_batch_payments_preserve_existing(self):
        payload = {"student_id": 1, "first_month": "2030-01-01", "last_month": "2030-03-01",
                   "due_day": 10, "amount": "150.00"}
        self.post(self.teacher, "/payments/batch", payload, 403)
        result = self.post(self.admin, "/payments/batch", payload, 201)
        self.assertEqual(result, {"created": 3, "skipped": 0})
        self.assertEqual(self.post(self.admin, "/payments/batch", payload, 201), {"created": 0, "skipped": 3})
        payments = self.student.get("/api/v1/payments").json()
        self.assertEqual([item["due_date"] for item in payments], ["2030-01-10", "2030-02-10", "2030-03-10"])
        self.post(self.admin, "/payments/batch", {**payload, "due_day": 29}, 422)
        self.post(self.admin, "/payments/batch", {**payload, "last_month": "2031-01-01"}, 422)

    def test_simulated_payment_notice_is_persisted_and_admin_only(self):
        self.post(self.admin, "/payments/batch", {
            "student_id": 1, "first_month": "2030-01-01", "last_month": "2030-01-01",
            "due_day": 10, "amount": "150.00",
        }, 201)
        payment_id = self.admin.get("/api/v1/payments").json()[0]["id"]
        payload = {"channel": "whatsapp", "recipient": "11999999999", "message": "  Olá, Ana!  "}
        self.post(self.teacher, f"/payments/{payment_id}/notices", payload, 403)
        self.assertEqual(self.student.get("/api/v1/payment-notices").status_code, 403)
        self.assertEqual(self.teacher.get("/api/v1/payment-notices").status_code, 403)
        self.post(self.admin, f"/payments/{payment_id}/notices", {**payload, "message": "  "}, 422)
        self.post(self.admin, f"/payments/{payment_id}/notices", {**payload, "channel": "sms"}, 422)
        self.post(self.admin, "/payments/9999/notices", payload, 404)
        csrf = self.admin.headers.pop("X-CSRF-Token")
        self.post(self.admin, f"/payments/{payment_id}/notices", payload, 403)
        self.admin.headers["X-CSRF-Token"] = csrf
        notice = self.post(self.admin, f"/payments/{payment_id}/notices", payload, 201)
        self.assertEqual(notice["status"], "simulado")
        self.assertEqual(notice["message"], "Olá, Ana!")
        history = self.admin.get("/api/v1/payment-notices").json()
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0]["id"], notice["id"])
        self.assertEqual(history[0]["recipient"], payload["recipient"])
        self.assertEqual(self.admin.patch(f"/api/v1/payments/{payment_id}", json={"status": "pago"}).status_code, 200)
        self.post(self.admin, f"/payments/{payment_id}/notices", payload, 409)

    def test_lessons_and_attendance_require_fifty_minutes(self):
        self.post(self.admin, "/assignments", {"teacher_id": 2, "student_id": 1}, 201)
        lesson = {"teacher_id": 2, "student_ids": [1], "lesson_date": "2030-01-07", "lesson_time": "10:00"}
        self.post(self.admin, "/lessons", {**lesson, "duration_minutes": 30}, 422)
        self.post(self.admin, "/lessons", {**lesson, "lesson_time": "23:11"}, 422)
        created = self.post(self.admin, "/lessons", lesson, 201)[0]
        self.assertEqual(created["duration_minutes"], 50)
        attendance = {"student_id": 1, "lesson_date": "2030-01-08", "lesson_time": "10:00", "status": "presente"}
        self.post(self.admin, "/attendances", {**attendance, "duration_minutes": 60}, 422)
        record = self.post(self.admin, "/attendances", attendance, 201)
        self.assertEqual(record["duration_minutes"], 50)
        for duration in (30, None):
            response = self.admin.patch(f"/api/v1/attendances/{record['id']}", json={"duration_minutes": duration})
            self.assertEqual(response.status_code, 422, response.text)
        response = self.admin.patch(f"/api/v1/attendances/{record['id']}", json={"status": "ausente"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["duration_minutes"], 50)

    def test_local_files_are_scoped_and_downloaded_as_attachments(self):
        self.post(self.admin, "/assignments", {"teacher_id": 2, "student_id": 1}, 201)
        response = self.student.post("/api/v1/student-files?student_id=1&filename=exercicio.pdf",
                                     content=b"conteudo", headers={"Content-Type": "application/octet-stream"})
        self.assertEqual(response.status_code, 201, response.text)
        file_id = response.json()["id"]
        response = self.teacher.get(f"/api/v1/student-files/{file_id}/download")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.content, b"conteudo")
        self.assertIn("attachment", response.headers["content-disposition"])
        self.assertEqual(self.other.get(f"/api/v1/student-files/{file_id}/download").status_code, 404)
        self.assertEqual(self.student.get("/api/v1/student-files?student_id=2").status_code, 404)
        self.assertEqual(self.student.post("/api/v1/student-files?student_id=1&filename=../malicioso.pdf", content=b"x").status_code, 422)
        self.assertEqual(self.student.post("/api/v1/student-files?student_id=1&filename=vazio.pdf", content=b"").status_code, 422)
        self.assertEqual(self.student.post("/api/v1/student-files?student_id=1&filename=grande.pdf", content=b"x" * (20 * 1024 * 1024 + 1)).status_code, 413)


class DurationMigrationTest(unittest.TestCase):
    def test_legacy_durations_are_normalized_only_after_conflicts_are_fixed(self):
        with tempfile.TemporaryDirectory() as directory:
            database_url = f"sqlite:///{Path(directory) / 'legacy.db'}"
            config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
            with patch.dict(os.environ, {"DATABASE_URL": database_url}):
                command.upgrade(config, "0008_attendance_lesson")
                engine = create_engine(database_url)
                sessions = sessionmaker(bind=engine)
                with sessions.begin() as db:
                    db.add(Student(id=1, name="Ana", instrument="Piano", level="Iniciante", status="ativo", enrolled_at=date.today()))
                    db.add(User(id=1, username="prof", display_name="Professor", role="teacher", password_hash="hash", is_active=True, must_change_password=False))
                    db.add_all([
                        Lesson(id=1, teacher_id=1, lesson_date=date(2030, 1, 1), lesson_time="10:00", duration_minutes=30, status="agendada"),
                        Lesson(id=2, teacher_id=1, lesson_date=date(2030, 1, 1), lesson_time="10:40", duration_minutes=30, status="agendada"),
                        Attendance(student_id=1, lesson_date=date(2030, 1, 1), lesson_time="10:00", status="presente", duration_minutes=30),
                    ])
                with self.assertRaisesRegex(RuntimeError, "conflito"):
                    command.upgrade(config, "head")
                with sessions.begin() as db:
                    self.assertEqual(db.get(Lesson, 1).duration_minutes, 30)
                    db.get(Lesson, 2).lesson_time = "23:11"
                with self.assertRaisesRegex(RuntimeError, "meia-noite"):
                    command.upgrade(config, "head")
                with sessions.begin() as db:
                    db.get(Lesson, 2).lesson_time = "11:00"
                command.upgrade(config, "head")
                with sessions() as db:
                    self.assertEqual([db.get(Lesson, item).duration_minutes for item in (1, 2)], [50, 50])
                    self.assertEqual(db.query(Attendance).one().duration_minutes, 50)
                engine.dispose()


if __name__ == "__main__":
    unittest.main()
