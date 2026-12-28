import type { OrderItem, OSApproval, OSDeclinedItem, WorkOrder } from '../types';
import { calculateFinancials } from '../utils/helpers';

// Aprovação do cliente, recusa e devolução de itens (docs/PLANO-ONDA1.md). Puro: relógio e ids vêm de fora.

export type ApprovalResult = { ok: true; os: WorkOrder } | { ok: false; message: string };

const fail = (message: string): ApprovalResult => ({ ok: false, message });

/** Recusar ou devolver item muda o total: proibido com receita lançada ou OS finalizada/arquivada. */
export function itemChangeBlock(os: WorkOrder): string | null {
  if (os.status === 'FINALIZADO' || os.status === 'ARQUIVADO') return 'A OS já foi finalizada ou arquivada. Os itens não podem mais mudar.';
  if (os.financialId || os.installmentConfig) return 'A OS já tem cobrança no Financeiro. Os itens não podem mais mudar.';
  return null;
}

const allItems = (os: WorkOrder): OrderItem[] => [...os.parts, ...os.services];
const priceOf = (i: OrderItem): number => i.price ?? 0; // item antigo ou da nuvem sem preço

/**
 * Itens que nenhuma aprovação cobre, ou cujo preço hoje passa o da última aprovação dele ("Adicional sem aprovação").
 * Sem aprovação registrada, não há adicional.
 */
export function unapprovedItems(os: WorkOrder): OrderItem[] {
  const approvals = os.approvals ?? [];
  if (approvals.length === 0) return [];
  const approved = new Map(approvals.flatMap(a => a.items.map(i => [i.id, i.price] as const))); // vale a última
  return allItems(os).filter(i => { const p = approved.get(i.id); return p === undefined || priceOf(i) > p; });
}

export interface ApprovalInput {
  by: string;
  via: OSApproval['via'];
  registeredBy?: string;
  now: string;
  newId: () => string;
}

/** A 1ª aprovação (orçamento) leva todos os itens; as seguintes (adicional) levam só o que ainda não foi aprovado. */
export function registerApproval(os: WorkOrder, input: ApprovalInput): ApprovalResult {
  const by = input.by.trim();
  if (!by) return fail('Informe quem aprovou.');
  const first = (os.approvals ?? []).length === 0;
  const items = first ? allItems(os) : unapprovedItems(os);
  if (items.length === 0) return fail(first ? 'A OS não tem itens para aprovar.' : 'Não há item novo para aprovar.');
  const approval: OSApproval = {
    id: input.newId(),
    at: input.now,
    kind: first ? 'ORCAMENTO' : 'ADICIONAL',
    by,
    via: input.via,
    ...(input.registeredBy ? { registeredBy: input.registeredBy } : {}),
    total: items.reduce((sum, i) => sum + priceOf(i), 0),
    items: items.map(i => ({ id: i.id, description: i.description, price: priceOf(i) })),
  };
  return { ok: true, os: { ...os, approvals: [...(os.approvals ?? []), approval] } };
}

function withItems(os: WorkOrder, parts: OrderItem[], services: OrderItem[], declinedItems: OSDeclinedItem[]): WorkOrder {
  const priced = (list: OrderItem[]): OrderItem[] => list.map(i => ({ ...i, price: priceOf(i) }));
  const fin = calculateFinancials(priced(parts), priced(services));
  return { ...os, parts, services, total: fin.totalRevenue, totalCost: fin.totalCost, profit: fin.profit, declinedItems };
}

/** O item sai da OS e do total. O custo não vai junto (a lista de recusados nunca leva custo). */
export function declineItem(os: WorkOrder, itemId: string, input: { now: string; approvalId?: string }): ApprovalResult {
  const blocked = itemChangeBlock(os);
  if (blocked) return fail(blocked);
  const part = os.parts.find(i => i.id === itemId);
  const item = part ?? os.services.find(i => i.id === itemId);
  if (!item) return fail('O item não está mais na OS.');
  const declined: OSDeclinedItem = {
    id: item.id,
    kind: part ? 'part' : 'service',
    description: item.description,
    price: priceOf(item),
    ...(item.category ? { category: item.category } : {}),
    ...(item.catalogItemId ? { catalogItemId: item.catalogItemId } : {}),
    at: input.now,
    ...(input.approvalId ? { approvalId: input.approvalId } : {}),
  };
  return {
    ok: true,
    os: withItems(os, os.parts.filter(i => i.id !== itemId), os.services.filter(i => i.id !== itemId),
      [...(os.declinedItems ?? []).filter(d => d.id !== itemId), declined]),
  };
}

/**
 * Devolve o item recusado à OS com id NOVO (o antigo pode ter custo e preço guardados em outros lugares) e sem custo
 * (precisa ser informado de novo). Por ser item novo, volta como "sem aprovação".
 */
export function restoreItem(os: WorkOrder, itemId: string, newId: () => string): ApprovalResult {
  const blocked = itemChangeBlock(os);
  if (blocked) return fail(blocked);
  const declined = (os.declinedItems ?? []).find(d => d.id === itemId);
  if (!declined) return fail('O item não está mais na lista de recusados.');
  const item: OrderItem = {
    id: newId(),
    description: declined.description,
    price: declined.price,
    ...(declined.category ? { category: declined.category } : {}),
    ...(declined.catalogItemId ? { catalogItemId: declined.catalogItemId } : {}),
  };
  return {
    ok: true,
    os: withItems(os,
      declined.kind === 'part' ? [...os.parts, item] : os.parts,
      declined.kind === 'service' ? [...os.services, item] : os.services,
      (os.declinedItems ?? []).filter(d => d.id !== itemId)),
  };
}
