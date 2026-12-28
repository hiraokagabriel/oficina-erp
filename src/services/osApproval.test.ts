import { describe, expect, it } from 'vitest';
import type { OSStatus, WorkOrder } from '../types';
import { declineItem, itemChangeBlock, registerApproval, restoreItem, unapprovedItems, type ApprovalResult } from './osApproval';

const NOW = '2026-12-28T12:00:00.000Z';
const part = { id: 'p1', description: 'Pastilha', price: 20000, cost: 8000, category: 'FREIO' as const, catalogItemId: 'c1' };
const service = { id: 's1', description: 'Troca', price: 10000 };
const os = (extra: Partial<WorkOrder> = {}): WorkOrder => ({
  id: 'o1', osNumber: 1, vehicle: 'Gol', clientName: 'Ana', clientPhone: '', mileage: 0, status: 'ORCAMENTO' as OSStatus,
  parts: [part], services: [service], total: 30000, createdAt: NOW, ...extra,
});
const ok = (r: ApprovalResult): WorkOrder => { if (!r.ok) throw new Error(r.message); return r.os; };
const approve = (o: WorkOrder, id = 'a1') => registerApproval(o, { by: ' Ana ', via: 'WHATSAPP', now: NOW, newId: () => id });

describe('registrar aprovação', () => {
  it('a primeira leva todos os itens, sem custo', () => {
    const a = ok(approve(os())).approvals?.[0];
    expect(a).toEqual({ id: 'a1', at: NOW, kind: 'ORCAMENTO', by: 'Ana', via: 'WHATSAPP', total: 30000,
      items: [{ id: 'p1', description: 'Pastilha', price: 20000 }, { id: 's1', description: 'Troca', price: 10000 }] });
  });
  it('a seguinte é adicional e leva só o que é novo', () => {
    const first = ok(approve(os()));
    const grown = { ...first, services: [...first.services, { id: 's2', description: 'Alinhamento', price: 5000 }] };
    expect(unapprovedItems(grown).map(i => i.id)).toEqual(['s2']);
    const second = ok(approve(grown, 'a2'));
    expect(second.approvals?.[1]).toMatchObject({ kind: 'ADICIONAL', total: 5000 });
    expect(unapprovedItems(second)).toEqual([]);
    expect(approve(second, 'a3').ok).toBe(false);
  });
  it('preço acima do aprovado pede novo aval, com o preço cheio; baixar não', () => {
    const first = ok(approve(os()));
    const pricier = { ...first, parts: [{ ...part, price: 25000 }], services: [{ ...service, price: 9000 }] };
    expect(unapprovedItems(pricier).map(i => i.id)).toEqual(['p1']);
    const second = ok(approve(pricier, 'a2'));
    expect(second.approvals?.[1]).toMatchObject({ kind: 'ADICIONAL', total: 25000, items: [{ id: 'p1', price: 25000 }] });
    expect(unapprovedItems(second)).toEqual([]);
  });
  it('item sem preço conta como zero', () => {
    const bare = { id: 'n1', description: 'Sem preço' } as WorkOrder['parts'][number];
    const o = os({ parts: [bare, part] });
    expect(ok(approve(o)).approvals?.[0]).toMatchObject({ total: 30000 });
    const r = ok(declineItem(o, 'n1', { now: NOW }));
    expect(r.declinedItems?.[0].price).toBe(0);
    expect(ok(declineItem(o, 'p1', { now: NOW })).total).toBe(10000);
  });
  it('sem aprovação não há "adicional"; exige nome e itens', () => {
    expect(unapprovedItems(os())).toEqual([]);
    expect(registerApproval(os(), { by: '  ', via: 'TELEFONE', now: NOW, newId: () => 'x' }).ok).toBe(false);
    expect(approve(os({ parts: [], services: [], total: 0 })).ok).toBe(false);
  });
});

describe('recusar e devolver', () => {
  it('recusar tira do total e guarda sem custo, com o id do item', () => {
    const r = ok(declineItem(os({ totalCost: 8000 }), 'p1', { now: NOW, approvalId: 'a1' }));
    expect(r.parts).toEqual([]);
    expect(r.total).toBe(10000);
    expect(r.totalCost).toBe(0);
    expect(r.declinedItems).toEqual([{ id: 'p1', kind: 'part', description: 'Pastilha', price: 20000, category: 'FREIO', catalogItemId: 'c1', at: NOW, approvalId: 'a1' }]);
  });
  it('devolver recoloca no lugar certo, sem custo', () => {
    const r = ok(restoreItem(ok(declineItem(os(), 'p1', { now: NOW })), 'p1'));
    expect(r.parts).toEqual([{ id: 'p1-r',description: 'Pastilha', price: 20000, category: 'FREIO', catalogItemId: 'c1' }]);
    expect(r.total).toBe(30000);
    expect(r.declinedItems).toEqual([]);
  });
  it('item que não existe', () => {
    expect(declineItem(os(), 'x', { now: NOW }).ok).toBe(false);
    expect(restoreItem(os(), 'x').ok).toBe(false);
  });
  it('recusar e devolver de novo não repete id e cabe em 64 letras', () => {
    let o = os();
    const seen = ['p1'];
    for (let n = 0; n < 3; n++) {
      o = ok(restoreItem(ok(declineItem(o, seen[n], { now: NOW })), seen[n]));
      seen.push(o.parts[0].id);
    }
    expect(seen).toEqual(['p1', 'p1-r', 'p1-r2', 'p1-r3']);
    const long = `${'a'.repeat(61)}-p0`;
    const big = os({ parts: [{ ...part, id: long }] });
    const id = ok(restoreItem(ok(declineItem(big, long, { now: NOW })), long)).parts[0].id;
    expect(id).toHaveLength(64);
    expect(id.endsWith('-p0-r')).toBe(true);
  });
  it.each([
    ['finalizada', { status: 'FINALIZADO' as const }],
    ['arquivada', { status: 'ARQUIVADO' as const }],
    ['com receita', { financialId: 'l1' }],
    ['parcelada', { installmentConfig: { count: 2 } as unknown as WorkOrder['installmentConfig'] }],
  ])('bloqueado em OS %s', (_name, extra) => {
    const o = os({ ...extra, declinedItems: [{ id: 'd1', kind: 'part', description: 'x', price: 1, at: NOW }] });
    expect(itemChangeBlock(o)).not.toBeNull();
    expect(declineItem(o, 'p1', { now: NOW }).ok).toBe(false);
    expect(restoreItem(o, 'd1').ok).toBe(false);
  });
});
