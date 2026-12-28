import { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api';
import ModalHeader from './ModalHeader';
import { CalendarPlus, UsersRound } from './icons';

function localDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(`${value}T12:00:00`));
}

const requestKind = { ausencia: 'Ausência', reposicao: 'Reposição' };
const lessonStatus = { agendada: 'Agendada', concluida: 'Concluída', cancelada: 'Cancelada' };

export default function Agenda({ user, students, accounts, attendances, initialThrough, onChange, onAttendanceRecorded }) {
  const [from, setFrom] = useState(localDate(-7));
  const [to, setTo] = useState(initialThrough || localDate(30));
  const [lessons, setLessons] = useState([]);
  const [requests, setRequests] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [teacherId, setTeacherId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [requestLesson, setRequestLesson] = useState(null);
  const [editingNotes, setEditingNotes] = useState(null);
  const [savingAttendance, setSavingAttendance] = useState({});
  const [adminDialog, setAdminDialog] = useState('');
  const [modalError, setModalError] = useState('');
  const [assignmentTeacher, setAssignmentTeacher] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedLesson, setSelectedLesson] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const teachers = accounts.filter((account) => account.role === 'teacher' && account.is_active);
  const linkedStudents = students.filter((student) => student.status === 'ativo' && assignments.some(
    (assignment) => assignment.teacher_id === Number(teacherId) && assignment.student_id === student.id
  ));
  const teacherAccounts = accounts.filter((account) => account.role === 'teacher');
  const selectedTeacher = teacherAccounts.find((teacher) => teacher.id === Number(assignmentTeacher));
  const matchingStudents = students.filter((student) => student.name.toLocaleLowerCase('pt-BR').includes(studentSearch.toLocaleLowerCase('pt-BR')));
  const isLinked = (student) => assignments.some((assignment) => assignment.teacher_id === Number(assignmentTeacher) && assignment.student_id === student.id);
  const availableStudents = matchingStudents.filter((student) => student.status === 'ativo' && !isLinked(student));
  const assignedStudents = matchingStudents.filter(isLinked);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [lessonRows, requestRows, assignmentRows] = await Promise.all([
        api.lessons(from, to), api.lessonRequests(), user.role === 'admin' ? api.assignments() : Promise.resolve([])
      ]);
      setLessons(lessonRows);
      setRequests(requestRows);
      setAssignments(assignmentRows);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setLoading(false);
    }
  }, [from, to, user.role]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function run(action, success) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      const refreshed = await refresh();
      try {
        await onChange();
        if (refreshed) setMessage(success);
      } catch (err) {
        setError(`Operação concluída, mas não foi possível atualizar o painel: ${err.message}`);
      }
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changeAssignment(student, add) {
    setBusy(true);
    setModalError('');
    try {
      if (add) {
        const assignment = await api.createAssignment({ teacher_id: Number(assignmentTeacher), student_id: student.id });
        setAssignments((current) => [...current, assignment]);
      } else {
        await api.deleteAssignment(Number(assignmentTeacher), student.id);
        setAssignments((current) => current.filter((item) => item.teacher_id !== Number(assignmentTeacher) || item.student_id !== student.id));
      }
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function createLesson(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const studentIds = data.getAll('student_ids').map(Number);
    if (!studentIds.length) {
      setModalError('Selecione pelo menos um aluno.');
      return;
    }
    const payload = {
      teacher_id: Number(data.get('teacher_id')), student_ids: studentIds,
      lesson_date: data.get('lesson_date'), lesson_time: data.get('lesson_time'),
      duration_minutes: 50, room: data.get('room').trim() || null,
      repeat_until: data.get('repeat_until') || null
    };
    setBusy(true);
    setModalError('');
    try {
      await api.createLessons(payload);
      setAdminDialog('');
      setTeacherId('');
      const refreshed = await refresh();
      try {
        await onChange();
        if (refreshed) setMessage('Aula ou sequência agendada.');
      } catch (err) {
        setError(`Aula agendada, mas não foi possível atualizar o painel: ${err.message}`);
      }
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (await run(() => api.createLessonRequest({
      lesson_id: requestLesson.id, kind: data.get('kind'), reason: data.get('reason').trim()
    }), 'Pedido enviado para análise.')) setRequestLesson(null);
  }

  async function saveNotes(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (await run(() => api.updateLesson(editingNotes.id, { notes: data.get('notes').trim() || null }), 'Anotação salva.')) setEditingNotes(null);
  }

  async function markAttendance(lesson, student, status) {
    const key = `${lesson.id}-${student.id}`;
    setSavingAttendance((current) => ({ ...current, [key]: true }));
    setError('');
    setMessage('');
    try {
      const result = await api.recordLessonAttendance(lesson.id, { student_id: student.id, status });
      onAttendanceRecorded(lesson, student, result);
      setMessage(`Chamada de ${student.name} registrada.`);
    } catch (err) {
      setError(`Não foi possível registrar a chamada de ${student.name}: ${err.message}`);
    } finally {
      setSavingAttendance((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  return <div className="space-y-5">
    {error && <div role="alert" className="alert alert-error">{error}</div>}
    {message && <div role="status" className="alert alert-success">{message}</div>}
    {user.role === 'admin' && <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-primary" onClick={() => { setModalError(''); setAdminDialog('schedule'); }}><CalendarPlus size={17} /> Agendar aula</button>
      <button type="button" className="btn btn-outline" onClick={() => { setModalError(''); setAdminDialog('assignments'); }}><UsersRound size={17} /> Vincular alunos</button>
    </div>}
    {adminDialog === 'assignments' && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="assignments-title"><div className="modal-box max-w-4xl">
      <ModalHeader id="assignments-title" title="Vínculos de professores" description="Escolha um professor e mova os alunos entre as tabelas. As alterações são salvas imediatamente." disabled={busy} onClose={() => setAdminDialog('')} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Professor<select className="select select-bordered w-full" value={assignmentTeacher} disabled={busy} onChange={(event) => { setAssignmentTeacher(event.target.value); setModalError(''); }}><option value="">Selecione</option>{teacherAccounts.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.display_name}{teacher.is_active ? '' : ' (inativo)'}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Buscar aluno<input className="input input-bordered w-full" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Nome do aluno" /></label>
      </div>
      {modalError && <p className="alert alert-error mt-4 text-sm" role="alert">{modalError}</p>}
      {!assignmentTeacher ? <p className="py-6 text-sm text-base-content/60">Selecione um professor para gerenciar seus alunos.</p> : <div className="mt-4 grid gap-4 md:grid-cols-2">
        {[[availableStudents, 'Alunos disponíveis', true], [assignedStudents, 'Alunos vinculados', false]].map(([items, title, add]) => <section key={title} className="min-w-0 rounded-lg border border-base-300">
          <h3 className="border-b border-base-300 p-3 font-semibold">{title} ({items.length})</h3>
          <div className="max-h-72 overflow-auto"><table className="table table-sm"><thead><tr><th>Aluno</th><th><span className="sr-only">Ação</span></th></tr></thead><tbody>
            {items.map((student) => <tr key={student.id}><td>{student.name}{student.status !== 'ativo' && ' (inativo)'}</td><td className="text-right"><button type="button" className={`btn btn-xs ${add ? 'btn-primary' : 'btn-outline'}`} disabled={busy || (add && !selectedTeacher?.is_active)} onClick={() => void changeAssignment(student, add)} aria-label={`${add ? 'Vincular' : 'Remover vínculo de'} ${student.name}`}>{add ? 'Vincular →' : '← Remover'}</button></td></tr>)}
            {!items.length && <tr><td colSpan="2" className="py-4 text-base-content/60">Nenhum aluno nesta tabela.</td></tr>}
          </tbody></table></div>
        </section>)}
        {!selectedTeacher?.is_active && <p className="text-sm text-base-content/65 md:col-span-2">Professores inativos não podem receber novos vínculos.</p>}
      </div>}
      <div className="modal-action"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setAdminDialog('')}>Fechar</button></div>
    </div></div>}
    {adminDialog === 'schedule' && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="schedule-title"><div className="modal-box max-w-2xl">
      <ModalHeader id="schedule-title" title="Agendar aula" description="Escolha os alunos para uma aula individual ou em grupo." disabled={busy} onClose={() => { setAdminDialog(''); setTeacherId(''); }} />
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={createLesson}>
        <label className="grid gap-1 text-sm">Professor<select name="teacher_id" className="select select-bordered w-full" value={teacherId} onChange={(event) => setTeacherId(event.target.value)} required><option value="">Selecione</option>{teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.display_name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Data<input name="lesson_date" type="date" defaultValue={localDate()} className="input input-bordered w-full" required /></label>
        <label className="grid gap-1 text-sm">Horário<input name="lesson_time" type="time" className="input input-bordered w-full" required /></label>
        <label className="grid gap-1 text-sm">Sala (opcional)<input name="room" maxLength="100" className="input input-bordered w-full" /></label>
        <label className="grid gap-1 text-sm">Repetir semanalmente até (opcional)<input name="repeat_until" type="date" className="input input-bordered w-full" /></label>
        <div className="grid gap-1 text-sm">Duração<div className="flex min-h-10 items-center rounded-lg border border-base-300 bg-base-200 px-3 font-medium">50 minutos</div></div>
        <fieldset className="rounded-lg border border-base-300 p-3 sm:col-span-2"><legend className="px-1 text-sm font-medium">Alunos vinculados</legend><div className="flex flex-wrap gap-3">{linkedStudents.length ? linkedStudents.map((student) => <label key={student.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="checkbox checkbox-sm" name="student_ids" value={student.id} />{student.name}</label>) : <span className="text-sm text-base-content/60">Selecione um professor com alunos vinculados.</span>}</div></fieldset>
        {modalError && <p className="alert alert-error text-sm sm:col-span-2" role="alert">{modalError}</p>}
        <div className="modal-action sm:col-span-2"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setAdminDialog(''); setTeacherId(''); }}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Agendando...' : 'Agendar'}</button></div>
      </form>
    </div></div>}
    <section className="card border border-base-300 bg-base-100"><div className="card-body p-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="card-title">Agenda</h2><p className="text-sm text-base-content/65">Aulas agendadas, concluídas e canceladas.</p></div><div className="flex flex-wrap gap-2"><label className="grid gap-1 text-xs">De<input aria-label="Data inicial" className="input input-bordered input-sm" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label className="grid gap-1 text-xs">Até<input aria-label="Data final" className="input input-bordered input-sm" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label></div></div>
      {loading ? <p>Carregando agenda...</p> : !lessons.length ? <p className="py-5 text-sm text-base-content/60">Nenhuma aula neste período.</p> : <div className="divide-y divide-base-200">{lessons.map((lesson) => <article key={lesson.id} className="space-y-3 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{formatDate(lesson.lesson_date)} às {lesson.lesson_time} · {lesson.duration_minutes} min</h3><p className="text-sm text-base-content/65">{lesson.teacher_name}{lesson.room ? ` · Sala ${lesson.room}` : ''} · {lesson.students.map((student) => student.name).join(', ')}</p></div><span className="badge badge-outline">{lessonStatus[lesson.status]}</span></div>
        {user.role !== 'student' && lesson.status !== 'cancelada' && <div className="space-y-2">{lesson.students.map((student) => {
          const record = attendances.find((item) => item.studentId === student.id && (
            item.lesson_id === lesson.id || (item.lesson_id == null && item.lessonDate === lesson.lesson_date && item.lessonTime === lesson.lesson_time)
          ));
          const saving = !!savingAttendance[`${lesson.id}-${student.id}`];
          return <div key={student.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-base-200/60 p-3"><div className="min-w-0"><p className="text-sm font-medium">{student.name}</p><p className="text-xs text-base-content/60">{saving ? 'Salvando...' : record ? `Chamada: ${{ presente: 'presente', ausente: 'ausente', justificada: 'justificada' }[record.status]}` : 'Chamada não realizada'}</p></div><div className="flex flex-wrap gap-1" role="group" aria-label={`Chamada de ${student.name}`}>{[['presente', 'Presente'], ['ausente', 'Faltou'], ['justificada', 'Justificada']].map(([value, label]) => <button key={value} type="button" className={`btn btn-xs sm:btn-sm ${record?.status === value ? 'btn-primary' : 'btn-outline'}`} aria-pressed={record?.status === value} disabled={saving || busy || record?.status === value} onClick={() => void markAttendance(lesson, student, value)}>{label}</button>)}</div></div>;
        })}</div>}
        <div className="flex flex-wrap gap-2"><button className="btn btn-outline btn-sm" onClick={() => { setError(''); setConfirmCancel(false); setSelectedLesson(lesson); }}>Detalhes da aula</button>{user.role === 'student' && lesson.status === 'agendada' && <button className="btn btn-outline btn-sm" onClick={() => { setError(''); setRequestLesson(lesson); }}>Solicitar ausência ou reposição</button>}
        </div>
      </article>)}</div>}
    </div></section>
    {selectedLesson && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="lesson-details-title"><div className="modal-box">
      <ModalHeader id="lesson-details-title" title="Detalhes da aula" disabled={busy} onClose={() => setSelectedLesson(null)} />
      <div className="mt-4 space-y-2 text-sm"><p><strong>Quando:</strong> {formatDate(selectedLesson.lesson_date)} às {selectedLesson.lesson_time} · {selectedLesson.duration_minutes} minutos</p><p><strong>Professor:</strong> {selectedLesson.teacher_name}</p><p><strong>Alunos:</strong> {selectedLesson.students.map((student) => student.name).join(', ')}</p><p><strong>Sala:</strong> {selectedLesson.room || 'Não informada'}</p><p><strong>Situação:</strong> {lessonStatus[selectedLesson.status]}</p>{user.role !== 'student' && <p><strong>Anotação pedagógica:</strong> {selectedLesson.notes || 'Nenhuma anotação.'}</p>}</div>
      {error && <p className="alert alert-error mt-4 text-sm" role="alert">{error}</p>}
      {confirmCancel && <div className="mt-4 rounded-lg bg-base-200 p-3 text-sm">Cancelar esta aula? Esta ação não pode ser desfeita.<div className="mt-2 flex gap-2"><button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirmCancel(false)}>Voltar</button><button className="btn btn-error btn-sm" disabled={busy} onClick={async () => { if (await run(() => api.updateLesson(selectedLesson.id, { status: 'cancelada' }), 'Aula cancelada.')) setSelectedLesson(null); }}>Confirmar cancelamento</button></div></div>}
      <div className="modal-action flex-wrap"><button className="btn btn-ghost" disabled={busy} onClick={() => setSelectedLesson(null)}>Fechar</button>
        {user.role !== 'student' && <button className="btn btn-outline" disabled={busy} onClick={() => { setError(''); setEditingNotes(selectedLesson); setSelectedLesson(null); }}>Anotação pedagógica</button>}
        {user.role !== 'student' && selectedLesson.status === 'agendada' && <><button className="btn btn-outline" disabled={busy} onClick={async () => { if (await run(() => api.updateLesson(selectedLesson.id, { status: 'concluida' }), 'Aula concluída.')) setSelectedLesson(null); }}>Concluir</button><button className="btn btn-error btn-outline" disabled={busy || confirmCancel} onClick={() => setConfirmCancel(true)}>Cancelar aula</button></>}
      </div>
    </div></div>}
    <section className="card border border-base-300 bg-base-100"><div className="card-body p-5"><h2 className="card-title">Pedidos de ausência e reposição</h2><p className="text-sm text-base-content/65">A aprovação registra a decisão; uma reposição precisa ser agendada separadamente.</p>
      {!requests.length ? <p className="py-4 text-sm text-base-content/60">Nenhum pedido registrado.</p> : <div className="divide-y divide-base-200">{requests.map((item) => <article key={item.id} className="flex flex-wrap justify-between gap-3 py-3"><div><p className="font-medium">{requestKind[item.kind]} · {item.student_name} · {formatDate(item.lesson_date)} às {item.lesson_time}</p><p className="text-sm">{item.reason}</p><p className="text-xs text-base-content/60">Situação: {item.status}{item.review_note ? ` · ${item.review_note}` : ''}</p></div>{user.role !== 'student' && item.status === 'pendente' && <div className="flex gap-2"><button className="btn btn-success btn-sm" disabled={busy} onClick={() => void run(() => api.reviewLessonRequest(item.id, { decision: 'aprovada' }), 'Pedido aprovado.')}>Aprovar</button><button className="btn btn-error btn-outline btn-sm" disabled={busy} onClick={() => void run(() => api.reviewLessonRequest(item.id, { decision: 'recusada' }), 'Pedido recusado.')}>Recusar</button></div>}</article>)}</div>}
    </div></section>
    {requestLesson && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="request-title"><div className="modal-box"><ModalHeader id="request-title" title={`Pedido para ${formatDate(requestLesson.lesson_date)}`} description="Informe o tipo de pedido e o motivo para análise." disabled={busy} onClose={() => setRequestLesson(null)} /><form onSubmit={sendRequest}><label className="grid gap-1 text-sm">Tipo<select name="kind" className="select select-bordered"><option value="ausencia">Ausência</option><option value="reposicao">Reposição</option></select></label><label className="grid gap-1 text-sm">Motivo<textarea name="reason" className="textarea textarea-bordered" maxLength="1000" rows="3" required /></label>{error && <p className="alert alert-error text-sm" role="alert">{error}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setRequestLesson(null)}>Cancelar</button><button disabled={busy} className="btn btn-primary">Enviar pedido</button></div></form></div></div>}
    {editingNotes && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="notes-title"><div className="modal-box"><ModalHeader id="notes-title" title="Anotação pedagógica privada" description="Registre a evolução e os pontos para a próxima aula." disabled={busy} onClose={() => setEditingNotes(null)} /><form onSubmit={saveNotes}><label className="grid gap-1 text-sm">Anotações<textarea name="notes" className="textarea textarea-bordered" rows="4" maxLength="5000" defaultValue={editingNotes.notes || ''} /></label>{error && <p className="alert alert-error text-sm" role="alert">{error}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setEditingNotes(null)}>Cancelar</button><button disabled={busy} className="btn btn-primary">Salvar</button></div></form></div></div>}
  </div>;
}
