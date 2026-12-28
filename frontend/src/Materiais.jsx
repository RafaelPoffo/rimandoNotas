import { useEffect, useState } from 'react';
import { Download, FileUp, FileText } from './icons';
import { api } from './lib/api';

export default function Materiais({ user, students }) {
  const [studentId, setStudentId] = useState(user.role === 'student' ? String(user.student_id) : '');
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);

  useEffect(() => {
    let active = true;
    setFiles([]);
    setError('');
    setMessage('');
    if (studentId) {
      setLoading(true);
      api.studentFiles(studentId).then((rows) => { if (active) setFiles(rows); })
        .catch((err) => { if (active) setError(err.message); })
        .finally(() => { if (active) setLoading(false); });
    } else {
      setLoading(false);
    }
    return () => { active = false; };
  }, [studentId]);

  async function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('file');
    if (!studentId || !file?.size) {
      setError('Selecione um aluno e um arquivo não vazio.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('O arquivo deve ter no máximo 20 MB.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const created = await api.uploadStudentFile(studentId, file);
      setFiles((current) => [created, ...current]);
      form.reset();
      setSelectedFile(null);
      setMessage('Arquivo enviado e salvo. Ele já está disponível para download.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="card border border-base-300 bg-base-100"><div className="card-body gap-5 p-5">
    <div><h2 className="card-title">Materiais e gravações</h2><p className="text-sm text-base-content/65">Compartilhe arquivos com o aluno, a administração e os professores vinculados. Tudo fica salvo nesta instalação da escola.</p></div>
    {user.role !== 'student' && <label className="grid max-w-sm gap-1 text-sm font-medium">Aluno<select className="select select-bordered" value={studentId} disabled={busy} onChange={(event) => { setStudentId(event.target.value); setSelectedFile(null); }}><option value="">Selecione o aluno</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>}
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {message && <div className="alert alert-success" role="status">{message}</div>}
    {studentId ? <><form className="rounded-xl border border-dashed border-base-300 bg-base-200/40 p-4" onSubmit={upload}><div className="flex items-start gap-3"><FileUp className="mt-1 shrink-0 text-primary" size={21} /><div className="min-w-0 flex-1"><h3 className="font-semibold">Enviar arquivo</h3><p className="mt-1 text-xs text-base-content/60">Até 20 MB · PDF, PNG, JPG, MP3, WAV, M4A, MP4 ou WebM</p><div className="mt-3 flex flex-wrap items-end gap-3"><label className="grid min-w-0 gap-1 text-sm">Selecione o arquivo<input key={studentId} className="file-input file-input-bordered max-w-full" name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.mp3,.wav,.m4a,.mp4,.webm" required disabled={busy} onChange={(event) => setSelectedFile(event.target.files?.[0] || null)} /></label><button className="btn btn-primary" disabled={busy || loading || !selectedFile}><FileUp size={17} />{busy ? 'Enviando...' : 'Enviar arquivo'}</button></div>{selectedFile && <p className="mt-2 break-all text-xs text-base-content/65">Selecionado: {selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(2)} MB</p>}</div></div></form>
      <div><h3 className="font-semibold">Arquivos compartilhados</h3>{loading ? <p className="py-4 text-sm text-base-content/60" role="status">Carregando arquivos...</p> : files.length ? <ul className="mt-2 divide-y divide-base-200">{files.map((file) => <li key={file.id} className="flex flex-wrap items-center gap-3 py-3"><FileText size={19} className="shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="break-all font-medium">{file.filename}</p><p className="text-xs text-base-content/60">{(file.size / 1024 / 1024).toFixed(2)} MB · {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(file.created_at))}{file.uploaded_by_id === user.id ? ' · Enviado por você' : ''}</p></div><a className="btn btn-outline btn-sm" href={api.studentFileDownload(file.id)} aria-label={`Baixar ${file.filename}`}><Download size={15} /> Baixar</a></li>)}</ul> : <p className="py-4 text-sm text-base-content/60">Nenhum arquivo compartilhado ainda.</p>}</div>
    </> : <p className="rounded-lg bg-base-200/60 p-4 text-sm text-base-content/60">Selecione um aluno para ver e compartilhar arquivos.</p>}
  </div></section>;
}
