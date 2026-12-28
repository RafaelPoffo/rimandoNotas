const API_ROOT = '/api/v1';

function readCookie(name) {
  const prefix = `${name}=`;
  const cookie = document.cookie.split('; ').find((part) => part.startsWith(prefix));
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : '';
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  const csrfToken = readCookie('rimando_csrf');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }
  const response = await fetch(`${API_ROOT}${path}`, {
    ...options,
    method,
    credentials: 'include',
    headers
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    if (response.status === 401 && !path.endsWith('/auth/login') && !path.endsWith('/auth/me')) {
      window.dispatchEvent(new Event('rimando:auth-expired'));
    }
    const message = Array.isArray(detail.detail)
      ? detail.detail.map((item) => item.msg).filter(Boolean).join(' ')
      : detail.detail;
    const error = new Error(typeof message === 'string' && message ? message : 'Não foi possível concluir a solicitação.');
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return null;
  return response.json();
}

async function allPages(path) {
  const rows = [];
  for (let offset = 0; ; offset += 200) {
    const page = await request(`${path}?limit=200&offset=${offset}`);
    rows.push(...page);
    if (page.length < 200) return rows;
  }
}

export const api = {
  health: () => request('/health'),
  login: (payload) => request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST' }),
  changePassword: (payload) => request('/auth/change-password', { method: 'POST', body: JSON.stringify(payload) }),
  accounts: () => request('/auth/accounts'),
  createAccount: (payload) => request('/auth/accounts', { method: 'POST', body: JSON.stringify(payload) }),
  setAccountStatus: (id, isActive) => request(`/auth/accounts/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) }),
  resetTemporaryPassword: (id) => request(`/auth/accounts/${id}/temporary-password`, { method: 'POST' }),
  studentApplications: (status = 'pending') => request(`/student-applications?status=${encodeURIComponent(status)}`),
  submitStudentApplication: (payload) => request('/student-applications', { method: 'POST', body: JSON.stringify(payload) }),
  reviewStudentApplication: (id, decision, note = '') => request(`/student-applications/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, note }) }),
  students: () => allPages('/students'),
  createStudent: (payload) => request('/students', { method: 'POST', body: JSON.stringify(payload) }),
  updateStudent: (id, payload) => request(`/students/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  attendances: () => allPages('/attendances'),
  createAttendance: (payload) => request('/attendances', { method: 'POST', body: JSON.stringify(payload) }),
  updateAttendance: (id, payload) => request(`/attendances/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteAttendance: (id) => request(`/attendances/${id}`, { method: 'DELETE' }),
  payments: () => allPages('/payments'),
  createPayment: (payload) => request('/payments', { method: 'POST', body: JSON.stringify(payload) }),
  generatePayments: (payload) => request('/payments/batch', { method: 'POST', body: JSON.stringify(payload) }),
  paymentNotices: () => request('/payment-notices'),
  createPaymentNotice: (paymentId, payload) => request(`/payments/${paymentId}/notices`, { method: 'POST', body: JSON.stringify(payload) }),
  updatePayment: (id, payload) => request(`/payments/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  exercises: () => allPages('/exercises'),
  createExercise: (payload) => request('/exercises', { method: 'POST', body: JSON.stringify(payload) }),
  updateExercise: (id, payload) => request(`/exercises/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteExercise: (id) => request(`/exercises/${id}`, { method: 'DELETE' }),
  assignments: () => request('/assignments'),
  createAssignment: (payload) => request('/assignments', { method: 'POST', body: JSON.stringify(payload) }),
  deleteAssignment: (teacherId, studentId) => request(`/assignments/${teacherId}/${studentId}`, { method: 'DELETE' }),
  lessons: (from, to) => request(`/lessons?date_from=${encodeURIComponent(from)}&date_to=${encodeURIComponent(to)}`),
  createLessons: (payload) => request('/lessons', { method: 'POST', body: JSON.stringify(payload) }),
  updateLesson: (id, payload) => request(`/lessons/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  recordLessonAttendance: (id, payload) => request(`/lessons/${id}/attendance`, { method: 'POST', body: JSON.stringify(payload) }),
  lessonRequests: () => request('/lesson-requests'),
  createLessonRequest: (payload) => request('/lesson-requests', { method: 'POST', body: JSON.stringify(payload) }),
  reviewLessonRequest: (id, payload) => request(`/lesson-requests/${id}/review`, { method: 'POST', body: JSON.stringify(payload) }),
  studentFiles: (studentId) => request(`/student-files?student_id=${encodeURIComponent(studentId)}`),
  uploadStudentFile: (studentId, file) => request(`/student-files?student_id=${encodeURIComponent(studentId)}&filename=${encodeURIComponent(file.name)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file
  }),
  studentFileDownload: (id) => `${API_ROOT}/student-files/${encodeURIComponent(id)}/download`
};
