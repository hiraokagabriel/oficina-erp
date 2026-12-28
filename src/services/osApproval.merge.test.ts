import { describe, expect, it } from 'vitest';
import type { OSStatus, WorkOrder } from '../types';
import { mergeOSRecord } from '../sync/mergeRecord';
import { declineItem, needsAdditionalApproval, registerApproval, restoreItem, unapprovedItems, type ApprovalResult } from './osApproval';
import { DECLINE_BLOCKED_MESSAGE, DECLINED_REMOVED_MESSAGE, RESTORED_TWICE_MESSAGE, conflictsMessage, mergeOSEdit } from './osEditMerge';

const NOW = '2026-12-28T12:00:00.000Z';
const part = { id: 'p1', description: 'Pastilha', price: 20000 };
const service = { id: 's1', description: 'Troca', price: 10000 };
const os = (extra: Partial<WorkOrder> = {}): WorkOrder => ({
  id: 'o1', osNumber: 1, vehicle: 'Gol', clientName: 'Ana', clientPhone: '', mileage: 0, status: 'ORCAMENTO' as OSStatus,
  parts: [part], services: [service], total: 30000, createdAt: NOW, ...extra,
});
const ok = (r: ApprovalResult): WorkOrder => { if (!r.ok) throw new Error(r.message); return r.os; };
const declined = (o: WorkOrder, id = 'p1') => ok(declineItem(o, id, { now: NOW }));
const merge = (opened: WorkOrder, edited: WorkOrder, current: WorkOrder) => {
  const r = mergeOSEdit({ opened, edited, current, drafts: undefined });
  if (!r.ok) throw new Error('excluída');
  return r;
};

describe('base antiga com id repetido', () => {
  const dup = os({ parts: [{ id: 'x', description: 'A', price: 100 }, { id: 'x', description: 'B', price: 200 }], services: [], total: 300 });
  it('recusar um não leva o outro', () => {
    const r = declined(dup, 'x');
    expect(r.parts.map(i => i.description)).toEqual(['B']);
    expect(r.total).toBe(200);
    expect(r.declinedItems).toHaveLength(1);
  });
});

describe('aviso do cartão', () => {
  const approved = ok(registerApproval(os(), { by: 'Ana', via: 'TELEFONE', now: NOW, newId: () => 'a1' }));
  const grown = { ...approved, parts: [...approved.parts, { id: 'p2', description: 'Disco', price: 5000 }] };
  it('só com adicional sem aval em OS em andamento', () => {
    expect(needsAdditionalApproval(approved)).toBe(false);
    expect(needsAdditionalApproval(grown)).toBe(true);
    expect(needsAdditionalApproval({ ...grown, status: 'FINALIZADO' })).toBe(false);
    expect(unapprovedItems(grown).map(i => i.id)).toEqual(['p2']);
  });
});

describe('fusão entre aparelhos', () => {
  const opened = os();
  it('os dois recusam o mesmo item: um registro, fora do total', () => {
    const r = merge(opened, declined(opened), ok(declineItem(opened, 'p1', { now: '2026-12-28T13:00:00.000Z' })));
    expect(r.base.declinedItems).toHaveLength(1);
    expect(r.base.parts).toEqual([]);
    expect(r.base.total).toBe(10000);
    expect(r.conflicts).not.toContain('itens recusados'); // só o carimbo difere
  });
  it('janela da OS aberta não desfaz a recusa de outro aparelho nem perde o digitado', () => {
    const edited = os({ publicNotes: 'digitado', parts: [{ ...part, price: 22000 }], total: 32000 });
    const r = merge(opened, edited, declined(opened));
    expect(r.base.parts).toEqual([]);
    expect(r.base.total).toBe(10000);
    expect(r.base.publicNotes).toBe('digitado');
    expect(conflictsMessage(r.conflicts)).toContain(DECLINED_REMOVED_MESSAGE);
  });
  it('janela aberta não desfaz a aprovação de outro aparelho', () => {
    const current = ok(registerApproval(opened, { by: 'Ana', via: 'PRESENCIAL', now: NOW, newId: () => 'a1' }));
    expect(merge(opened, os({ publicNotes: 'x' }), current).base.approvals).toHaveLength(1);
  });
  it('item devolvido em outro aparelho não some quando a janela muda os itens', () => {
    const was = declined(opened);
    const current = ok(restoreItem(was, 'p1'));
    const edited = { ...was, services: [{ ...service, price: 11000 }], parts: [{ id: 'p9', description: 'Filtro', price: 1000 }], total: 12000 };
    const r = merge(was, edited, current);
    expect(r.base.parts.map(i => i.id).sort()).toEqual(['p1-r', 'p9']);
    expect(r.base.declinedItems).toEqual([]);
    expect(r.base.total).toBe(32000);
  });
  const was = declined(opened);
  const restored = ok(restoreItem(was, 'p1'));
  it('os dois devolvem o mesmo item: um só', () => {
    const r = mergeOSRecord(was, restored, ok(restoreItem(was, 'p1')));
    expect(r?.value.parts.map(i => i.id)).toEqual(['p1-r']);
    expect(r?.value.total).toBe(30000);
    expect(r?.value.declinedItems).toEqual([]);
  });
  it('os dois devolvem e um finaliza: não duplica e avisa', () => {
    const current: WorkOrder = { ...restored, status: 'FINALIZADO', financialId: 'l1' };
    const r = mergeOSRecord(was, ok(restoreItem(was, 'p1')), current);
    expect(r?.value.parts).toEqual(restored.parts);
    expect(r?.value.total).toBe(30000);
    expect(conflictsMessage(r?.conflicts ?? [])).toContain(DECLINE_BLOCKED_MESSAGE);
  });
  it('devolução cujo id já saiu da OS finalizada também é barrada', () => {
    const current: WorkOrder = { ...was, status: 'FINALIZADO', financialId: 'l1' };
    const gone = { ...current, declinedItems: [] };
    const r = mergeOSRecord(was, restored, gone);
    expect(r?.value.parts).toEqual([]);
    expect(conflictsMessage(r?.conflicts ?? [])).toContain(DECLINE_BLOCKED_MESSAGE);
  });
  it('janela aberta: devolvido e outro recusado lá fora, original com preço digitado aqui: fica um só', () => {
    const disc = { id: 'p2', description: 'Disco', price: 5000 };
    const two = os({ parts: [part, disc], total: 35000 });
    const current = declined(ok(restoreItem(declined(two), 'p1')), 'p2');
    const edited = { ...two, parts: [{ ...part, price: 21000 }, disc], total: 36000 };
    const r = merge(two, edited, current);
    expect(r.base.parts).toEqual([{ ...part, id: 'p1-r', price: 21000 }]);
    expect(r.base.total).toBe(31000);
    expect(conflictsMessage(r.conflicts)).toContain(RESTORED_TWICE_MESSAGE);
  });
  it.each([
    ['recusou lá, devolveu aqui', restored, was],
    ['recusou aqui, devolveram lá', was, restored],
  ])('%s: não cobra, deixa um registro e avisa', (_n, value, server) => {
    const r = mergeOSRecord(opened, value, server);
    expect(r?.value.parts ?? server.parts).toEqual([]);
    expect(r?.value.total ?? server.total).toBe(10000);
    expect(r?.value.declinedItems?.map(d => d.id)).toEqual(['p1']);
    expect(conflictsMessage(r?.conflicts ?? [])).toContain(DECLINED_REMOVED_MESSAGE);
  });
  it('item antigo sem preço não gera total inválido', () => {
    const bare = { id: 'n1', description: 'Sem preço' } as WorkOrder['parts'][number];
    const old = os({ parts: [part, bare] });
    const r = merge(old, declined(old), { ...old, publicNotes: 'x' });
    expect(r.base.total).toBe(10000);
    expect(r.base.profit).toBe(10000);
  });
  it('recusa feita sem internet mantém o item que outro aparelho acrescentou', () => {
    const current = os({ parts: [part, { id: 'p2', description: 'Disco', price: 5000 }], total: 35000 });
    const r = mergeOSRecord(opened, declined(opened), current);
    expect(r?.value.parts.map(i => i.id)).toEqual(['p2']);
    expect(r?.value.total).toBe(15000);
  });
  it.each([
    ['com receita', { financialId: 'l1' }],
    ['finalizada', { status: 'FINALIZADO' as const }],
  ])('OS %s em outro aparelho: a recusa não entra e avisa', (_n, extra) => {
    const current = os(extra);
    const r = mergeOSRecord(opened, declined(opened), current);
    expect(r?.value.parts).toEqual([part]);
    expect(r?.value.total).toBe(30000);
    expect(r?.value.declinedItems ?? []).toEqual([]);
    expect(conflictsMessage(r?.conflicts ?? [])).toContain(DECLINE_BLOCKED_MESSAGE);
  });
});
