import { useState } from 'react';
import { BookOpenText, CalendarDays, GraduationCap, Wallet, X } from './icons';

function dateLabel(value) {
  return value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(`${value.slice(0, 10)}T12:00:00`)) : '—';
}

const attendanceLabels = { presente: 'Presente', ausente: 'Ausente', justificada: 'Justificada' };

export default function FichaAluno({ student, attendances, exercises, payments, canSeePayments, onClose }) {
  const [section, setSection] = useState('dados');
  const studentAttendances = attendances.filter((item) => item.studentId === student.id);
  const studentExercises = exercises.filter((item) => item.studentId === student.id);
  const studentPayments = payments.filter((item) => item.studentId === student.id);
  const sections = [
    { id: 'dados', label: 'Dados', icon: GraduationCap },
    { id: 'frequencia', label: `Frequência (${studentAttendances.length})`, icon: CalendarDays },
    { id: 'exercicios', label: `Exercícios (${studentExercises.length})`, icon: BookOpenText },
    ...(canSeePayments ? [{ id: 'pagamentos', label: `Mensalidades (${studentPayments.length})`, icon: Wallet }] : [])
  ];

  return <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="student-profile-title">
    <div className="modal-box max-w-3xl !p-0">
      <header className="flex items-start justify-between gap-4 border-b border-base-300 bg-base-200/50 p-5 sm:p-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><GraduationCap size={23} /></div>
          <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-primary">Ficha do aluno</p><h2 id="student-profile-title" className="break-words text-xl font-bold">{student.name}</h2><p className="text-sm text-base-content/65">{student.instrument} · {student.level}</p></div>
        </div>
        <button className="btn btn-ghost btn-sm btn-square shrink-0" aria-label="Fechar ficha" onClick={onClose}><X size={18} /></button>
      </header>
      <nav className="flex gap-1 overflow-x-auto border-b border-base-300 px-4" aria-label="Seções da ficha">
        {sections.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)} className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium ${section === id ? 'border-primary text-primary' : 'border-transparent text-base-content/65'}`}><Icon size={16} />{label}</button>)}
      </nav>
      <div className="p-5 sm:p-6">
        {section === 'dados' && <section><h3 className="mb-4 font-semibold">Informações da matrícula</h3><dl className="grid gap-4 sm:grid-cols-2">
          {[['Instrumento', student.instrument], ['Nível', student.level], ['Matrícula', dateLabel(student.enrolledAt)], ['Situação', student.status === 'ativo' ? 'Ativa' : 'Inativa'], ['Telefone', student.phone || 'Não informado'], ['E-mail', student.email || 'Não informado'], ['Responsável', student.guardianName || 'Não informado']].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg bg-base-200/70 p-3"><dt className="text-xs text-base-content/60">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value}</dd></div>)}
        </dl></section>}
        {section === 'frequencia' && <section><h3 className="mb-3 font-semibold">Histórico de frequência</h3>{studentAttendances.length ? <ul className="divide-y divide-base-200">{studentAttendances.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-3"><div><p className="text-sm font-medium">{dateLabel(item.lessonDate)} · {item.lessonTime}</p>{item.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-base-content/65">{item.notes}</p>}</div><span className="badge badge-outline">{attendanceLabels[item.status] || item.status}</span></li>)}</ul> : <Empty text="Nenhuma chamada registrada." />}</section>}
        {section === 'exercicios' && <section><h3 className="mb-3 font-semibold">Exercícios</h3>{studentExercises.length ? <ul className="divide-y divide-base-200">{studentExercises.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{item.title}</p>{item.teacherNotes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-base-content/65">{item.teacherNotes}</p>}</div><span className={`badge ${item.status === 'concluido' ? 'badge-success' : 'badge-outline'}`}>{item.status === 'concluido' ? 'Concluído' : 'Pendente'}</span></li>)}</ul> : <Empty text="Nenhum exercício registrado." />}</section>}
        {section === 'pagamentos' && canSeePayments && <section><h3 className="mb-3 font-semibold">Mensalidades</h3>{studentPayments.length ? <ul className="divide-y divide-base-200">{studentPayments.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="text-sm font-medium">{new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${item.referenceMonth.slice(0, 7)}-01T12:00:00`))}</p><p className="text-xs text-base-content/60">{item.paidAt ? 'Pagamento registrado' : `Vence em ${dateLabel(item.dueDate)}`}</p></div><div className="text-right"><p className="text-sm font-semibold">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.amount)}</p><span className={`badge badge-sm ${item.paidAt ? 'badge-success' : 'badge-outline'}`}>{item.paidAt ? 'Paga' : 'Em aberto'}</span></div></li>)}</ul> : <Empty text="Nenhuma mensalidade registrada." />}</section>}
      </div>
    </div>
  </div>;
}

function Empty({ text }) {
  return <p className="rounded-lg bg-base-200/60 p-4 text-sm text-base-content/60">{text}</p>;
}
