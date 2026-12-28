import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { OrderItem, OSApproval, WorkOrder } from '../types';
import {
  declineItem, itemChangeBlock, lastApprovalIdFor, registerApproval, restoreItem, unapprovedItems, withUniqueItems,
  type ApprovalResult,
} from '../services/osApproval';
import { ADVANCES_EXCEED_MESSAGE } from '../services/osSave';
import { sumAdvances } from '../services/osRemaining';
import { generateId, Money } from '../utils/helpers';
import { formatDateOnly, parseDateFlexible } from '../utils/dates';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useTopmostEscape } from '../hooks/useTopmostEscape';
import { Icon } from '../components/ui/Icon';

const VIA_LABELS: Record<OSApproval['via'], string> = { PRESENCIAL: 'Pessoalmente', TELEFONE: 'Por telefone', WHATSAPP: 'Pelo WhatsApp' };

const day = (iso: string): string => formatDateOnly(parseDateFlexible(iso)).split('-').reverse().join('/');

interface Props {
  /** OS atual do banco (muda com a janela aberta quando outro aparelho grava). */
  os: WorkOrder;
  onClose: () => void;
  /** Aplica a mudança sobre a OS atual; `false` = não gravou (o motivo já foi mostrado). */
  onApply: (change: (os: WorkOrder) => ApprovalResult, done: string) => boolean;
  registeredBy: string;
  /** Quem vê custo é avisado de que o item devolvido volta sem ele. */
  canSeeCosts: boolean;
}

/** "Aprovação do cliente": registra o aval, recusa e devolve itens. As regras são de `services/osApproval.ts`. */
export function ApprovalModal({ os, onClose, onApply, registeredBy, canSeeCosts }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(true, ref);
  useTopmostEscape(true, onClose);
  // O foco entra na janela ao abrir (o menu do cartão pode tê-lo devolvido ao botão "Mais") e volta para ela quando o
  // botão usado some (recusar, devolver, registrar). Vai para a janela, não para um botão: Enter não dispara nada.
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => { if (document.activeElement === document.body) ref.current?.focus(); });
  const [by, setBy] = useState('');
  const [via, setVia] = useState<OSApproval['via']>('PRESENCIAL');
  const [error, setError] = useState('');

  const view = withUniqueItems(os);
  const items = [...view.parts, ...view.services];
  const approvals = view.approvals ?? [];
  const declined = view.declinedItems ?? [];
  const pending = unapprovedItems(view);
  const pendingIds = new Set(pending.map(i => i.id));
  const first = approvals.length === 0;
  const toApprove = first ? items : pending;
  const sum = (list: OrderItem[]): number => list.reduce((a, i) => a + (i.price ?? 0), 0);
  const blocked = itemChangeBlock(view);

  const register = (e: FormEvent) => {
    e.preventDefault();
    if (!by.trim()) { setError('Informe quem aprovou.'); return; }
    const id = generateId();
    const now = new Date().toISOString();
    const done = onApply(o => registerApproval(o, { by, via, registeredBy, now, newId: () => id }), 'Aprovação registrada.');
    if (done) { setBy(''); setError(''); }
  };

  const decline = (item: OrderItem) => {
    const price = item.price ?? 0;
    const question = `O cliente recusou "${item.description}" (${Money.format(price)})?\n\n`
      + `O item sai da OS e o total passa para ${Money.format(sum(items) - price)}.`;
    if (!confirm(question)) return;
    const now = new Date().toISOString();
    onApply(o => declineItem(o, item.id, { now, approvalId: lastApprovalIdFor(o, item.id) }), 'Item recusado. Ele saiu da OS e do total.');
  };

  const restore = (itemId: string) => {
    onApply(o => restoreItem(o, itemId),
      canSeeCosts ? 'Item devolvido para a OS, sem o custo. Edite a OS para informar o custo de novo.' : 'Item devolvido para a OS.');
  };

  return (
    <div className="modal-overlay choice-overlay">
      <div className="modal-content appr" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="appr-title">
        <header className="appr-head">
          <h2 id="appr-title" className="modal-title">Aprovação do cliente</h2>
          <button type="button" className="btn-secondary appr-btn" onClick={onClose}>
            <Icon name="fechar" size={18} /> Fechar
          </button>
        </header>
        <p className="appr-sub">OS {view.osNumber} · {view.clientName} · {view.vehicle}</p>

        {!first && pending.length > 0 && (
          <p className="osm-note osm-note--warn" role="status">
            <Icon name="alerta" size={16} />
            <span>Adicional sem aprovação: {pending.length} {pending.length === 1 ? 'item' : 'itens'}, {Money.format(sum(pending))}.</span>
          </p>
        )}
        {sumAdvances(view) > view.total && (
          <p className="osm-note osm-note--warn" role="status"><Icon name="alerta" size={16} /> <span>{ADVANCES_EXCEED_MESSAGE}</span></p>
        )}

        <section aria-labelledby="appr-h-items">
          <h3 id="appr-h-items" className="appr-h">Itens da OS · {Money.format(view.total)}</h3>
          {blocked && items.length > 0 && <p className="appr-hint">{blocked}</p>}
          {items.length === 0 ? <p className="appr-hint">Nenhum item na OS. Edite a OS para incluir peças e serviços.</p> : (
            <ul className="appr-list">
              {items.map(i => (
                <li key={i.id}>
                  <div className="appr-item">
                    <span className="appr-desc">{i.description}</span>
                    <span className="appr-meta">
                      {i.price ? Money.format(i.price) : 'Sem preço'}
                      {!first && ` · ${pendingIds.has(i.id) ? 'Sem aprovação' : 'Aprovado'}`}
                    </span>
                  </div>
                  {!blocked && (
                    <button type="button" className="btn-secondary appr-btn" onClick={() => decline(i)} aria-label={`Cliente recusou ${i.description}`}>
                      <Icon name="fechar" size={16} /> Cliente recusou
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {toApprove.length > 0 ? (
          <form className="appr-form" onSubmit={register} aria-labelledby="appr-h-register">
            <h3 id="appr-h-register" className="appr-h">{first ? 'Registrar aprovação do orçamento' : 'Registrar aprovação do adicional'}</h3>
            <p className="appr-hint">
              {toApprove.length} {toApprove.length === 1 ? 'item' : 'itens'}, {Money.format(sum(toApprove))}.
              {toApprove.some(i => !i.price) && ' Há item sem preço.'}
            </p>
            <div className="form-group">
              <label className="form-label" htmlFor="appr-by">Quem aprovou?</label>
              <input id="appr-by" className="form-input" value={by} onChange={e => { setBy(e.target.value); setError(''); }}
                aria-invalid={error ? true : undefined} aria-describedby={error ? 'appr-by-error' : undefined} />
              {error && <p id="appr-by-error" className="field-error" role="alert">{error}</p>}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="appr-via">Como aprovou?</label>
              <select id="appr-via" className="form-input" value={via} onChange={e => setVia(e.target.value as OSApproval['via'])}>
                {(Object.keys(VIA_LABELS) as OSApproval['via'][]).map(v => <option key={v} value={v}>{VIA_LABELS[v]}</option>)}
              </select>
            </div>
            <button type="submit" className="btn btn-success appr-btn">
              <Icon name="check" size={18} /> Registrar aprovação
            </button>
          </form>
        ) : items.length > 0 && <p className="appr-hint">Todos os itens já foram aprovados.</p>}

        {declined.length > 0 && (
          <section aria-labelledby="appr-h-declined">
            <h3 id="appr-h-declined" className="appr-h">Recusados pelo cliente</h3>
            {canSeeCosts && !blocked && <p className="appr-hint">O item devolvido volta sem o custo.</p>}
            <ul className="appr-list">
              {declined.map(d => (
                <li key={d.id}>
                  <div className="appr-item">
                    <span className="appr-desc">{d.description}</span>
                    <span className="appr-meta">{Money.format(d.price)} · recusado em {day(d.at)}</span>
                  </div>
                  {!blocked && (
                    <button type="button" className="btn-secondary appr-btn" onClick={() => restore(d.id)} aria-label={`Devolver ${d.description} para a OS`}>
                      <Icon name="voltar" size={16} /> Devolver para a OS
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {approvals.length > 0 && (
          <section aria-labelledby="appr-h-history">
            <h3 id="appr-h-history" className="appr-h">Aprovações registradas</h3>
            <ul className="appr-list">
              {approvals.map(a => (
                <li key={a.id}>
                  <div className="appr-item">
                    <span className="appr-desc">{a.kind === 'ORCAMENTO' ? 'Orçamento' : 'Adicional'} · {Money.format(a.total)}</span>
                    <span className="appr-meta">
                      {day(a.at)} · aprovado por {a.by}, {VIA_LABELS[a.via]?.toLowerCase()}
                      {a.registeredBy && ` · anotado por ${a.registeredBy}`}
                    </span>
                    <span className="appr-meta">{a.items.map(i => i.description).join(', ')}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
