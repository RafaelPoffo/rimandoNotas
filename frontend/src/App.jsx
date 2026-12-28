import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, BookOpenText, CalendarDays, Check, CheckCheck, CircleDollarSign, ClipboardCheck, FolderOpen, GraduationCap,
  Copy, KeyRound, LayoutDashboard, LogOut, Moon, Music2, Pencil, Plus, RefreshCw, Search, Sun,
  ShieldCheck, Trash2, UserPlus, Wallet, X
} from './icons';
import { api } from './lib/api';
import Agenda from './Agenda';
import Financeiro from './Financeiro';
import Materiais from './Materiais';
import FichaAluno from './FichaAluno';

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const dateAfter = (days) => {
  const value = new Date();
  value.setDate(value.getDate() + days);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
};
const monthNow = () => today().slice(0, 7);
const monthStart = (month) => `${month}-01`;
const toMonthInput = (value) => value?.slice(0, 7) || monthNow();
const dateLabel = (value) => value ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00`)) : 'Sem data';
const monthLabel = (value) => value ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${value.slice(0, 7)}-01T12:00:00`)) : '';
const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));
const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

const navigation = [
  { id: 'inicio', label: 'Painel', icon: LayoutDashboard },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays },
  { id: 'alunos', label: 'Alunos', icon: GraduationCap },
  { id: 'frequencia', label: 'Frequência', icon: ClipboardCheck },
  { id: 'pagamentos', label: 'Pagamentos', icon: Wallet },
  { id: 'exercicios', label: 'Exercícios', icon: BookOpenText },
  { id: 'materiais', label: 'Materiais', icon: FolderOpen },
  { id: 'acessos', label: 'Contas', icon: ShieldCheck },
  { id: 'solicitacoes', label: 'Solicitações', icon: ClipboardCheck }
];
const profileNavigation = {
  administracao: navigation,
  professor: navigation.filter(({ id }) => !['pagamentos', 'acessos', 'solicitacoes'].includes(id)),
  aluno: [
    { id: 'inicio', label: 'Meu painel', icon: LayoutDashboard },
    { id: 'agenda', label: 'Minha agenda', icon: CalendarDays },
    { id: 'frequencia', label: 'Minha frequência', icon: ClipboardCheck },
    { id: 'pagamentos', label: 'Mensalidades', icon: Wallet },
    { id: 'exercicios', label: 'Meus exercícios', icon: BookOpenText },
    { id: 'materiais', label: 'Materiais', icon: FolderOpen }
  ]
};
const sectorDescriptions = {
  agenda: 'Consulte aulas e horários.',
  alunos: 'Acompanhe os alunos.',
  frequencia: 'Consulte as chamadas.',
  pagamentos: 'Acompanhe as mensalidades.',
  exercicios: 'Acompanhe a prática.',
  materiais: 'Acesse arquivos e gravações.',
  acessos: 'Gerencie os acessos.',
  solicitacoes: 'Analise novas matrículas.'
};
const instrumentOptions = ['Piano', 'Violão', 'Guitarra', 'Canto', 'Bateria', 'Violino', 'Flauta', 'Saxofone', 'Outro'];
const levels = ['Iniciante', 'Intermediário', 'Avançado'];
const attendanceLabels = { presente: 'Presente', ausente: 'Ausente', justificada: 'Justificada' };
const exerciseLabels = { pendente: 'Pendente', concluido: 'Concluído' };

function normalizeStudent(row) {
  return { ...row, guardianName: row.guardianName ?? row.guardian_name ?? '', enrolledAt: row.enrolledAt ?? row.enrolled_at };
}
function normalizeAttendance(row) {
  return { ...row, studentId: row.studentId ?? row.student_id, studentName: row.studentName ?? row.student_name, lessonDate: row.lessonDate ?? row.lesson_date, lessonTime: row.lessonTime ?? row.lesson_time, durationMinutes: row.durationMinutes ?? row.duration_minutes };
}
function normalizePayment(row) {
  return { ...row, studentId: row.studentId ?? row.student_id, studentName: row.studentName ?? row.student_name, referenceMonth: row.referenceMonth ?? row.reference_month, dueDate: row.dueDate ?? row.due_date, paidAt: row.paidAt ?? row.paid_at, amount: Number(row.amount) };
}
function normalizeExercise(row) {
  return { ...row, studentId: row.studentId ?? row.student_id, studentName: row.studentName ?? row.student_name, dueDate: row.dueDate ?? row.due_date, teacherNotes: row.teacherNotes ?? row.teacher_notes ?? '' };
}
function paymentStatus(payment) {
  if (payment.paidAt || payment.status === 'pago') return 'pago';
  return payment.dueDate < today() ? 'atrasado' : 'pendente';
}
function statusBadge(status) {
  const classes = {
    presente: 'badge-success', ausente: 'badge-error', justificada: 'badge-warning',
    pago: 'badge-success', pendente: 'badge-info', atrasado: 'badge-error',
    em_andamento: 'badge-warning', concluido: 'badge-success'
  };
  return `badge ${classes[status] || 'badge-ghost'} badge-sm`;
}

function App() {
  const [students, setStudents] = useState([]);
  const [attendances, setAttendances] = useState([]);
  const [payments, setPayments] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [applications, setApplications] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [applicationsLoading, setApplicationsLoading] = useState(false);
  const [applicationsError, setApplicationsError] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState(null);
  const [accountRole, setAccountRole] = useState('teacher');
  const [activeView, setActiveView] = useState('inicio');
  const [profileRole, setProfileRole] = useState('administracao');
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentToDeactivate, setStudentToDeactivate] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivationError, setDeactivationError] = useState('');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState(monthNow());
  const [statusFilter, setStatusFilter] = useState('todos');
  const [exercisePage, setExercisePage] = useState(1);
  const [updatingExercises, setUpdatingExercises] = useState({});
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState('');
  const [formError, setFormError] = useState('');
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [themeError, setThemeError] = useState('');

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try {
      localStorage.setItem('rimando-theme', next);
      setThemeError('');
    } catch (error) {
      console.warn('Não foi possível salvar a preferência de tema.', error);
      setThemeError('Não foi possível salvar o tema para a próxima visita.');
    }
  }

  useEffect(() => {
    function syncTheme(event) {
      if (event.key === 'rimando-theme' && (event.newValue === 'light' || event.newValue === 'dark')) {
        document.documentElement.dataset.theme = event.newValue;
        setTheme(event.newValue);
      }
    }
    window.addEventListener('storage', syncTheme);
    return () => window.removeEventListener('storage', syncTheme);
  }, []);

  const refreshApplications = useCallback(async () => {
    setApplicationsLoading(true);
    setApplicationsError('');
    try {
      setApplications(await api.studentApplications());
    } catch (error) {
      setApplicationsError(error.message);
    } finally {
      setApplicationsLoading(false);
    }
  }, []);

  async function loadSchoolData(user) {
    setLoading(true);
    setDataError('');
    try {
      const [studentRows, attendanceRows, paymentRows, exerciseRows, accountRows, applicationRows, lessonRows] = await Promise.all([
        api.students(),
        api.attendances(),
        user.role === 'teacher' ? Promise.resolve([]) : api.payments(),
        api.exercises(),
        user.role === 'admin' ? api.accounts() : Promise.resolve([]),
        user.role === 'admin' ? api.studentApplications() : Promise.resolve([]),
        api.lessons(today(), dateAfter(90))
      ]);
      setStudents(studentRows.map(normalizeStudent));
      setAttendances(attendanceRows.map(normalizeAttendance));
      setPayments(paymentRows.map(normalizePayment));
      setExercises(exerciseRows.map(normalizeExercise));
      setAccounts(accountRows);
      setApplications(applicationRows);
      setLessons(lessonRows);
    } catch (error) {
      setDataError(`Não foi possível carregar os dados: ${error.message}`);
      throw error;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;
    const handleExpiredSession = () => {
      setCurrentUser(null);
      setStudents([]);
      setAttendances([]);
      setPayments([]);
      setExercises([]);
      setAccounts([]);
      setApplications([]);
      setLessons([]);
      setAuthError('Sua sessão expirou. Entre novamente.');
    };
    window.addEventListener('rimando:auth-expired', handleExpiredSession);

    async function restoreSession() {
      try {
        const user = await api.me();
        if (!mounted) return;
        setCurrentUser(user);
        setProfileRole(user.role === 'admin' ? 'administracao' : user.role === 'teacher' ? 'professor' : 'aluno');
        if (!user.must_change_password) await loadSchoolData(user);
      } catch (error) {
        if (error.status !== 401 && mounted) setAuthError('Não foi possível conectar à API. Verifique se o servidor está ativo.');
      } finally {
        if (mounted) setAuthLoading(false);
      }
    }
    restoreSession();
    return () => {
      mounted = false;
      window.removeEventListener('rimando:auth-expired', handleExpiredSession);
    };
  }, []);

  useEffect(() => {
    if (currentUser?.role !== 'admin' || activeView !== 'solicitacoes') return undefined;
    void refreshApplications();
    window.addEventListener('focus', refreshApplications);
    return () => window.removeEventListener('focus', refreshApplications);
  }, [activeView, currentUser?.role, refreshApplications]);

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(''), 3000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const activeStudents = students.filter((student) => student.status !== 'inativo');
  const profileStudent = activeStudents.find((student) => String(student.id) === String(currentUser?.student_id));
  const scopedAttendances = profileRole === 'aluno' ? attendances.filter((item) => String(item.studentId) === String(profileStudent?.id)) : attendances;
  const scopedPayments = profileRole === 'aluno' ? payments.filter((item) => String(item.studentId) === String(profileStudent?.id)) : payments;
  const scopedExercises = profileRole === 'aluno' ? exercises.filter((item) => String(item.studentId) === String(profileStudent?.id)) : exercises;
  const visibleStudents = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR');
    return activeStudents.filter((student) => `${student.name} ${student.instrument} ${student.level}`.toLocaleLowerCase('pt-BR').includes(query));
  }, [activeStudents, search]);
  const visibleAttendances = useMemo(() => scopedAttendances.filter((item) => {
    const matchesMonth = !monthFilter || item.lessonDate?.startsWith(monthFilter);
    const matchesStatus = statusFilter === 'todos' || item.status === statusFilter;
    const matchesSearch = !search || `${item.studentName} ${item.notes || ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'));
    return matchesMonth && matchesStatus && matchesSearch;
  }), [scopedAttendances, monthFilter, statusFilter, search]);
  const visiblePayments = useMemo(() => scopedPayments.filter((item) => {
    const matchesMonth = !monthFilter || item.referenceMonth?.startsWith(monthFilter);
    const matchesStatus = statusFilter === 'todos' || paymentStatus(item) === statusFilter;
    const matchesSearch = !search || item.studentName.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'));
    return matchesMonth && matchesStatus && matchesSearch;
  }), [scopedPayments, monthFilter, statusFilter, search]);
  const visibleExercises = useMemo(() => scopedExercises.filter((item) => {
    const matchesStatus = statusFilter === 'todos' || (statusFilter === 'pendente' ? item.status !== 'concluido' : item.status === statusFilter);
    const matchesSearch = !search || `${item.studentName} ${item.title} ${item.description || ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'));
    return matchesStatus && matchesSearch;
  }), [scopedExercises, statusFilter, search]);
  const exercisePageCount = Math.max(1, Math.ceil(visibleExercises.length / 10));
  const currentExercisePage = Math.min(exercisePage, exercisePageCount);
  const pageExercises = visibleExercises.slice((currentExercisePage - 1) * 10, currentExercisePage * 10);

  const overduePayments = scopedPayments.filter((item) => paymentStatus(item) === 'atrasado');
  const nextLesson = lessons.find((item) => item.status === 'agendada' && new Date(`${item.lesson_date}T${item.lesson_time}:00`) >= new Date());
  const withoutUpcomingLesson = activeStudents.filter((student) => !lessons.some((lesson) =>
    lesson.status === 'agendada' && new Date(`${lesson.lesson_date}T${lesson.lesson_time}:00`) >= new Date()
    && lesson.students.some((participant) => participant.id === student.id)
  ));
  const repeatedAbsences = activeStudents.filter((student) => {
    const records = attendances.filter((item) => item.studentId === student.id)
      .sort((a, b) => `${b.lessonDate}T${b.lessonTime}`.localeCompare(`${a.lessonDate}T${a.lessonTime}`));
    return records.length >= 2 && records.slice(0, 2).every((item) => item.status === 'ausente');
  });

  function openDialog(type, record = null) {
    setFormError('');
    if (type === 'account') setAccountRole('teacher');
    setDialog({ type, record });
  }
  function navigate(id) {
    setActiveView(id);
    setSearch('');
    setStatusFilter('todos');
  }
  function showMessage(message) { setToast(message); }

  async function handleLogin(credentials) {
    setAuthError('');
    try {
      const user = await api.login(credentials);
      setCurrentUser(user);
      setProfileRole(user.role === 'admin' ? 'administracao' : user.role === 'teacher' ? 'professor' : 'aluno');
      if (!user.must_change_password) await loadSchoolData(user);
      return true;
    } catch (error) {
      setAuthError(error.message);
      return false;
    }
  }

  async function submitStudentApplication(payload) {
    try {
      return { ok: true, result: await api.submitStudentApplication(payload) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  async function handleLogout() {
    try { await api.logout(); } catch { /* A sessão pode já ter expirado. */ }
    setCurrentUser(null);
    setStudents([]);
    setAttendances([]);
    setPayments([]);
    setExercises([]);
    setAccounts([]);
    setApplications([]);
    setLessons([]);
    setDataError('');
    setSelectedStudent(null);
    setActiveView('inicio');
    setAuthError('');
  }

  async function savePassword(payload) {
    setAuthError('');
    try {
      const user = await api.changePassword(payload);
      setCurrentUser(user);
      await loadSchoolData(user);
      return true;
    } catch (error) {
      setAuthError(error.message);
      return false;
    }
  }

  async function updateOwnPassword(event) {
    event.preventDefault();
    setFormError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (form.new_password !== form.confirm_password) {
      setFormError('As senhas não conferem.');
      return;
    }
    try {
      const user = await api.changePassword({ current_password: form.current_password, new_password: form.new_password });
      setCurrentUser(user);
      setDialog(null);
      showMessage('Senha alterada.');
    } catch (error) { setFormError(error.message); }
  }

  async function saveAccount(event) {
    event.preventDefault();
    setFormError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const payload = {
      username: form.username.trim(),
      display_name: form.display_name.trim(),
      role: form.role,
      student_id: form.role === 'student' ? Number(form.student_id) : null
    };
    try {
      const result = await api.createAccount(payload);
      setAccounts((current) => [...current, result.user]);
      setTemporaryPassword({ name: result.user.display_name, value: result.temporary_password });
      setDialog(null);
    } catch (error) { setFormError(error.message); }
  }

  async function resetAccountPassword(account) {
    try {
      const result = await api.resetTemporaryPassword(account.id);
      setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, must_change_password: true } : item));
      setTemporaryPassword({ name: account.display_name, value: result.temporary_password });
    } catch (error) { showMessage(error.message); }
  }

  async function toggleAccountStatus(account) {
    try {
      const updated = await api.setAccountStatus(account.id, !account.is_active);
      setAccounts((current) => current.map((item) => item.id === updated.id ? updated : item));
      showMessage(updated.is_active ? 'Conta reativada.' : 'Conta desativada.');
    } catch (error) { showMessage(error.message); }
  }

  async function reviewApplication(application, decision) {
    if (decision === 'reject' && !window.confirm(`Recusar a solicitação de ${application.name}?`)) return;
    setApplicationsError('');
    try {
      await api.reviewStudentApplication(application.id, decision);
    } catch (error) {
      setApplicationsError(error.message);
      return;
    }
    setApplications((current) => current.filter((item) => item.id !== application.id));
    showMessage(decision === 'approve' ? `Matrícula de ${application.name} aprovada.` : `Solicitação de ${application.name} recusada.`);
    if (decision === 'approve') {
      try {
        await loadSchoolData(currentUser);
      } catch (error) {
        showMessage(`Matrícula aprovada, mas não foi possível atualizar todos os dados: ${error.message}`);
      }
    }
  }

  async function copyTemporaryPassword() {
    try {
      await navigator.clipboard.writeText(temporaryPassword.value);
      showMessage('Senha temporária copiada.');
    } catch { showMessage('Não foi possível copiar. Selecione e copie a senha.'); }
  }

  async function saveStudent(event) {
    event.preventDefault();
    setFormError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const payload = {
      name: form.name.trim(), instrument: form.instrument, level: form.level,
      email: form.email.trim() || null, phone: form.phone.trim() || null,
      guardian_name: form.guardian_name.trim() || null,
      enrolled_at: form.enrolled_at || today()
    };
    try {
      if (dialog.record) {
        const updated = normalizeStudent(await api.updateStudent(dialog.record.id, payload));
        setStudents((current) => current.map((item) => item.id === updated.id ? updated : item));
        showMessage('Cadastro do aluno atualizado.');
      } else {
        const created = normalizeStudent(await api.createStudent(payload));
        setStudents((current) => [...current, created]);
        showMessage('Aluno matriculado.');
      }
      setDialog(null);
    } catch (error) { setFormError(error.message); }
  }

  async function deactivateStudent(student) {
    setDeactivating(true);
    setDeactivationError('');
    try {
      await api.updateStudent(student.id, { status: 'inativo' });
      setStudents((current) => current.map((item) => item.id === student.id ? { ...item, status: 'inativo' } : item));
      setStudentToDeactivate(null);
      showMessage('Aluno inativado; o histórico foi preservado.');
    } catch (error) { setDeactivationError(error.message); }
    finally { setDeactivating(false); }
  }

  function recordAttendanceInState(lesson, student, result) {
    setAttendances((current) => {
      const previous = current.find((item) => item.id === result.id);
      const updated = {
        ...previous, id: result.id, lesson_id: lesson.id, studentId: student.id, studentName: student.name,
        lessonDate: lesson.lesson_date, lessonTime: lesson.lesson_time, durationMinutes: lesson.duration_minutes,
        status: result.status
      };
      return previous ? current.map((item) => item.id === result.id ? updated : item) : [updated, ...current];
    });
  }

  async function saveAttendance(event) {
    event.preventDefault();
    setFormError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const student = students.find((item) => String(item.id) === form.student_id);
    const payload = {
      student_id: Number(form.student_id), lesson_date: form.lesson_date, lesson_time: form.lesson_time,
      status: form.status, duration_minutes: 50, notes: form.notes.trim() || null
    };
    try {
      const created = normalizeAttendance(await api.createAttendance(payload));
      setAttendances((current) => [created, ...current]);
      setDialog(null);
      showMessage('Frequência registrada.');
    } catch (error) { setFormError(error.message); }
  }

  async function updateAttendance(item, status) {
    try {
      await api.updateAttendance(item.id, { status });
      setAttendances((current) => current.map((row) => row.id === item.id ? { ...row, status } : row));
      showMessage('Chamada atualizada.');
    } catch (error) { showMessage(error.message); }
  }

  async function removeAttendance(item) {
    if (!window.confirm(`Remover a chamada de ${item.studentName} em ${dateLabel(item.lessonDate)}?`)) return;
    try {
      await api.deleteAttendance(item.id);
      setAttendances((current) => current.filter((row) => row.id !== item.id));
      showMessage('Registro de frequência removido.');
    } catch (error) { showMessage(error.message); }
  }

  async function savePayment(event) {
    event.preventDefault();
    setFormError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const student = students.find((item) => String(item.id) === form.student_id);
    const payload = {
      student_id: Number(form.student_id), reference_month: monthStart(form.reference_month),
      due_date: form.due_date, amount: Number(form.amount), notes: form.notes.trim() || null
    };
    try {
      const created = normalizePayment(await api.createPayment(payload));
      setPayments((current) => [created, ...current]);
      setDialog(null);
      showMessage('Mensalidade lançada.');
    } catch (error) { setFormError(error.message); }
  }

  async function togglePayment(payment) {
    const nextStatus = paymentStatus(payment) === 'pago' ? 'pendente' : 'pago';
    try {
      const updated = normalizePayment(await api.updatePayment(payment.id, { status: nextStatus }));
      setPayments((current) => current.map((item) => item.id === payment.id ? updated : item));
      showMessage(nextStatus === 'pago' ? 'Pagamento confirmado.' : 'Pagamento reaberto.');
    } catch (error) { showMessage(error.message); }
  }

  async function saveExercise(event) {
    event.preventDefault();
    setFormError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const student = students.find((item) => String(item.id) === form.student_id);
    const payload = {
      student_id: Number(form.student_id), title: form.title.trim(), description: form.description.trim() || null,
      due_date: form.due_date || null, teacher_notes: form.teacher_notes.trim() || null
    };
    try {
      const created = normalizeExercise(await api.createExercise(payload));
      setExercises((current) => [created, ...current]);
      setDialog(null);
      showMessage('Exercício enviado para o aluno.');
    } catch (error) { setFormError(error.message); }
  }

  async function updateExercise(item, status) {
    setUpdatingExercises((current) => ({ ...current, [item.id]: true }));
    try {
      await api.updateExercise(item.id, { status });
      setExercises((current) => current.map((row) => row.id === item.id ? { ...row, status } : row));
      showMessage(status === 'concluido' ? 'Exercício concluído.' : 'Exercício reaberto.');
    } catch (error) { showMessage(error.message); }
    finally { setUpdatingExercises((current) => { const next = { ...current }; delete next[item.id]; return next; }); }
  }

  async function removeExercise(item) {
    if (!window.confirm(`Remover o exercício “${item.title}”?`)) return;
    try {
      await api.deleteExercise(item.id);
      setExercises((current) => current.filter((row) => row.id !== item.id));
      showMessage('Exercício removido.');
    } catch (error) { showMessage(error.message); }
  }

  function pageAction() {
    if (profileRole === 'aluno') return;
    if (activeView === 'alunos' && profileRole === 'administracao') openDialog('student');
    else if (activeView === 'frequencia') navigate('agenda');
    else if (activeView === 'pagamentos' && profileRole === 'administracao') openDialog('payment');
    else if (activeView === 'exercicios') openDialog('exercise');
  }

  const pageTitles = {
    inicio: currentUser?.display_name ? `Olá, ${currentUser.display_name.trim().split(/\s+/)[0]}!` : 'Boas-vindas!',
    agenda: profileRole === 'aluno' ? 'Minha agenda' : 'Agenda da escola',
    alunos: profileRole === 'professor' ? 'Turmas e alunos' : 'Alunos',
    frequencia: profileRole === 'aluno' ? 'Minha frequência' : 'Frequência',
    pagamentos: profileRole === 'aluno' ? 'Minhas mensalidades' : 'Pagamentos',
    exercicios: profileRole === 'aluno' ? 'Meus exercícios' : 'Exercícios',
    materiais: 'Materiais e gravações',
    acessos: 'Contas de acesso',
    solicitacoes: 'Novos alunos'
  };
  const pageDescriptions = {
    inicio: 'Que bom ter você por aqui.',
    agenda: 'Horários, chamadas e pedidos de reposição.',
    alunos: 'Matrículas, instrumentos e dados de contato.',
    frequencia: 'Chamadas e presença nas aulas.',
    pagamentos: 'Mensalidades, vencimentos e recebimentos.',
    exercicios: 'Prática entre aulas e acompanhamento do progresso.',
    materiais: 'Compartilhe materiais e gravações com a escola.',
    acessos: 'Crie e administre os acessos de professores e alunos.',
    solicitacoes: 'Revise os dados enviados antes de liberar o acesso à escola.'
  };
  const actionLabels = { alunos: 'Matricular aluno', frequencia: 'Fazer chamada', pagamentos: 'Lançar mensalidade', exercicios: 'Passar exercício' };
  const actionIcons = { alunos: GraduationCap, frequencia: CalendarDays, pagamentos: CircleDollarSign, exercicios: BookOpenText };
  const ActionIcon = actionIcons[activeView];
  const canCreate = (profileRole === 'administracao' && ['alunos', 'frequencia', 'pagamentos', 'exercicios'].includes(activeView)) || (profileRole === 'professor' && ['frequencia', 'exercicios'].includes(activeView));

  if (authLoading) return <AuthLoadingScreen />;
  if (!currentUser) return <LoginScreen error={authError} onLogin={handleLogin} onRegister={submitStudentApplication} />;
  if (currentUser.must_change_password) return <PasswordChangeScreen error={authError} onSubmit={savePassword} onLogout={handleLogout} />;

  return (
    <div className="school-app flex min-h-screen flex-col bg-base-200 text-base-content">
      <header className="school-header border-b border-base-300 bg-base-100">
        <div className="navbar mx-auto min-h-18 max-w-7xl px-4 md:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <div className="brand-mark grid size-11 shrink-0 place-items-center rounded-lg bg-primary text-primary-content"><Music2 size={21} /></div>
            <div className="min-w-0"><a href="#inicio" className="block truncate text-base font-bold leading-tight tracking-tight">Rimando Notas</a><p className="truncate text-xs text-base-content/65">Escola de música</p></div>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden text-right sm:block"><p className="text-sm font-semibold">{currentUser.display_name}</p><p className="text-xs text-base-content/60">{profileRole === 'administracao' ? 'Administração' : profileRole === 'professor' ? 'Professor' : 'Aluno'}</p></div>
            <div className="avatar placeholder hidden sm:inline-flex"><div className="grid size-9 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary"><span>{initials(currentUser.display_name)}</span></div></div>
            <button type="button" className="btn btn-ghost btn-sm btn-square" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'} title={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => openDialog('password')} aria-label="Alterar senha" title="Alterar senha"><KeyRound size={16} /><span className="hidden md:inline">Senha</span></button>
            <button className="btn btn-ghost btn-sm" onClick={handleLogout} aria-label="Sair" title="Sair"><LogOut size={16} /><span className="hidden sm:inline">Sair</span></button>
          </div>
        </div>
        {themeError && <p className="alert alert-warning mx-auto max-w-7xl text-sm" role="alert">{themeError}</p>}
      </header>

      <div className="mx-auto w-full max-w-7xl flex-1 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)]">
      <aside className="school-sidebar border-b border-base-300 bg-base-100 lg:border-b-0 lg:border-r">
        <nav className="overflow-x-auto p-3 lg:sticky lg:top-0 lg:p-4" aria-label="Seções da escola">
          <p className="mb-3 hidden px-3 text-xs font-bold uppercase tracking-widest text-base-content/55 lg:block">Navegação</p>
          <div className="flex min-w-max gap-1 lg:min-w-0 lg:flex-col">
            {profileNavigation[profileRole].map(({ id, label, icon: Icon }) => <button key={id} aria-current={activeView === id ? 'page' : undefined} className={`nav-item btn btn-sm justify-start border-0 shadow-none ${activeView === id ? 'bg-primary text-primary-content' : 'btn-ghost'}`} onClick={() => navigate(id)}><Icon size={17} />{label}{id === 'solicitacoes' && applications.length > 0 && <span className="badge badge-sm badge-secondary">{applications.length}</span>}</button>)}
          </div>
        </nav>
      </aside>
      <main className="min-w-0 space-y-6 p-4 pb-12 md:p-8">
        {dataError && <div className="alert alert-error" role="alert"><span>{dataError}</span><button className="btn btn-sm" onClick={() => { void loadSchoolData(currentUser).catch(() => {}); }}>Tentar novamente</button></div>}
        {loading && <div className="text-sm text-base-content/60" role="status">Atualizando dados...</div>}
        <section className="page-heading flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-secondary">{new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date())}</p><h1 className="mt-2 text-2xl font-bold tracking-tight md:text-3xl">{pageTitles[activeView]}</h1><p className="mt-1 text-sm text-base-content/70">{pageDescriptions[activeView]}</p></div>
          {canCreate && <button className="btn btn-primary" onClick={pageAction}><ActionIcon size={17} />{actionLabels[activeView]}</button>}
        </section>
        {activeView === 'inicio' && <>
          {profileRole !== 'aluno' && <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {profileRole === 'administracao' && <button type="button" className="btn btn-primary btn-sm h-auto min-h-10 min-w-0 whitespace-normal px-2 py-2 sm:px-3" onClick={() => openDialog('student')}><UserPlus size={16} /> Nova matrícula</button>}
            <button type="button" className={`btn btn-sm h-auto min-h-10 min-w-0 whitespace-normal px-2 py-2 sm:px-3 ${profileRole === 'professor' ? 'btn-primary' : 'btn-outline'}`} onClick={() => openDialog('exercise')}><BookOpenText size={16} /> Passar exercício</button>
            {profileRole === 'administracao' && <button type="button" className="btn btn-outline btn-sm h-auto min-h-10 min-w-0 whitespace-normal px-2 py-2 sm:px-3" onClick={() => openDialog('payment')}><CircleDollarSign size={16} /> Lançar mensalidade</button>}
            <button type="button" className="btn btn-outline btn-sm h-auto min-h-10 min-w-0 whitespace-normal px-2 py-2 sm:px-3" onClick={() => navigate('agenda')}><CalendarDays size={16} /> Fazer chamada</button>
          </div>}
          <section aria-labelledby="sectors-title">
            <div className="section-heading mb-4"><h2 id="sectors-title" className="text-lg font-bold">Áreas da escola</h2><p className="mt-1 text-sm text-base-content/65">Acesse a área que deseja acompanhar.</p></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {profileNavigation[profileRole].filter(({ id }) => id !== 'inicio').map(({ id, label, icon: Icon }) => {
                const note = id === 'solicitacoes' && applications.length ? `${applications.length} para analisar`
                  : id === 'alunos' && repeatedAbsences.length ? `${repeatedAbsences.length} ${repeatedAbsences.length === 1 ? 'aluno' : 'alunos'} com faltas consecutivas`
                  : id === 'agenda' && profileRole === 'administracao' && withoutUpcomingLesson.length ? `${withoutUpcomingLesson.length} ${withoutUpcomingLesson.length === 1 ? 'aluno sem aula' : 'alunos sem aula'} em 90 dias`
                  : id === 'pagamentos' && overduePayments.length ? `${overduePayments.length} ${overduePayments.length === 1 ? 'mensalidade atrasada' : 'mensalidades atrasadas'}` : '';
                const description = id === 'agenda' && profileRole === 'aluno' && nextLesson
                  ? `Próxima aula: ${dateLabel(nextLesson.lesson_date)} às ${nextLesson.lesson_time}.`
                  : sectorDescriptions[id];
                return <button key={id} type="button" className="sector-card group flex min-w-0 items-start gap-3 rounded-lg border border-base-300 bg-base-100 p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" onClick={() => {
                  navigate(id);
                  if (id === 'pagamentos' && overduePayments.length) {
                    setMonthFilter('');
                    setStatusFilter('atrasado');
                  }
                }}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"><Icon size={20} aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="mt-1 block text-sm text-base-content/65">{description}</span>{note && <span className="badge badge-warning badge-sm mt-2 h-auto whitespace-normal py-2 text-left">{note}</span>}</span>
                  <ArrowRight size={17} className="mt-1 shrink-0 text-base-content/45 transition group-hover:translate-x-1 group-hover:text-primary" aria-hidden="true" />
                </button>;
              })}
            </div>
          </section>
        </>}

        {activeView === 'agenda' && <Agenda user={currentUser} students={students} accounts={accounts} attendances={attendances} initialThrough={profileRole === 'aluno' && nextLesson?.lesson_date > dateAfter(30) ? nextLesson.lesson_date : undefined} onChange={() => loadSchoolData(currentUser)} onAttendanceRecorded={recordAttendanceInState} />}
        {activeView === 'materiais' && <Materiais user={currentUser} students={students} />}

        {activeView === 'alunos' && <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body gap-4 p-4 md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="card-title"><GraduationCap size={19} className="text-primary" /> Turmas e matrículas</h2><p className="text-sm text-base-content/60">Alunos ativos e seus instrumentos.</p></div><label className="input input-bordered flex w-full items-center gap-2 md:w-72"><Search size={16} className="text-base-content/50" /><input className="grow" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome ou instrumento" /></label></div>
          {repeatedAbsences.length > 0 && <details className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"><summary className="cursor-pointer font-medium">{repeatedAbsences.length} {repeatedAbsences.length === 1 ? 'aluno' : 'alunos'} com duas faltas consecutivas</summary><div className="mt-2 flex flex-wrap gap-2">{repeatedAbsences.map((student) => <button key={student.id} type="button" className="btn btn-outline btn-sm" onClick={() => setSearch(student.name)}>{student.name}</button>)}</div></details>}
          <div className="overflow-x-auto"><table className="table table-zebra"><thead><tr><th>Aluno</th><th>Instrumento</th><th>Nível</th><th>Contato</th><th>Matrícula</th><th>Ações</th></tr></thead><tbody>{visibleStudents.map((student) => <tr key={student.id}><td><span className="font-semibold">{student.name}</span>{student.guardianName && <span className="block text-xs text-base-content/60">Resp.: {student.guardianName}</span>}</td><td><span className="badge badge-primary badge-outline">{student.instrument}</span></td><td>{student.level}</td><td><span className="block">{student.email || '—'}</span><span className="text-xs text-base-content/60">{student.phone || ''}</span></td><td className="whitespace-nowrap">{dateLabel(student.enrolledAt)}</td><td><div className="flex gap-1"><button className="btn btn-ghost btn-xs" onClick={() => setSelectedStudent(student)}>Ver ficha</button>{profileRole === 'administracao' && <><button className="btn btn-square btn-ghost btn-xs" title="Editar aluno" onClick={() => openDialog('student', student)}><Pencil size={14} /></button><button className="btn btn-square btn-ghost btn-xs text-error" title="Inativar aluno" onClick={() => { setDeactivationError(''); setStudentToDeactivate(student); }}><X size={15} /></button></>}</div></td></tr>)}</tbody></table></div>
          {!visibleStudents.length && <EmptyState text="Nenhum aluno corresponde à busca." />}
        </div></section>}

        {activeView === 'frequencia' && <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body gap-4 p-4 md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="card-title"><CalendarDays size={19} className="text-accent" /> Chamada e frequência</h2><p className="text-sm text-base-content/60">Presença por aluno, aula e data.</p></div><div className="flex flex-wrap gap-2">{profileRole !== 'aluno' && <button className="btn btn-outline btn-sm" onClick={() => openDialog('attendance')}>Registrar chamada avulsa</button>}<input className="input input-bordered input-sm" type="month" value={monthFilter} onChange={(event) => setMonthFilter(event.target.value)} /><label className="input input-bordered input-sm flex items-center gap-2"><Search size={14} /><input className="w-36" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar aluno" /></label></div></div>
          <div className="tabs tabs-boxed w-fit" role="tablist" aria-label="Filtrar frequência"><button className={`tab ${statusFilter === 'todos' ? 'tab-active' : ''}`} onClick={() => setStatusFilter('todos')}>Todas</button>{Object.entries(attendanceLabels).map(([key, label]) => <button key={key} className={`tab ${statusFilter === key ? 'tab-active' : ''}`} onClick={() => setStatusFilter(key)}>{label}</button>)}</div>
          <div className="overflow-x-auto"><table className="table table-zebra"><thead><tr><th>Aluno</th><th>Data e hora</th><th>Duração</th><th>Presença</th><th>Observação</th>{profileRole === 'administracao' && <th><span className="sr-only">Remover</span></th>}</tr></thead><tbody>{visibleAttendances.map((item) => <tr key={item.id}><td className="font-medium">{item.studentName}</td><td className="whitespace-nowrap">{dateLabel(item.lessonDate)} <span className="text-base-content/60">· {item.lessonTime}</span></td><td>{item.durationMinutes} min</td><td>{profileRole === 'aluno' ? <span className={statusBadge(item.status)}>{attendanceLabels[item.status]}</span> : <select className="select select-bordered select-sm w-36" aria-label={`Presença de ${item.studentName}`} value={item.status} onChange={(event) => updateAttendance(item, event.target.value)}><option value="presente">Presente</option><option value="ausente">Ausente</option><option value="justificada">Justificada</option></select>}</td><td className="max-w-56 truncate" title={item.notes || ''}>{item.notes || '—'}</td>{profileRole === 'administracao' && <td><button className="btn btn-square btn-ghost btn-xs text-error" title="Remover chamada" onClick={() => removeAttendance(item)}><Trash2 size={14} /></button></td>}</tr>)}</tbody></table></div>
          {!visibleAttendances.length && <EmptyState text="Não há chamadas neste período." />}
        </div></section>}

        {activeView === 'pagamentos' && <><section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body gap-4 p-4 md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="card-title"><Wallet size={19} className="text-secondary" /> Controle de mensalidades</h2><p className="text-sm text-base-content/60">Lançamentos, vencimentos e confirmação de pagamento.</p></div><div className="flex flex-wrap gap-2"><input className="input input-bordered input-sm" type="month" value={monthFilter} onChange={(event) => setMonthFilter(event.target.value)} /><label className="input input-bordered input-sm flex items-center gap-2"><Search size={14} /><input className="w-32" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar aluno" /></label></div></div>
          <div className="tabs tabs-boxed w-fit" role="tablist" aria-label="Filtrar pagamentos"><button className={`tab ${statusFilter === 'todos' ? 'tab-active' : ''}`} onClick={() => setStatusFilter('todos')}>Todos</button>{[['pendente', 'A vencer'], ['atrasado', 'Atrasados'], ['pago', 'Pagos']].map(([key, label]) => <button key={key} className={`tab ${statusFilter === key ? 'tab-active' : ''}`} onClick={() => setStatusFilter(key)}>{label}</button>)}</div>
          <div className="overflow-x-auto"><table className="table table-zebra"><thead><tr><th>Aluno</th><th>Referência</th><th>Vencimento</th><th>Valor</th><th>Status</th>{profileRole === 'administracao' && <th>Ação</th>}</tr></thead><tbody>{visiblePayments.map((item) => { const currentStatus = paymentStatus(item); return <tr key={item.id}><td className="font-medium">{profileRole === 'aluno' ? 'Minha mensalidade' : item.studentName}</td><td className="capitalize">{monthLabel(item.referenceMonth)}</td><td>{dateLabel(item.dueDate)}</td><td className="font-semibold">{money(item.amount)}</td><td><span className={statusBadge(currentStatus)}>{currentStatus === 'pago' ? 'Pago' : currentStatus === 'atrasado' ? 'Atrasado' : 'A vencer'}</span></td>{profileRole === 'administracao' && <td><button className={`btn btn-xs ${currentStatus === 'pago' ? 'btn-ghost' : 'btn-primary'}`} onClick={() => togglePayment(item)}>{currentStatus === 'pago' ? 'Reabrir' : 'Confirmar pagamento'}</button></td>}</tr>; })}</tbody></table></div>
          {!visiblePayments.length && <EmptyState text="Nenhuma mensalidade neste período." />}
        </div></section>{profileRole === 'administracao' && <Financeiro students={students} payments={payments} onChange={() => loadSchoolData(currentUser)} />}</>}

        {activeView === 'exercicios' && <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body gap-4 p-4 md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="card-title"><BookOpenText size={19} className="text-info" /> Caderno de prática</h2><p className="text-sm text-base-content/60">Acompanhe os exercícios pendentes e concluídos.</p></div><label className="input input-bordered input-sm flex w-full items-center gap-2 sm:w-64"><Search size={14} /><input className="grow" value={search} onChange={(event) => { setSearch(event.target.value); setExercisePage(1); }} placeholder="Aluno ou exercício" /></label></div>
          <div className="tabs tabs-boxed w-fit" role="tablist" aria-label="Filtrar exercícios"><button className={`tab ${statusFilter === 'todos' ? 'tab-active' : ''}`} onClick={() => { setStatusFilter('todos'); setExercisePage(1); }}>Todos</button>{Object.entries(exerciseLabels).map(([key, label]) => <button key={key} className={`tab ${statusFilter === key ? 'tab-active' : ''}`} onClick={() => { setStatusFilter(key); setExercisePage(1); }}>{label}</button>)}</div>
          <div className="overflow-x-auto"><table className="table table-zebra"><thead><tr><th>Aluno</th><th>Exercício</th><th>Prazo</th><th>Situação</th><th>{profileRole === 'aluno' ? 'Orientação' : 'Nota do professor'}</th><th>Ações</th></tr></thead><tbody>{pageExercises.map((item) => <tr key={item.id}><td className="font-medium">{profileRole === 'aluno' ? 'Meu exercício' : item.studentName}</td><td><span className="block font-semibold">{item.title}</span><span className="block max-w-64 truncate text-xs text-base-content/60" title={item.description || ''}>{item.description || 'Sem descrição'}</span></td><td className="whitespace-nowrap">{dateLabel(item.dueDate)}</td><td><span className={statusBadge(item.status === 'concluido' ? 'concluido' : 'pendente')}>{item.status === 'concluido' ? 'Concluído' : 'Pendente'}</span></td><td className="max-w-48 truncate text-sm" title={profileRole === 'aluno' ? item.description || '' : item.teacherNotes || ''}>{profileRole === 'aluno' ? item.description || '—' : item.teacherNotes || '—'}</td><td><div className="flex gap-1"><button className={`btn btn-xs ${item.status === 'concluido' ? 'btn-ghost' : 'btn-primary'}`} disabled={!!updatingExercises[item.id]} onClick={() => void updateExercise(item, item.status === 'concluido' ? 'pendente' : 'concluido')}>{updatingExercises[item.id] ? 'Salvando...' : item.status === 'concluido' ? 'Reabrir' : 'Exercício concluído'}</button>{profileRole !== 'aluno' && <button className="btn btn-square btn-ghost btn-xs text-error" title="Remover exercício" onClick={() => removeExercise(item)}><Trash2 size={14} /></button>}</div></td></tr>)}</tbody></table></div>
          {visibleExercises.length > 10 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{visibleExercises.length} exercícios · Página {currentExercisePage} de {exercisePageCount}</span><div className="flex gap-2"><button className="btn btn-outline btn-sm" disabled={currentExercisePage <= 1} onClick={() => setExercisePage(currentExercisePage - 1)}>Anterior</button><button className="btn btn-outline btn-sm" disabled={currentExercisePage >= exercisePageCount} onClick={() => setExercisePage(currentExercisePage + 1)}>Próxima</button></div></div>}
          {!visibleExercises.length && <EmptyState text="Nenhum exercício corresponde ao filtro." />}
        </div></section>}

        {activeView === 'solicitacoes' && profileRole === 'administracao' && <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body gap-4 p-4 md:p-6"><div className="flex items-start justify-between gap-3"><div><h2 className="card-title"><ClipboardCheck size={19} className="text-secondary" /> Matrículas para analisar</h2><p className="text-sm text-base-content/60">A aprovação cria a matrícula e ativa o login escolhido pelo aluno.</p></div><button type="button" className="btn btn-outline btn-sm" onClick={refreshApplications} disabled={applicationsLoading} title="Atualizar solicitações">{applicationsLoading ? <span className="loading loading-spinner loading-sm" aria-hidden="true" /> : <RefreshCw size={16} />}<span>{applicationsLoading ? 'Atualizando' : 'Atualizar'}</span></button></div>
          {applicationsError && <div className="alert alert-error py-2 text-sm" role="alert">{applicationsError}</div>}
          <div className="overflow-x-auto"><table className="table table-zebra"><thead><tr><th>Solicitante</th><th>Instrumento e nível</th><th>Contato</th><th>Enviado</th><th>Ação</th></tr></thead><tbody>{applications.map((application) => <tr key={application.id}><td><span className="block font-semibold">{application.name}</span><span className="text-xs text-base-content/60">Login: {application.username}</span>{application.guardian_name && <span className="block text-xs text-base-content/60">Resp.: {application.guardian_name}</span>}</td><td><span className="badge badge-primary badge-outline">{application.instrument}</span><span className="ml-2 text-sm">{application.level}</span></td><td><span className="block">{application.phone || '—'}</span><span className="text-xs text-base-content/60">{application.email || ''}</span></td><td className="whitespace-nowrap">{dateLabel(application.submitted_at?.slice(0, 10))}</td><td><div className="flex gap-2"><button className="btn btn-success btn-xs" onClick={() => reviewApplication(application, 'approve')}><Check size={14} /> Aprovar</button><button className="btn btn-error btn-outline btn-xs" onClick={() => reviewApplication(application, 'reject')}><X size={14} /> Recusar</button></div></td></tr>)}</tbody></table></div>
          {!applications.length && !applicationsLoading && !applicationsError && <EmptyState text="Não há solicitações aguardando análise." />}
        </div></section>}

        {activeView === 'acessos' && profileRole === 'administracao' && <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body gap-4 p-4 md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="card-title"><ShieldCheck size={19} className="text-primary" /> Contas da escola</h2><p className="text-sm text-base-content/60">A senha temporária aparece uma vez para entrega ao usuário.</p></div><button className="btn btn-primary btn-sm" onClick={() => openDialog('account')}><Plus size={16} /> Criar conta</button></div>
          <div className="overflow-x-auto"><table className="table table-zebra"><thead><tr><th>Nome</th><th>Login</th><th>Perfil</th><th>Vínculo</th><th>Status</th><th>Ações</th></tr></thead><tbody>{accounts.map((account) => <tr key={account.id}><td className="font-medium">{account.display_name}{account.id === currentUser.id && <span className="badge badge-ghost badge-xs ml-2">Você</span>}</td><td>{account.username}</td><td>{account.role === 'admin' ? 'Administração' : account.role === 'teacher' ? 'Professor' : 'Aluno'}</td><td>{students.find((student) => student.id === account.student_id)?.name || '—'}</td><td><span className={`badge badge-sm ${account.is_active ? 'badge-success' : 'badge-ghost'}`}>{account.is_active ? 'Ativa' : 'Inativa'}</span>{account.must_change_password && <span className="ml-1 text-xs text-warning">Troca pendente</span>}</td><td><div className="flex flex-wrap gap-1"><button className="btn btn-outline btn-xs" onClick={() => resetAccountPassword(account)} disabled={!account.is_active || account.id === currentUser.id}><KeyRound size={13} /> Nova senha</button><button className="btn btn-ghost btn-xs" onClick={() => toggleAccountStatus(account)} disabled={account.id === currentUser.id}>{account.is_active ? 'Desativar' : 'Reativar'}</button></div></td></tr>)}</tbody></table></div>
          {!accounts.length && <EmptyState text="Nenhuma conta adicional cadastrada." />}
        </div></section>}
      </main>
      </div>

      {selectedStudent && <FichaAluno student={selectedStudent} attendances={attendances} exercises={exercises} payments={payments} canSeePayments={profileRole === 'administracao'} onClose={() => setSelectedStudent(null)} />}
      {studentToDeactivate && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="deactivate-title"><div className="modal-box max-w-md"><h2 id="deactivate-title" className="text-lg font-bold">Inativar aluno?</h2><p className="mt-3 text-sm text-base-content/75">O cadastro de <strong>{studentToDeactivate.name}</strong> será inativado e o acesso do aluno será encerrado. O histórico será mantido.</p>{deactivationError && <p className="alert alert-error mt-4 text-sm" role="alert">{deactivationError}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" disabled={deactivating} onClick={() => setStudentToDeactivate(null)}>Cancelar</button><button type="button" className="btn btn-error" disabled={deactivating} onClick={() => void deactivateStudent(studentToDeactivate)}>{deactivating ? 'Inativando...' : 'Inativar aluno'}</button></div></div></div>}

      {dialog && dialog.type !== 'account' && <div className="modal modal-open modal-bottom sm:modal-middle" role="dialog" aria-modal="true" aria-labelledby="main-dialog-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
        <section className="modal-box max-h-[90vh] max-w-xl overflow-y-auto">
          <div className="mb-5 flex items-start justify-between gap-4"><div><h2 id="main-dialog-title" className="text-xl font-bold">{dialog.type === 'password' ? 'Alterar minha senha' : dialog.type === 'student' ? dialog.record ? 'Editar aluno' : 'Nova matrícula' : dialog.type === 'attendance' ? 'Registrar frequência' : dialog.type === 'payment' ? 'Lançar mensalidade' : 'Passar exercício'}</h2><p className="mt-1 text-sm text-base-content/60">{dialog.type === 'password' ? 'Confirme a senha atual e escolha uma nova.' : dialog.type === 'student' ? 'Cadastre o aluno e seu instrumento principal.' : dialog.type === 'attendance' ? 'Registre a chamada da aula.' : dialog.type === 'payment' ? 'Crie a cobrança mensal do aluno.' : 'Defina a atividade para a próxima aula.'}</p></div><button className="btn btn-circle btn-ghost btn-sm" onClick={() => setDialog(null)} aria-label="Fechar"><X size={18} /></button></div>
          {dialog.type === 'password' && <form onSubmit={updateOwnPassword} className="space-y-4"><label className="grid gap-1.5"><span className="text-sm font-medium">Senha atual</span><input className="input input-bordered w-full" name="current_password" type="password" autoComplete="current-password" required /></label><label className="grid gap-1.5"><span className="text-sm font-medium">Nova senha (mínimo 12 caracteres)</span><input className="input input-bordered w-full" name="new_password" type="password" minLength="12" maxLength="256" autoComplete="new-password" required /></label><label className="grid gap-1.5"><span className="text-sm font-medium">Confirme a nova senha</span><input className="input input-bordered w-full" name="confirm_password" type="password" minLength="12" maxLength="256" autoComplete="new-password" required /></label>{formError && <p className="alert alert-error py-2 text-sm">{formError}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" onClick={() => setDialog(null)}>Cancelar</button><button type="submit" className="btn btn-primary"><Check size={16} /> Salvar senha</button></div></form>}
          {dialog.type === 'student' && <form onSubmit={saveStudent} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label className="form-control sm:col-span-2"><span className="label label-text">Nome completo *</span><input className="input input-bordered" name="name" required defaultValue={dialog.record?.name || ''} autoFocus /></label><label className="form-control"><span className="label label-text">Instrumento *</span><select className="select select-bordered" name="instrument" required defaultValue={dialog.record?.instrument || ''}><option value="" disabled>Selecione</option>{instrumentOptions.map((instrument) => <option key={instrument}>{instrument}</option>)}</select></label><label className="form-control"><span className="label label-text">Nível *</span><select className="select select-bordered" name="level" required defaultValue={dialog.record?.level || 'Iniciante'}>{levels.map((level) => <option key={level}>{level}</option>)}</select></label><label className="form-control"><span className="label label-text">E-mail</span><input className="input input-bordered" name="email" type="email" defaultValue={dialog.record?.email || ''} /></label><label className="form-control"><span className="label label-text">Telefone</span><input className="input input-bordered" name="phone" defaultValue={dialog.record?.phone || ''} /></label><label className="form-control"><span className="label label-text">Responsável (se menor)</span><input className="input input-bordered" name="guardian_name" defaultValue={dialog.record?.guardianName || dialog.record?.guardian_name || ''} /></label><label className="form-control"><span className="label label-text">Data de matrícula</span><input className="input input-bordered" name="enrolled_at" type="date" defaultValue={dialog.record?.enrolledAt || dialog.record?.enrolled_at || today()} /></label></div>{formError && <p className="alert alert-error py-2 text-sm">{formError}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" onClick={() => setDialog(null)}>Cancelar</button><button className="btn btn-primary"><Check size={16} /> Salvar aluno</button></div></form>}

          {dialog.type === 'attendance' && <form onSubmit={saveAttendance} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label className="form-control sm:col-span-2"><span className="label label-text">Aluno *</span><select className="select select-bordered" name="student_id" required defaultValue=""><option value="" disabled>Selecione o aluno</option>{activeStudents.map((student) => <option value={student.id} key={student.id}>{student.name} · {student.instrument}</option>)}</select></label><label className="form-control"><span className="label label-text">Data da aula *</span><input className="input input-bordered" name="lesson_date" type="date" required defaultValue={today()} /></label><label className="form-control"><span className="label label-text">Horário *</span><input className="input input-bordered" name="lesson_time" type="time" required defaultValue="09:00" /></label><label className="form-control"><span className="label label-text">Presença</span><select className="select select-bordered" name="status" defaultValue="presente"><option value="presente">Presente</option><option value="ausente">Ausente</option><option value="justificada">Falta justificada</option></select></label><div className="flex items-center text-sm text-base-content/65">Duração da aula: 50 minutos</div><label className="form-control sm:col-span-2"><span className="label label-text">Observações</span><textarea className="textarea textarea-bordered" name="notes" rows="2" placeholder="Conteúdo trabalhado ou motivo da ausência." /></label></div>{formError && <p className="alert alert-error py-2 text-sm">{formError}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" onClick={() => setDialog(null)}>Cancelar</button><button className="btn btn-primary"><Check size={16} /> Salvar chamada</button></div></form>}

          {dialog.type === 'payment' && <form onSubmit={savePayment} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label className="form-control sm:col-span-2"><span className="label label-text">Aluno *</span><select className="select select-bordered" name="student_id" required defaultValue=""><option value="" disabled>Selecione o aluno</option>{activeStudents.map((student) => <option value={student.id} key={student.id}>{student.name}</option>)}</select></label><label className="form-control"><span className="label label-text">Mês de referência *</span><input className="input input-bordered" name="reference_month" type="month" required defaultValue={monthNow()} /></label><label className="form-control"><span className="label label-text">Vencimento *</span><input className="input input-bordered" name="due_date" type="date" required defaultValue={today()} /></label><label className="form-control"><span className="label label-text">Valor (R$) *</span><input className="input input-bordered" name="amount" type="number" min="0.01" step="0.01" required placeholder="250,00" /></label><label className="form-control sm:col-span-2"><span className="label label-text">Observações</span><textarea className="textarea textarea-bordered" name="notes" rows="2" placeholder="Plano, desconto ou acordo de pagamento." /></label></div>{formError && <p className="alert alert-error py-2 text-sm">{formError}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" onClick={() => setDialog(null)}>Cancelar</button><button className="btn btn-primary"><Check size={16} /> Lançar mensalidade</button></div></form>}

          {dialog.type === 'exercise' && <ExerciseForm students={activeStudents} exercises={exercises} error={formError} onSubmit={saveExercise} onClose={() => setDialog(null)} />}
        </section>
      </div>}
      {dialog?.type === 'account' && <AccountCreateDialog
        role={accountRole}
        onRoleChange={setAccountRole}
        students={activeStudents.filter((student) => !accounts.some((account) => String(account.student_id) === String(student.id)))}
        error={formError}
        onSubmit={saveAccount}
        onClose={() => setDialog(null)}
      />}
      {temporaryPassword && <TemporaryPasswordDialog
        credential={temporaryPassword}
        onCopy={copyTemporaryPassword}
        onClose={() => setTemporaryPassword(null)}
      />}
      {toast && <div className="toast toast-end toast-bottom z-50"><div className="alert alert-success shadow-lg"><Check size={17} /><span>{toast}</span></div></div>}
    </div>
  );
}

function ExerciseForm({ students, exercises, error, onSubmit, onClose }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [templateSearch, setTemplateSearch] = useState('');
  const query = templateSearch.trim().toLocaleLowerCase('pt-BR');
  const matches = query.length >= 2 ? exercises.filter((item) =>
    `${item.title} ${item.studentName}`.toLocaleLowerCase('pt-BR').includes(query)
  ) : [];
  function chooseTemplate(template) {
    setTitle(template.title);
    setDescription(template.description || '');
    setTemplateSearch('');
  }
  return <form onSubmit={onSubmit} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2">
    <div className="sm:col-span-2"><label className="form-control"><span className="label label-text">Buscar exercício anterior (opcional)</span><input className="input input-bordered" value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} placeholder="Digite o título ou nome do aluno" /></label><p className="mt-1 text-xs text-base-content/60">Digite pelo menos 2 caracteres. Apenas título e orientação serão copiados.</p>{query.length >= 2 && <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-base-300">{matches.length ? <>{matches.slice(0, 5).map((item) => <button type="button" className="block w-full border-b border-base-200 px-3 py-2 text-left text-sm hover:bg-base-200" key={item.id} onClick={() => chooseTemplate(item)}><strong>{item.title}</strong><span className="ml-2 text-base-content/60">· {item.studentName}</span></button>)}{matches.length > 5 && <p className="px-3 py-2 text-xs text-base-content/60">Mostrando 5 de {matches.length}. Refine a busca para encontrar outros.</p>}</> : <p className="px-3 py-2 text-sm text-base-content/60">Nenhum exercício encontrado.</p>}</div>}</div>
    <label className="form-control sm:col-span-2"><span className="label label-text">Aluno *</span><select className="select select-bordered" name="student_id" required defaultValue=""><option value="" disabled>Selecione o aluno</option>{students.map((student) => <option value={student.id} key={student.id}>{student.name} · {student.instrument}</option>)}</select></label>
    <label className="form-control sm:col-span-2"><span className="label label-text">Exercício *</span><input className="input input-bordered" name="title" value={title} onChange={(event) => setTitle(event.target.value)} required placeholder="Ex.: Escala de Dó maior" /></label>
    <label className="form-control"><span className="label label-text">Prazo</span><input className="input input-bordered" name="due_date" type="date" /></label>
    <label className="form-control sm:col-span-2"><span className="label label-text">Orientações de prática</span><textarea className="textarea textarea-bordered" name="description" rows="3" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Andamento, metrônomo, repetições ou trecho." /></label>
    <label className="form-control sm:col-span-2"><span className="label label-text">Nota privada do professor</span><textarea className="textarea textarea-bordered" name="teacher_notes" rows="2" placeholder="Ponto para revisar na próxima aula." /></label>
  </div>{error && <p className="alert alert-error py-2 text-sm">{error}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary"><Check size={16} /> Enviar exercício</button></div></form>;
}

function AccountCreateDialog({ role, onRoleChange, students, error, onSubmit, onClose }) {
  return (
    <div className="modal modal-open modal-bottom sm:modal-middle" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-box max-w-lg">
        <div className="mb-5 flex items-start justify-between"><div><h2 className="text-xl font-bold">Criar conta de acesso</h2><p className="mt-1 text-sm text-base-content/60">A senha temporária aparece uma vez após salvar.</p></div><button className="btn btn-circle btn-ghost btn-sm" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 sm:col-span-2"><span className="text-sm font-medium">Nome *</span><input className="input input-bordered w-full" name="display_name" required autoFocus /></label>
            <label className="grid gap-1.5"><span className="text-sm font-medium">Nome de usuário *</span><input className="input input-bordered w-full" name="username" autoComplete="off" minLength="3" maxLength="32" pattern="[A-Za-z0-9._-]+" title="Use letras, números, ponto, hífen ou sublinhado." required /></label>
            <label className="grid gap-1.5"><span className="text-sm font-medium">Perfil *</span><select className="select select-bordered w-full" name="role" value={role} onChange={(event) => onRoleChange(event.target.value)}><option value="admin">Administração</option><option value="teacher">Professor</option><option value="student">Aluno</option></select></label>
            {role === 'student' && <label className="grid gap-1.5 sm:col-span-2"><span className="text-sm font-medium">Cadastro do aluno *</span><select className="select select-bordered w-full" name="student_id" required defaultValue=""><option value="" disabled>Selecione um aluno sem conta</option>{students.map((student) => <option value={student.id} key={student.id}>{student.name} · {student.instrument}</option>)}</select>{!students.length && <span className="text-xs text-warning">Todos os alunos ativos já têm uma conta.</span>}</label>}
          </div>
          <div className="alert alert-info py-2 text-sm">Entregue a senha temporária diretamente ao usuário. Ele deverá criar uma senha pessoal no primeiro acesso.</div>
          {error && <div className="alert alert-error py-2 text-sm" role="alert">{error}</div>}
          <div className="modal-action"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={role === 'student' && !students.length}><Check size={16} /> Criar conta</button></div>
        </form>
      </section>
    </div>
  );
}

function TemporaryPasswordDialog({ credential, onCopy, onClose }) {
  return (
    <div className="modal modal-open modal-bottom sm:modal-middle" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-box max-w-md">
        <div className="mb-4 flex items-center gap-3"><div className="grid size-10 place-items-center rounded-box bg-warning/20 text-warning"><KeyRound size={20} /></div><div><h2 className="text-lg font-bold">Senha temporária</h2><p className="text-sm text-base-content/60">Para {credential.name}</p></div></div>
        <p className="mb-3 text-sm">Esta senha não poderá ser consultada depois que a janela for fechada.</p>
        <div className="join w-full"><input className="input input-bordered join-item min-w-0 flex-1 font-mono" readOnly value={credential.value} aria-label="Senha temporária" /><button type="button" className="btn btn-outline join-item" onClick={onCopy}><Copy size={16} /> Copiar</button></div>
        <div className="modal-action"><button className="btn btn-primary" onClick={onClose}>Concluir</button></div>
      </section>
    </div>
  );
}

function AuthLoadingScreen() {
  return <main className="grid min-h-screen place-items-center bg-base-200 p-4"><span className="loading loading-spinner loading-lg text-primary" aria-label="Verificando sessão" /></main>;
}

function LoginScreen({ error, onLogin, onRegister }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [registrationOpen, setRegistrationOpen] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    const success = await onLogin({ username, password });
    if (!success) setSubmitting(false);
  }

  return (
    <main className="auth-page grid min-h-screen place-items-center bg-base-200 p-4">
      <section className="auth-card card w-full max-w-md border border-base-300 bg-base-100">
        <div className="card-body gap-5 p-6 sm:p-8">
          <div className="flex items-center gap-3 border-b border-base-300 pb-5"><div className="brand-mark grid size-12 place-items-center rounded-lg bg-primary text-primary-content"><Music2 size={24} /></div><div><h1 className="text-xl font-bold tracking-tight">Rimando Notas</h1><p className="text-sm text-base-content/65">Escola de música</p></div></div>
          <div><h2 className="text-2xl font-bold">Boas-vindas</h2><p className="mt-1 text-sm text-base-content/60">Entre com seu nome de usuário e senha.</p></div>
          <form className="space-y-4" onSubmit={submit}>
            <label className="grid gap-1.5"><span className="text-sm font-medium">Nome de usuário</span><input className="input input-bordered w-full" autoComplete="username" autoCapitalize="none" minLength="3" maxLength="32" required value={username} onChange={(event) => setUsername(event.target.value)} /></label>
            <label className="grid gap-1.5"><span className="text-sm font-medium">Senha</span><input className="input input-bordered w-full" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            {error && <div className="alert alert-error py-2 text-sm" role="alert">{error}</div>}
            <button className="btn btn-primary w-full" type="submit" disabled={submitting}>{submitting ? <span className="loading loading-spinner loading-sm" /> : <KeyRound size={17} />}{submitting ? 'Entrando...' : 'Entrar'}</button>
          </form>
          <p className="text-center text-xs text-base-content/55">Primeiro acesso? Use a senha temporária fornecida pela escola.</p>
          <div className="divider my-0 text-xs text-base-content/45">ou</div>
          <button className="btn btn-outline w-full" onClick={() => setRegistrationOpen(true)}><UserPlus size={17} /> Novo aluno</button>
        </div>
      </section>
      {registrationOpen && <StudentApplicationDialog onClose={() => setRegistrationOpen(false)} onSubmit={onRegister} />}
    </main>
  );
}

function StudentApplicationDialog({ onClose, onSubmit }) {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedUsername, setSubmittedUsername] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (form.password !== form.confirm_password) {
      setError('As senhas não conferem.');
      return;
    }
    setSubmitting(true);
    const result = await onSubmit({
      username: form.username.trim(),
      password: form.password,
      name: form.name.trim(),
      instrument: form.instrument,
      level: form.level,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      guardian_name: form.guardian_name.trim() || null
    });
    if (result.ok) setSubmittedUsername(result.result.username);
    else {
      setError(result.error);
      setSubmitting(false);
    }
  }

  return (
    <div className="modal modal-open modal-bottom sm:modal-middle" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose(); }}>
      <section className="modal-box max-h-[92vh] max-w-2xl overflow-y-auto">
        <div className="mb-5 flex items-start justify-between gap-4"><div><h2 className="text-xl font-bold">Solicitar matrícula</h2><p className="mt-1 text-sm text-base-content/60">A escola analisará os dados antes de liberar o acesso.</p></div><button className="btn btn-circle btn-ghost btn-sm" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
        {submittedUsername ? <div className="space-y-4"><div className="alert alert-success"><CheckCheck size={20} /><div><p className="font-semibold">Solicitação enviada</p><p className="text-sm">Seu login será <strong>{submittedUsername}</strong>. Aguarde a aprovação da escola antes de entrar.</p></div></div><p className="text-sm text-base-content/65">Guarde a senha que você criou. Ela será ativada quando a matrícula for aprovada.</p><div className="modal-action"><button className="btn btn-primary" onClick={onClose}>Voltar ao login</button></div></div> : <form onSubmit={submit} className="space-y-4"><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 sm:col-span-2"><span className="text-sm font-medium">Nome completo *</span><input className="input input-bordered w-full" name="name" maxLength="160" autoComplete="name" required /></label><label className="grid gap-1.5"><span className="text-sm font-medium">Instrumento *</span><select className="select select-bordered w-full" name="instrument" required defaultValue=""><option value="" disabled>Selecione</option>{instrumentOptions.map((instrument) => <option key={instrument}>{instrument}</option>)}</select></label><label className="grid gap-1.5"><span className="text-sm font-medium">Nível *</span><select className="select select-bordered w-full" name="level" required defaultValue="Iniciante">{levels.map((level) => <option key={level}>{level}</option>)}</select></label><label className="grid gap-1.5"><span className="text-sm font-medium">Nome de usuário *</span><input className="input input-bordered w-full" name="username" minLength="3" maxLength="32" pattern="[A-Za-z0-9._-]+" autoCapitalize="none" autoComplete="username" title="Use letras, números, ponto, hífen ou sublinhado." required /></label><label className="grid gap-1.5"><span className="text-sm font-medium">Telefone</span><input className="input input-bordered w-full" name="phone" type="tel" autoComplete="tel" /></label><label className="grid gap-1.5 sm:col-span-2"><span className="text-sm font-medium">E-mail para contato (opcional)</span><input className="input input-bordered w-full" name="email" type="email" autoComplete="email" /></label><label className="grid gap-1.5 sm:col-span-2"><span className="text-sm font-medium">Responsável, se menor de idade</span><input className="input input-bordered w-full" name="guardian_name" maxLength="160" /></label><label className="grid gap-1.5"><span className="text-sm font-medium">Senha (mínimo 12 caracteres) *</span><input className="input input-bordered w-full" name="password" type="password" minLength="12" maxLength="256" autoComplete="new-password" required /></label><label className="grid gap-1.5"><span className="text-sm font-medium">Confirme a senha *</span><input className="input input-bordered w-full" name="confirm_password" type="password" minLength="12" maxLength="256" autoComplete="new-password" required /></label></div><div className="alert alert-info py-2 text-sm">A senha será armazenada protegida. A conta só poderá entrar após a aprovação da matrícula.</div>{error && <div className="alert alert-error py-2 text-sm" role="alert">{error}</div>}<div className="modal-action"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? <span className="loading loading-spinner loading-sm" /> : <UserPlus size={17} />}{submitting ? 'Enviando...' : 'Enviar solicitação'}</button></div></form>}
      </section>
    </div>
  );
}

function PasswordChangeScreen({ error, onSubmit, onLogout }) {
  const [localError, setLocalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setLocalError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (form.new_password !== form.confirm_password) {
      setLocalError('As senhas não conferem.');
      return;
    }
    setSubmitting(true);
    const success = await onSubmit({ current_password: form.current_password, new_password: form.new_password });
    if (!success) setSubmitting(false);
  }

  return (
    <main className="grid min-h-screen place-items-center bg-base-200 p-4">
      <section className="card w-full max-w-md border border-base-300 bg-base-100 shadow-xl">
        <div className="card-body gap-5 p-6 sm:p-8">
          <div className="grid size-12 place-items-center rounded-box bg-secondary/15 text-secondary"><KeyRound size={23} /></div>
          <div><h1 className="text-2xl font-bold">Crie sua senha pessoal</h1><p className="mt-1 text-sm text-base-content/60">A senha temporária deve ser trocada antes de continuar.</p></div>
          <form className="space-y-4" onSubmit={submit}>
            <label className="grid gap-1.5"><span className="text-sm font-medium">Senha temporária</span><input className="input input-bordered w-full" type="password" name="current_password" autoComplete="current-password" required /></label>
            <label className="grid gap-1.5"><span className="text-sm font-medium">Nova senha (mínimo 12 caracteres)</span><input className="input input-bordered w-full" type="password" name="new_password" minLength="12" maxLength="256" autoComplete="new-password" required /></label>
            <label className="grid gap-1.5"><span className="text-sm font-medium">Confirme a nova senha</span><input className="input input-bordered w-full" type="password" name="confirm_password" minLength="12" maxLength="256" autoComplete="new-password" required /></label>
            {(localError || error) && <div className="alert alert-error py-2 text-sm" role="alert">{localError || error}</div>}
            <button className="btn btn-primary w-full" type="submit" disabled={submitting}>{submitting ? <span className="loading loading-spinner loading-sm" /> : <Check size={17} />}{submitting ? 'Salvando...' : 'Salvar senha e continuar'}</button>
          </form>
          <button className="btn btn-ghost btn-sm" onClick={onLogout}><LogOut size={15} /> Sair desta conta</button>
        </div>
      </section>
    </main>
  );
}

function EmptyState({ text }) {
  return <div className="rounded-box bg-base-200 p-8 text-center text-sm text-base-content/65">{text}</div>;
}

export default App;
