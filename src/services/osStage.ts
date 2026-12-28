import type { OSStage, OSStatus, WorkOrder } from '../types';

// Etapa do manual (`WorkOrder.stage`) e entrega (`deliveredAt`). Pura. As colunas do quadro são o status; a etapa é
// um detalhe dentro dele e só vale se `stage.status === status`.

export const STAGE_LABELS: Record<OSStage, string> = {
  AGUARDANDO_DIAGNOSTICO: 'Aguardando diagnóstico',
  AGUARDANDO_APROVACAO: 'Aguardando aprovação',
  AGUARDANDO_PECA: 'Aguardando peça',
  EM_EXECUCAO: 'Em execução',
  EM_CONFERENCIA: 'Em conferência',
  PRONTO_ENTREGA: 'Pronto para entrega',
};

export const ALL_STAGES = Object.keys(STAGE_LABELS) as OSStage[];

const ALLOWED: Record<OSStatus, readonly OSStage[]> = {
  ORCAMENTO: ['AGUARDANDO_DIAGNOSTICO', 'AGUARDANDO_APROVACAO'],
  APROVADO: ['AGUARDANDO_PECA'],
  EM_SERVICO: ['EM_EXECUCAO', 'AGUARDANDO_PECA', 'AGUARDANDO_APROVACAO', 'EM_CONFERENCIA'],
  AGUARDANDO_PAGAMENTO: ['PRONTO_ENTREGA'],
  FINALIZADO: [],
  ARQUIVADO: [],
};

type Items = Pick<WorkOrder, 'status' | 'parts' | 'services'>;
type Staged = Items & Pick<WorkOrder, 'stage'>;

export const allowedStages = (status: OSStatus): readonly OSStage[] => ALLOWED[status];

/** Etapa que vale quando nada foi marcado. */
export function defaultStage(os: Items): OSStage | null {
  switch (os.status) {
    case 'ORCAMENTO': return (os.parts?.length ?? 0) + (os.services?.length ?? 0) > 0 ? 'AGUARDANDO_APROVACAO' : 'AGUARDANDO_DIAGNOSTICO';
    case 'EM_SERVICO': return 'EM_EXECUCAO';
    case 'AGUARDANDO_PAGAMENTO': return 'PRONTO_ENTREGA';
    default: return null;
  }
}

export function currentStage(os: Staged): OSStage | null {
  const mark = os.stage;
  return mark && mark.status === os.status && ALLOWED[os.status].includes(mark.id) ? mark.id : defaultStage(os);
}

/** Opções que a pessoa pode escolher. `null` = "Sem etapa" (só onde o padrão é nenhuma). Menos de 2 = sem escolha. */
export function stageChoices(os: Items): (OSStage | null)[] {
  const list: (OSStage | null)[] = [...ALLOWED[os.status]];
  if (list.length > 0 && defaultStage(os) === null) list.unshift(null);
  return list.length > 1 ? list : [];
}

/** O que gravar para mudar a etapa; `{}` se não muda nada ou se a etapa não cabe no status. */
export function setStage(os: Staged, id: OSStage | null, now: string): Pick<WorkOrder, 'stage'> | Record<string, never> {
  if (!stageChoices(os).includes(id) || currentStage(os) === id) return {};
  return { stage: id === null ? null : { status: os.status, id, at: now } };
}

/**
 * Para somar a toda mudança de status: a etapa de outro status é gravada como `null` (senão voltaria a valer quando a
 * OS retornasse àquele status). Também zera a entrega quando a OS volta para a oficina (`backInShop`). Só quando a chave
 * existe com valor; não inventa o campo.
 */
export const stageReset = (os: Pick<WorkOrder, 'stage' | 'deliveredAt'>, status: OSStatus): { stage?: null; deliveredAt?: null } => ({
  ...(os.stage && os.stage.status !== status ? { stage: null } : {}),
  ...(os.deliveredAt && backInShop(status) ? { deliveredAt: null } : {}),
});

/** Status em que o carro está na oficina: não há entrega. */
export const backInShop = (status: OSStatus): boolean =>
  status === 'ORCAMENTO' || status === 'APROVADO' || status === 'EM_SERVICO';

// ---------- entrega (separada do pagamento) ----------

const DELIVERABLE: readonly OSStatus[] = ['AGUARDANDO_PAGAMENTO', 'FINALIZADO'];

type Delivery = Pick<WorkOrder, 'status' | 'deliveredAt'>;

export const canDeliver = (os: Delivery): boolean => DELIVERABLE.includes(os.status) && !os.deliveredAt;

export const markDelivered = (os: Delivery, now: string): { deliveredAt?: string } =>
  canDeliver(os) ? { deliveredAt: now } : {};

/** Desfazer grava `null` (a chave nunca é omitida: o servidor copiaria o valor antigo de volta). */
export const undoDelivery = (os: Delivery): { deliveredAt?: null } => (os.deliveredAt ? { deliveredAt: null } : {});

/** Carro entregue: só conta onde o serviço já acabou (OS que voltou para a oficina mostra a etapa de novo). */
export const isDelivered = (os: Delivery): boolean =>
  !!os.deliveredAt && (DELIVERABLE.includes(os.status) || os.status === 'ARQUIVADO');

// ---------- selo e filtro ----------

export type StageFilter = 'ALL' | OSStage | 'ENTREGUE';

const shortDay = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Selo do cartão e da linha de Processos; `null` = nada a mostrar. */
export function stageBadge(os: Staged & Delivery): { kind: OSStage | 'ENTREGUE'; label: string } | null {
  if (isDelivered(os)) {
    const day = shortDay(os.deliveredAt ?? '');
    return { kind: 'ENTREGUE', label: day ? `Entregue em ${day}` : 'Entregue' };
  }
  const id = currentStage(os);
  return id ? { kind: id, label: STAGE_LABELS[id] } : null;
}

export const matchesStageFilter = (os: Staged & Delivery, filter: StageFilter): boolean =>
  filter === 'ALL' || stageBadge(os)?.kind === filter;
