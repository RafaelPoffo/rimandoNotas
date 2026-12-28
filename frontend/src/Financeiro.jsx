import { useState } from 'react';
import { api } from './lib/api';
import ModalHeader from './ModalHeader';
import { CircleDollarSign, Copy, History, Send } from './icons';

export default function Financeiro({ students, payments, onChange }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeError, setNoticeError] = useState('');
  const [copied, setCopied] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [notices, setNotices] = useState([]);
  const [paymentId, setPaymentId] = useState('');
  const [channel, setChannel] = useState('whatsapp');
  const [recipient, setRecipient] = useState('');
  const [draft, setDraft] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [firstMonth, setFirstMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [months, setMonths] = useState(1);

  function lastMonth(first, count) {
    const [year, month] = first.split('-').map(Number);
    if (!year || !month || !Number.isInteger(count) || count < 1 || count > 12) return '';
    const index = year * 12 + month - 1 + count - 1;
    const lastYear = Math.floor(index / 12);
    if (lastYear > 9999) return '';
    return `${String(lastYear).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}`;
  }
  const finalMonth = lastMonth(firstMonth, months);

  async function generate(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setGenerateError('');
    setFeedback('');
    if (!finalMonth) {
      setGenerateError('Informe um mês inicial e uma quantidade válida de 1 a 12 meses.');
      return;
    }
    setBusy(true);
    try {
      const result = await api.generatePayments({
        student_id: Number(data.get('student_id')),
        first_month: `${firstMonth}-01`,
        last_month: `${finalMonth}-01`,
        due_day: Number(data.get('due_day')),
        amount: Number(data.get('amount'))
      });
      setGenerating(false);
      try {
        await onChange();
        setFeedback(`${result.created} mensalidade(s) criada(s); ${result.skipped} já existente(s).`);
      } catch (err) {
        setError(`Mensalidades geradas, mas o painel não foi atualizado: ${err.message}`);
      }
    } catch (err) {
      setGenerateError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function contactFor(payment, selectedChannel) {
    const student = students.find((item) => item.id === payment?.studentId);
    return (selectedChannel === 'email' ? student?.email : student?.phone) || '';
  }

  function choosePayment(value) {
    setPaymentId(value);
    setCopied(false);
    const payment = payments.find((item) => item.id === Number(value));
    setRecipient(contactFor(payment, channel));
    if (!payment) { setDraft(''); return; }
    const due = new Intl.DateTimeFormat('pt-BR').format(new Date(`${payment.dueDate}T12:00:00`));
    const amount = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(payment.amount);
    setDraft(`Olá, ${payment.studentName}! A mensalidade de ${payment.referenceMonth.slice(5, 7)}/${payment.referenceMonth.slice(0, 4)}, no valor de ${amount}, tem vencimento em ${due}. Entre em contato com a escola para mais informações.`);
  }

  async function submitNotice(event) {
    event.preventDefault();
    setNoticeError('');
    setBusy(true);
    try {
      await api.createPaymentNotice(Number(paymentId), { channel, recipient: recipient.trim(), message: draft.trim() });
      setNoticeOpen(false);
      setFeedback('Aviso simulado registrado na API local. Nenhuma mensagem foi enviada.');
    } catch (err) {
      setNoticeError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function openHistory() {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError('');
    try {
      setNotices(await api.paymentNotices());
    } catch (err) {
      setHistoryError(err.message);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft);
      setNoticeError('');
      setCopied(true);
    } catch {
      setNoticeError('Não foi possível copiar. Selecione e copie o texto manualmente.');
    }
  }

  return <div className="space-y-5">
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {feedback && <div className="alert alert-success" role="status">{feedback}</div>}
    <section className="card border border-base-300 bg-base-100"><div className="card-body flex-row flex-wrap items-center justify-between gap-4 p-5">
      <div><h2 className="card-title">Gerar mensalidades</h2><p className="text-sm text-base-content/65">Crie mensalidades de um aluno para vários meses de uma só vez.</p></div>
      <button type="button" className="btn btn-primary" onClick={() => { setGenerateError(''); setGenerating(true); }}><CircleDollarSign size={17} /> Gerar mensalidades</button>
    </div></section>
    {generating && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="generate-payments-title"><div className="modal-box max-w-xl">
      <ModalHeader id="generate-payments-title" title="Gerar mensalidades" description="Escolha o aluno e informe a partir de quando deseja lançar." disabled={busy} onClose={() => setGenerating(false)} />
      <form onSubmit={generate}>
        <div className="grid">
          <label className="sm:col-span-2 text-sm">Aluno<select className="select select-bordered" name="student_id" required defaultValue=""><option value="" disabled>Selecione o aluno</option>{students.filter((student) => student.status === 'ativo').map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>
          <label className="text-sm">Mês inicial<input className="input input-bordered" type="month" value={firstMonth} onChange={(event) => setFirstMonth(event.target.value)} required /></label>
          <label className="text-sm">Quantidade de meses<select className="select select-bordered" value={months} onChange={(event) => setMonths(Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} {index === 0 ? 'mês' : 'meses'}</option>)}</select></label>
          <label className="text-sm">Vencimento todo dia<input className="input input-bordered" name="due_day" type="number" min="1" max="28" defaultValue="10" required /></label>
          <label className="text-sm">Valor por mês (R$)<input className="input input-bordered" name="amount" type="number" min="0.01" step="0.01" required /></label>
        </div>
        <div className="rounded-lg bg-base-200 p-3 text-sm">{finalMonth ? <>Serão geradas <strong>{months} {months === 1 ? 'mensalidade' : 'mensalidades'}</strong>, de {firstMonth.slice(5)}/{firstMonth.slice(0, 4)} até {finalMonth.slice(5)}/{finalMonth.slice(0, 4)}. Meses já lançados serão ignorados.</> : 'Informe um período válido.'} Nenhuma cobrança será enviada automaticamente.</div>
        {generateError && <p className="alert alert-error text-sm" role="alert">{generateError}</p>}
        <div className="modal-action"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setGenerating(false)}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Gerando...' : 'Gerar mensalidades'}</button></div>
      </form>
    </div></div>}
    <section className="card border border-base-300 bg-base-100"><div className="card-body flex-row flex-wrap items-center justify-between gap-4 p-5">
      <div><h2 className="card-title">Avisos de mensalidade</h2><p className="text-sm text-base-content/65">Prepare e registre uma simulação; nenhuma mensagem é enviada.</p></div>
      <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-outline" onClick={() => void openHistory()}><History size={17} /> Histórico de simulações</button><button type="button" className="btn btn-primary" onClick={() => { setNoticeError(''); setCopied(false); setPaymentId(''); setChannel('whatsapp'); setRecipient(''); setDraft(''); setNoticeOpen(true); }}><Send size={17} /> Preparar aviso</button></div>
    </div></section>
    {noticeOpen && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="notice-title"><div className="modal-box max-w-xl">
      <ModalHeader id="notice-title" title="Preparar aviso de mensalidade" description="A API local registra apenas uma simulação. Não há envio por WhatsApp ou e-mail." disabled={busy} onClose={() => setNoticeOpen(false)} />
      <form onSubmit={submitNotice} className="space-y-3">
        <label className="grid gap-1 text-sm">Mensalidade<select className="select select-bordered w-full" value={paymentId} onChange={(event) => choosePayment(event.target.value)} required><option value="">Selecione</option>{payments.filter((item) => !item.paidAt).map((item) => <option key={item.id} value={item.id}>{item.studentName} · {item.referenceMonth.slice(0, 7)}</option>)}</select></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">Canal<select className="select select-bordered w-full" value={channel} onChange={(event) => { const next = event.target.value; setChannel(next); setRecipient(contactFor(payments.find((item) => item.id === Number(paymentId)), next)); }}><option value="whatsapp">WhatsApp</option><option value="email">E-mail</option></select></label>
        <label className="grid gap-1 text-sm">{channel === 'email' ? 'E-mail do destinatário' : 'Telefone do destinatário'}<input className="input input-bordered w-full" value={recipient} onChange={(event) => setRecipient(event.target.value)} maxLength="254" required /></label></div>
        <label className="grid gap-1 text-sm">Mensagem<textarea className="textarea textarea-bordered w-full" rows="5" maxLength="4000" value={draft} onChange={(event) => { setDraft(event.target.value); setCopied(false); }} required /></label>
        <button className="btn btn-outline btn-sm self-start" type="button" disabled={!draft} onClick={() => void copyDraft()}><Copy size={15} /> Copiar texto</button>
        {copied && <p className="text-sm" role="status">Texto copiado. Nenhuma mensagem foi enviada.</p>}
        {noticeError && <p className="alert alert-error text-sm" role="alert">{noticeError}</p>}
        <div className="modal-action"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setNoticeOpen(false)}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Registrando...' : 'Registrar simulação'}</button></div>
      </form>
    </div></div>}
    {historyOpen && <div className="modal modal-open" role="dialog" aria-modal="true" aria-labelledby="notice-history-title"><div className="modal-box max-w-2xl">
      <ModalHeader id="notice-history-title" title="Histórico de simulações" description="Últimos 50 registros. Nenhuma mensagem foi enviada pelo sistema." onClose={() => setHistoryOpen(false)} />
      {historyLoading ? <p className="py-4">Carregando...</p> : historyError ? <div className="mt-4"><p className="alert alert-error" role="alert">{historyError}</p><button className="btn btn-outline btn-sm mt-2" onClick={() => void openHistory()}>Tentar novamente</button></div> : !notices.length ? <p className="py-4 text-sm text-base-content/60">Nenhuma simulação registrada.</p> : <div className="mt-4 divide-y divide-base-300">{notices.map((notice) => <details key={notice.id} className="py-3"><summary className="cursor-pointer text-sm"><strong>{notice.student_name}</strong> · {notice.reference_month.slice(0, 7)} · {notice.channel === 'email' ? 'E-mail' : 'WhatsApp'} · Simulado</summary><div className="mt-2 space-y-1 text-sm"><p>Destinatário: {notice.recipient}</p><p>Registrado em: {new Date(/[zZ]$|[+-]\d{2}:\d{2}$/.test(notice.created_at) ? notice.created_at : `${notice.created_at}Z`).toLocaleString('pt-BR')}</p><p className="whitespace-pre-wrap">{notice.message}</p></div></details>)}</div>}
      <div className="modal-action"><button className="btn btn-ghost" onClick={() => setHistoryOpen(false)}>Fechar</button></div>
    </div></div>}
  </div>;
}
