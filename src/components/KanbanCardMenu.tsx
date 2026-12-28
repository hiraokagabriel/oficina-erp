import { useMemo } from 'react';
import { WorkOrder, OSStatus, OSStage } from '../types';
import { STAGE_LABELS, stageChoices, currentStage, canDeliver } from '../services/osStage';
import { ContextMenu, MenuItem } from './ContextMenu';
import { Icon } from './ui/Icon';
import { useDatabase } from '../context/DatabaseContext';
import { statusMoveNeedsInternet } from '../services/moneyOfflineView';
import { useIsPhoneLayout } from '../hooks/useIsPhoneLayout';
import { useToast } from '../context/ToastContext';

const PRINT_ON_DESKTOP = 'Imprimir: no computador';

declare global {
  interface Window {
    __TAURI__?: {
      shell: {
        open: (url: string) => Promise<void>;
      };
    };
  }
}

export interface KanbanCardActions {
  onRegress: (id: string) => void;
  onEdit: (os: WorkOrder) => void;
  onChecklist: (os: WorkOrder) => void;
  /** Janela Documentos (imprimir ou salvar PDF). `origin` = botão que abriu o menu, para devolver o foco ao fechar. */
  onDocuments: (os: WorkOrder, origin?: HTMLElement | null) => void;
  /** Resumo do serviço no Modo cliente (tela). */
  onShowClient?: (os: WorkOrder, origin?: HTMLElement | null) => void;
  onDelete: (os: WorkOrder) => void;
  onAdvance: (id: string) => void;
  onArchive?: (os: WorkOrder) => void;
  onRestore?: (os: WorkOrder) => void;
  onQuickFinish?: (id: string) => void;
  onStage?: (id: string, stage: OSStage | null) => void;
  /** Janela "Aprovação do cliente" (aval, recusa e devolução de itens). */
  onApproval?: (os: WorkOrder, origin?: HTMLElement | null) => void;
  onDelivery?: (id: string, delivered: boolean) => void;
}

export const openWhatsApp = async (os: WorkOrder) => {
  if (!os.clientPhone) return;

  let cleanPhone = os.clientPhone.replace(/\D/g, '');
  if (cleanPhone.startsWith('55')) cleanPhone = cleanPhone.substring(2);

  if (cleanPhone.length < 10) {
    alert(`Telefone inválido: ${os.clientPhone}\n\nPrecisa ter pelo menos 10 dígitos (DDD + número)`);
    return;
  }

  const message = encodeURIComponent(
    `Olá ${os.clientName}, tudo bem?\n\nEstamos entrando em contato da oficina sobre a OS #${os.osNumber} do seu ${os.vehicle}.`
  );

  const whatsappUrl = `https://wa.me/55${cleanPhone}?text=${message}`;

  if (window.__TAURI__?.shell?.open) {
    await window.__TAURI__.shell.open(whatsappUrl);
    return;
  }

  const newWindow = window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  if (!newWindow || newWindow.closed || typeof newWindow.closed === 'undefined') {
    try {
      await navigator.clipboard.writeText(whatsappUrl);
      alert(`Link copiado!\n\nCole no navegador:\n${whatsappUrl}`);
    } catch {
      prompt('Copie este link:', whatsappUrl);
    }
  }
};

const ic = (name: Parameters<typeof Icon>[0]['name']) => <Icon name={name} size={18} />;

interface KanbanCardMenuProps {
  os: WorkOrder;
  status: OSStatus;
  actions: KanbanCardActions;
  x: number;
  y: number;
  onClose: () => void;
  /** Papel que não finaliza nem arquiva (Mecânico) recebe o menu reduzido. Padrão: tudo (modo arquivo). */
  canManage?: boolean;
  /** Papel sem preços não vê "Mostrar ao cliente" nem a OS impressa. */
  showPrices?: boolean;
  /** "Etapas e laudo" ligado: mostra etapa e entrega. */
  stageFlow?: boolean;
}

/** Menu de ações do cartão. Só é montado enquanto está aberto (botão "Mais" ou clique direito). */
export const KanbanCardMenu = ({ os, status, actions, x, y, onClose, canManage = true, showPrices = true, stageFlow = false }: KanbanCardMenuProps) => {
  // Modo nuvem sem internet: o que mexe no caixa aparece cinza com o motivo (docs/NUVEM-UX.md 6.2). Modo arquivo: nunca.
  const cloud = useDatabase().cloud;
  const offline = cloud?.online === false;
  const phone = useIsPhoneLayout();
  const { addToast } = useToast();
  const items = useMemo(() => {
    const list: MenuItem[] = [
      { icon: ic('editar'), label: canManage ? 'Editar OS' : 'Abrir OS', onClick: () => actions.onEdit(os), variant: 'primary' },
      { icon: ic('prancheta'), label: 'Vistoria (Checklist de Inspeção)', onClick: () => actions.onChecklist(os) },
      { divider: true },
      // Celular: sem janela de impressão; o item fica travado e só avisa (docs/NUVEM-UX.md 8.2).
      phone
        ? { icon: ic('cadeado'), label: PRINT_ON_DESKTOP, onClick: () => addToast(PRINT_ON_DESKTOP, 'info') }
        : { icon: ic('imprimir'), label: showPrices ? 'Documentos...' : 'Imprimir vistoria', onClick: (origin) => actions.onDocuments(os, origin) },
    ];

    const setStageAction = actions.onStage;
    const delivery = actions.onDelivery;
    if (stageFlow) {
      const choices = stageChoices(os);
      const current = currentStage(os);
      if (setStageAction && choices.length > 0) {
        list.push({
          icon: ic('processos'),
          label: 'Mudar etapa',
          children: choices.map(id => ({
            icon: id === current ? ic('check') : undefined,
            label: `${id ? STAGE_LABELS[id] : 'Sem etapa'}${id === current ? ' (atual)' : ''}`,
            onClick: () => setStageAction(os.id, id),
          })),
        });
      }
      // Aprovação tem valores: só Dono e Recepção.
      const approval = actions.onApproval;
      if (approval && canManage && showPrices) {
        list.push({ icon: ic('check'), label: 'Aprovação do cliente', onClick: (origin) => approval(os, origin) });
      }
      // Entrega é da Recepção e do Dono (mesma régua de `canManage`).
      if (delivery && canManage && canDeliver(os)) {
        list.push({ icon: ic('check'), label: 'Marcar como entregue', onClick: () => delivery(os.id, true), variant: 'success' });
      } else if (delivery && canManage && os.deliveredAt) {
        list.push({ icon: ic('voltar'), label: 'Desfazer entrega', onClick: () => delivery(os.id, false) });
      }
    }

    const show = actions.onShowClient;
    if (show && showPrices) {
      list.push({ divider: true });
      list.push({ icon: ic('clientes'), label: 'Mostrar ao cliente', onClick: (origin) => show(os, origin) });
    }

    if (os.clientPhone) {
      list.push({ divider: true });
      list.push({ icon: ic('whatsapp'), label: 'Enviar WhatsApp', onClick: () => openWhatsApp(os), variant: 'success' });
    }

    list.push({ divider: true });

    if (status !== 'ARQUIVADO' && status !== 'ORCAMENTO' && (canManage || status !== 'FINALIZADO')) {
      list.push({ icon: ic('voltar'), label: 'Voltar situação', onClick: () => actions.onRegress(os.id), needsInternet: offline && statusMoveNeedsInternet(status, status === 'FINALIZADO' ? 'AGUARDANDO_PAGAMENTO' : status === 'AGUARDANDO_PAGAMENTO' ? 'EM_SERVICO' : 'ORCAMENTO') });
    }
    if (status !== 'ARQUIVADO' && status !== 'FINALIZADO' && (canManage || status !== 'AGUARDANDO_PAGAMENTO')) {
      list.push({ icon: ic('proximo'), label: 'Avançar situação', onClick: () => actions.onAdvance(os.id), needsInternet: offline && statusMoveNeedsInternet(status, status === 'ORCAMENTO' ? 'APROVADO' : status === 'APROVADO' ? 'EM_SERVICO' : status === 'EM_SERVICO' ? 'AGUARDANDO_PAGAMENTO' : 'FINALIZADO') });
    }

    if (canManage) {
      list.push({ divider: true });

      if (status === 'ARQUIVADO') {
        list.push({ icon: ic('voltar'), label: 'Restaurar OS', onClick: () => actions.onRestore?.(os), variant: 'success', needsInternet: offline });
      } else {
        list.push({ icon: ic('caixa'), label: 'Arquivar OS', onClick: () => actions.onArchive?.(os) });
      }

      list.push({ icon: ic('excluir'), label: 'Excluir Permanentemente', onClick: () => actions.onDelete(os), variant: 'danger', needsInternet: offline });
    }

    return list;
  }, [os, status, actions, canManage, showPrices, stageFlow, offline, phone, addToast]);

  return <ContextMenu x={x} y={y} items={items} onClose={onClose} />;
};
