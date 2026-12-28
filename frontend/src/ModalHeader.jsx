import { X } from './icons';

export default function ModalHeader({ id, title, description, onClose, disabled = false }) {
  return <div className="mb-5 flex items-start justify-between gap-4">
    <div className="min-w-0">
      <h2 id={id} className="text-xl font-bold">{title}</h2>
      {description && <p className="mt-1 text-sm text-base-content/65">{description}</p>}
    </div>
    <button type="button" className="btn btn-circle btn-ghost btn-sm shrink-0" onClick={onClose} disabled={disabled} aria-label="Fechar"><X size={18} /></button>
  </div>;
}
