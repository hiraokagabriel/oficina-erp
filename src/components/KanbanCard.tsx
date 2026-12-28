import React, { useId, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { WorkOrder, OSStatus, STATUS_LABELS } from '../types';
import { KanbanCardMenu, KanbanCardActions } from './KanbanCardMenu';
import { Icon } from './ui/Icon';
import { photoCount } from '../services/photos';
import { DEFAULT_TARGET_MARGIN } from '../services/margin';
import { getMarginBadge } from '../services/marginView';
import { useDatabase } from '../context/DatabaseContext';
import { useToast } from '../context/ToastContext';
import { statusMoveNeedsInternet } from '../services/moneyOfflineView';
import { MONEY_OFFLINE_TOAST } from '../utils/cloudStatus';
import { ONLINE_ONLY_REASON } from './OnlineOnlyButton';
import { stageBadge } from '../services/osStage';
import { needsAdditionalApproval } from '../services/osApproval';
import { deliveryProgress, formatKm, nextStep, splitVehicle, statusClass } from '../services/kanbanCardView';

interface KanbanCardProps {
  os: WorkOrder;
  formatMoney: (val: number) => string;
  status: OSStatus;
  actions: KanbanCardActions;
  /** Mesmo handler do arrastar: o botão de próximo passo cai nos mesmos diálogos de finalização. */
  onStatusChange: (orderId: string, newStatus: OSStatus) => void;
  /** Dia de hoje ('AAAA-MM-DD'), calculado uma vez pelo quadro (string: não quebra o React.memo). */
  today: string;
  /** Selo de margem: só aparece se a oficina ligou a opção na Configuração. */
  showMargin?: boolean;
  isDragging?: boolean;
  /** Meta de margem global (%), das Configurações. */
  targetMargin?: number;
  /** Sem preço (Mecânico): some o total do cartão. Padrão: mostra. */
  showPrices?: boolean;
  /** Sem finalizar/arquivar (Mecânico): some o passo para Finalizado, o Ctrl+clique e as ações de arquivo. Padrão: pode. */
  canManage?: boolean;
  /** "Etapas e laudo" ligado: selo da etapa e ações de etapa e entrega. */
  stageFlow?: boolean;
}

const CARD_HELP =
  'Clique abre a OS. Clique direito ou botão "Mais": todas as ações. Ctrl+clique: finalizar rápido. ' +
  'Mover com o teclado: tecle M, use as setas e confirme com Enter.';

interface NextStepButtonProps {
  from: OSStatus;
  to: OSStatus;
  label: string;
  onStep: (to: OSStatus) => void;
  onPointerDown: (e: React.PointerEvent) => void;
}

/**
 * Botão de próximo passo. Modo nuvem sem internet e passo que mexe no caixa: mesmo estado visual de `OnlineOnlyButton`
 * (cinza, `aria-disabled`, motivo no leitor de tela); clicar só mostra o aviso. Consome o contexto aqui, não no cartão
 * (o cartão é memoizado). Modo arquivo: botão de sempre.
 */
const NextStepButton = ({ from, to, label, onStep, onPointerDown }: NextStepButtonProps) => {
  const offline = useDatabase().cloud?.online === false && statusMoveNeedsInternet(from, to);
  const { addToast } = useToast();
  const descId = useId();
  if (offline) {
    return (
      <>
        <button
          type="button"
          className="btn kcard-next btn-online-only"
          aria-disabled="true"
          aria-describedby={descId}
          title={ONLINE_ONLY_REASON}
          onPointerDown={onPointerDown}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); addToast(MONEY_OFFLINE_TOAST, 'info'); }}
        >
          {label}
          <Icon name="sem-internet" size={16} />
        </button>
        <span id={descId} className="sr-only">{ONLINE_ONLY_REASON}</span>
      </>
    );
  }
  return (
    <button
      type="button"
      className="btn kcard-next"
      onPointerDown={onPointerDown}
      onClick={(e) => {
        e.stopPropagation();
        if (e.detail > 1) return; // clique duplo: o 2º clique não avança
        onStep(to);
      }}
    >
      {label}
      <Icon name="proximo" size={16} />
    </button>
  );
};

export const KanbanCard = React.memo(({
  os,
  formatMoney,
  status,
  actions,
  onStatusChange,
  today,
  showMargin = false,
  isDragging: forcedDragging,
  targetMargin = DEFAULT_TARGET_MARGIN,
  showPrices = true,
  canManage = true,
  stageFlow = false,
}: KanbanCardProps) => {
  // Só abre com clique no "Mais" ou clique direito; o menu nem é montado enquanto está fechado.
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: os.id });

  // O dnd-kit põe aria-pressed/aria-disabled no wrapper, mas role="group" não os aceita: descartados.
  const { 'aria-pressed': _pressed, 'aria-disabled': _disabled, ...a11yAttributes } = attributes;
  const { onKeyDown: dndKeyDown, ...pointerListeners } = listeners ?? {};

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging || forcedDragging ? 9999 : 'auto',
  };

  const cardClassName = [
    'kanban-card',
    'kcard',
    `kcard--${statusClass(status)}`,
    isDragging && 'is-dragging',
    forcedDragging && 'is-overlay'
  ].filter(Boolean).join(' ');

  const marginBadge = showMargin ? getMarginBadge(os, targetMargin, formatMoney) : null;
  const delivery = deliveryProgress(os, today);
  const stage = stageFlow ? stageBadge(os) : null;
  const nextAllowed = nextStep(status);
  const step = nextAllowed && (canManage || nextAllowed.to !== 'FINALIZADO') ? nextAllowed : null;
  const { model, plate } = splitVehicle(os.vehicle);
  const km = formatKm(os.mileage);
  const technician = (os.technician || '').trim();
  const photoN = photoCount(os);
  const photoLabel = `${photoN} ${photoN === 1 ? 'foto' : 'fotos'}`;

  const handleClick = (e: React.MouseEvent) => {
    if (e.ctrlKey && canManage && status !== 'FINALIZADO' && actions.onQuickFinish) {
      e.preventDefault();
      e.stopPropagation();
      actions.onQuickFinish(os.id);
      return;
    }
    if ((e.target as HTMLElement).closest('button')) return;
    actions.onEdit(os);
  };

  // Enter/Espaço no cartão focado abrem a OS; o arraste por teclado começa com M (ver KanbanBoard).
  const handleKeyDown = (e: React.KeyboardEvent) => {
    dndKeyDown?.(e);
    if (e.target !== e.currentTarget || isDragging || forcedDragging) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      actions.onEdit(os);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuAt({ x: e.clientX, y: e.clientY });
  };

  // O clique que fecha o menu (listener de captura do ContextMenu) é o mesmo que chegaria aqui: sem esta marca, reabriria.
  const closedAtRef = useRef(0);
  const closeMenu = () => {
    closedAtRef.current = Date.now();
    setMenuAt(null);
  };

  const openMore = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (menuAt || Date.now() - closedAtRef.current < 250) {
      closeMenu();
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setMenuAt({ x: r.left, y: r.bottom + 4 });
  };

  // Botão não começa arraste: o clique é só do botão.
  const stopDrag = (e: React.PointerEvent) => e.stopPropagation();

  return (
    <>
      <div
        ref={setNodeRef}
        style={style}
        className="kcard-wrap"
        {...a11yAttributes}
        {...pointerListeners}
        role="group"
        aria-label={`OS ${os.osNumber}, ${os.clientName}, ${STATUS_LABELS[status]}`}
        onKeyDown={handleKeyDown}
      >
        <div
          className={cardClassName}
          title={CARD_HELP}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
        >
          <div className="kcard-top">
            <span className={`status-light status-light--${statusClass(status)}`}>
              {STATUS_LABELS[status]}
            </span>
            <span className="kcard-num">OS {os.osNumber}</span>
          </div>

          <div className="kcard-client" title={os.clientName}>{os.clientName}</div>

          <div className="kcard-vehicle">
            <span className="kcard-model" title={model}>{model}</span>
            {km && <span className="kcard-km">{km}</span>}
            {plate && <span className="kcard-plate" title="Placa">{plate}</span>}
          </div>

          {stage && (
            <span className={`stage-badge stage-badge--${stage.kind.toLowerCase().replace(/_/g, '-')}`}>{stage.label}</span>
          )}

          {stageFlow && showPrices && needsAdditionalApproval(os) && (
            <span className="stage-badge stage-badge--aguardando-aprovacao"><Icon name="alerta" size={14} /> Adicional sem aprovação</span>
          )}

          {delivery && (
            <div className={`kcard-due kcard-due--${delivery.level}`} title={delivery.title}>
              <Icon name={delivery.level === 'atrasada' ? 'alerta' : 'calendario'} size={14} />
              <span>{delivery.label}</span>
            </div>
          )}

          {(showPrices || marginBadge || photoN > 0 || technician) && (
          <div className="kcard-foot">
            {showPrices && <span className="kcard-total">{formatMoney(os.total)}</span>}
            {marginBadge && (
              <span
                className={`margin-badge margin-badge--${marginBadge.level.toLowerCase()}`}
                title={marginBadge.title}
              >
                {marginBadge.label}
              </span>
            )}
            {photoN > 0 && (
              <span className="kcard-photos" title={photoLabel}>
                <Icon name="camera" size={14} />
                <span aria-hidden="true">{photoN}</span>
                <span className="sr-only">{photoLabel}</span>
              </span>
            )}
            {technician && (
              <span className="kcard-tech" title={`Técnico: ${technician}`}>
                <Icon name="chave" size={14} />
                <span className="kcard-tech-name">{technician}</span>
              </span>
            )}
          </div>
          )}

          <div className="kcard-actions">
            {step && (
              <NextStepButton
                from={status}
                to={step.to}
                label={step.label}
                onStep={(to) => onStatusChange(os.id, to)}
                onPointerDown={stopDrag}
              />
            )}
            <button
              type="button"
              className="btn-secondary kcard-more"
              aria-haspopup="menu"
              aria-expanded={menuAt !== null}
              title="Editar, vistoria, imprimir, mostrar resumo ao cliente, WhatsApp, voltar, arquivar e excluir"
              onPointerDown={stopDrag}
              onClick={openMore}
            >
              <Icon name="processos" size={16} />
              Mais
            </button>
          </div>

          {delivery && delivery.level !== 'sem' && (
            <div className={`kcard-bar kcard-bar--${delivery.level}`} aria-hidden="true">
              <span style={{ width: `${delivery.pct}%` }} />
            </div>
          )}
        </div>
      </div>

      {menuAt && (
        <KanbanCardMenu
          os={os}
          status={status}
          actions={actions}
          x={menuAt.x}
          y={menuAt.y}
          onClose={closeMenu}
          canManage={canManage}
          showPrices={showPrices}
          stageFlow={stageFlow}
        />
      )}
    </>
  );
});
