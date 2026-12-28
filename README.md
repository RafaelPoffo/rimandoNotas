# Rimando Notas

Sistema de gestão para uma escola de música: matrículas, frequência das aulas, mensalidades e exercícios. A interface usa React, JavaScript, Tailwind CSS, DaisyUI e ícones Iconify incluídos localmente; a API usa FastAPI, SQLAlchemy e Alembic. SQLite é o padrão para desenvolvimento, com PostgreSQL disponível via Docker Compose.

## Requisitos

- Node.js 20 ou superior
- Python 3.11 ou superior
- Docker Desktop (opcional, para PostgreSQL)

## Rodar no CMD

Na raiz do projeto, crie o ambiente Python, instale os pacotes e aplique as migrações:

```cmd
py -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.venv\Scripts\alembic.exe -c backend\alembic.ini upgrade head
.venv\Scripts\python.exe -m backend.app.bootstrap_admin
.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --reload
```

Em outro CMD, inicie o frontend:

```cmd
cd frontend
npm install
npm run dev
```

O comando `bootstrap_admin` solicita um nome de usuário (3 a 32 letras, números, ponto, hífen ou sublinhado), nome e senha para a primeira conta administrativa. A senha é digitada sem aparecer; não existe uma senha universal `adm/adm`. Inicie a API e o frontend, abra `http://localhost:5173` e entre com username e senha. A documentação interativa da API fica em `http://localhost:8000/docs`.

Na tela de login, **Novo aluno** envia uma solicitação com dados da matrícula, username e senha. A solicitação não cria uma sessão nem libera o acesso. A Administração analisa em **Solicitações**; ao aprovar, a matrícula e a conta são criadas, e o aluno pode entrar com as credenciais que escolheu. Solicitações recusadas não criam conta e podem ser reenviadas.

Professores e outros administradores são criados pela Administração em **Contas**, definindo username. A senha temporária aparece uma vez e deve ser entregue diretamente à pessoa; no primeiro acesso, ela precisa escolher uma senha pessoal. E-mail não é necessário para autenticar.

Para recuperar uma conta pelo computador que hospeda o banco, use o comando abaixo. A nova senha temporária aparece uma vez no terminal:

```cmd
.venv\Scripts\python.exe -m backend.app.bootstrap_admin --reset-username diretoria
```

## PostgreSQL local

Na raiz, inicie o banco e configure a URL na mesma janela CMD antes de executar a migração e a API:

```cmd
docker compose up -d db
set DATABASE_URL=postgresql+psycopg://ritmo:ritmo_local@localhost:5432/ocorrencias
.venv\Scripts\alembic.exe -c backend\alembic.ini upgrade head
.venv\Scripts\python.exe -m backend.app.bootstrap_admin
.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --reload
```

Para iniciar sem dados demonstrativos, use `set SEED_DEMO_DATA=false` antes de iniciar a API. A carga inicial só é inserida quando ainda não existem alunos.

## Módulos

- **Alunos:** matrícula, instrumento, nível, contato e responsável; inativação preserva o histórico.
- **Frequência:** chamada por aluno, data e horário; controla presença, ausência e justificativa.
- **Pagamentos:** mensalidades por referência, vencimento, valor e confirmação de recebimento.
- **Exercícios:** tarefas por aluno, orientação, prazo e progresso.
- **Acessos:** contas de administração, professores e alunos; sessões encerráveis e redefinição manual de senha temporária.
- **Solicitações de matrícula:** cadastro público de aluno com username e senha; a conta só é ativada após aprovação administrativa.
- **Agenda:** aulas individuais ou em grupo, avulsas ou repetidas semanalmente até uma data definida, sempre com duração de 50 minutos. A administração gerencia vínculos e horários em modais; conflitos de professor, aluno ou sala são recusados.
- **Pedidos de aula:** alunos enviam pedidos de ausência ou reposição; o professor responsável ou a administração podem analisá-los. A aprovação não agenda automaticamente uma reposição.
- **Materiais:** alunos e professores vinculados compartilham arquivos locais de até 20 MB cada. São aceitos PDF, PNG, JPEG, MP3, WAV, M4A, MP4 e WebM; arquivos são baixados como anexos.
- **Mensalidades por período:** a administração pode gerar até 12 meses de uma vez, com vencimento entre os dias 1 e 28. Meses já lançados não são substituídos. Avisos para WhatsApp ou e-mail podem ser editados e registrados como simulações na API local; o histórico mostra os últimos 50 registros. Nenhuma mensagem é enviada pelo sistema.

Após atualizar o código, faça backup do banco e aplique as migrações antes de iniciar a API. A migração `0009` altera para 50 minutos as durações de todas as aulas e chamadas existentes; as durações anteriores não são recuperadas pelo downgrade, apenas pelo backup. A migração é interrompida antes das alterações se um horário de aula não cancelada ultrapassar a meia-noite ou se a mudança criar conflito de professor, aluno ou sala: ajuste os horários indicados e tente novamente. Professores **precisam ser vinculados aos alunos** na tela Agenda para visualizar seus registros. As aulas antigas de frequência não são convertidas automaticamente em aulas agendadas. A repetição semanal gera aulas individuais até a data final, não uma série de duração indefinida.

Na **Agenda**, clique em Presente, Faltou ou Justificada ao lado do aluno para salvar a chamada imediatamente. Em **Frequência**, também é possível registrar uma chamada avulsa. Em **Exercícios**, conclua ou reabra uma atividade com um clique; na criação, a busca de exercícios anteriores reutiliza apenas o título e a orientação.

No painel inicial, os botões e cartões levam às funções disponíveis para cada perfil: professores podem passar exercícios e abrir a chamada; matrículas e mensalidades continuam disponíveis apenas para a administração. Use o botão de sol ou lua no cabeçalho para alternar entre os temas claro e escuro; a preferência fica salva no navegador.

Em **Pagamentos**, abra **Gerar mensalidades**, selecione o primeiro mês e a quantidade de meses. Em **Avisos de mensalidade**, selecione uma mensalidade não paga, informe o canal e destinatário, revise a mensagem e registre a simulação; o histórico é restrito à administração. Em **Materiais**, escolha o aluno (exceto no perfil de aluno), selecione o arquivo e clique em **Enviar arquivo**. O envio é real para a API local: os metadados são gravados no banco da aplicação e o arquivo é salvo na pasta local, sem serviço externo.

Os arquivos ficam por padrão em `backend\uploads`; `RIMANDO_UPLOAD_DIR` permite alterar a pasta. Faça backup do banco **e** dessa pasta juntos. Os arquivos não são verificados contra malware, e o armazenamento local, os controles de conflito e os rascunhos de mensagens são voltados ao uso local/demonstrativo; não há integração de cobrança, envio real de WhatsApp ou e-mail. A solução não está pronta para exposição pública sem controles adicionais de concorrência, proteção de arquivos, auditoria, retenção e privacidade.

As listas da API aceitam filtros e paginação. O banco impede chamadas duplicadas no mesmo horário e mais de uma mensalidade do aluno para o mesmo mês.

As senhas são armazenadas com Argon2id. O backend usa cookies de sessão `HttpOnly`, proteção CSRF e verifica a função do usuário nas rotas; contas de aluno só acessam seus próprios dados. Para produção sob HTTPS, defina `set ENVIRONMENT=production` antes de iniciar a API; isso ativa cookies `Secure`. Configure também limitação de tentativas de login e de inscrições públicas no proxy reverso, segredos fora do repositório, auditoria e regras de retenção.

## Testes da API

Com o ambiente virtual criado, instale os requisitos de teste e execute:

```cmd
.venv\Scripts\python.exe -m pip install -r backend\requirements-test.txt
set PYTHONPATH=backend
.venv\Scripts\python.exe -m unittest discover -s backend\tests -v
```
