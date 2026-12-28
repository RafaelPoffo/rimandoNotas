import argparse
from getpass import getpass
import re
import secrets
import sys
from datetime import datetime, timezone

from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from .database import SessionLocal
from .models import AuthSession, User

USERNAME_PATTERN = re.compile(r"^[a-zA-Z0-9._-]{3,32}$")


def normalize_username(value: str) -> str:
    username = value.strip().lower()
    if not USERNAME_PATTERN.fullmatch(username):
        raise ValueError("Use de 3 a 32 caracteres: letras, números, ponto, hífen ou sublinhado.")
    return username


def main() -> int:
    parser = argparse.ArgumentParser(description="Cria ou recupera uma conta local da escola.")
    parser.add_argument("--reset-username", help="gera uma senha temporária para o nome de usuário informado")
    args = parser.parse_args()

    with SessionLocal() as db:
        if args.reset_username:
            try:
                username = normalize_username(args.reset_username)
            except ValueError as error:
                print(error)
                return 2
            account = db.scalar(select(User).where(User.username == username))
            if not account:
                print("Conta não encontrada.")
                return 1
            temporary_password = secrets.token_urlsafe(12)
            account.password_hash = PasswordHash.recommended().hash(temporary_password)
            account.is_active = True
            account.must_change_password = True
            now = datetime.now(timezone.utc)
            sessions = db.scalars(select(AuthSession).where(AuthSession.user_id == account.id, AuthSession.revoked_at.is_(None))).all()
            for auth_session in sessions:
                auth_session.revoked_at = now
            db.commit()
            print(f"Senha temporária para {account.username}: {temporary_password}")
            print("Entregue-a diretamente ao usuário; será necessário trocá-la no próximo acesso.")
            return 0

        if db.scalar(select(User.id).where(User.role == "admin").limit(1)):
            print("Já existe uma conta administrativa.")
            return 1

        try:
            username = normalize_username(input("Nome de usuário do administrador: "))
        except ValueError as error:
            print(error)
            return 2
        display_name = input("Nome do administrador: ").strip()
        if not display_name:
            print("O nome é obrigatório.")
            return 2

        first_password = getpass("Senha inicial (mínimo 12 caracteres): ")
        if len(first_password) < 12:
            print("A senha precisa ter pelo menos 12 caracteres.")
            return 2
        if first_password != getpass("Confirme a senha: "):
            print("As senhas não conferem.")
            return 2

        account = User(
            username=username,
            display_name=display_name,
            password_hash=PasswordHash.recommended().hash(first_password),
            role="admin",
            is_active=True,
            must_change_password=False,
        )
        db.add(account)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            print("Já existe uma conta com este nome de usuário.")
            return 1

    print("Conta administrativa criada.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
