import { describe, expect, it } from 'vitest';
import { applyFieldSave, type FieldSaveInput } from './fieldOSSave';
import type { OSPhoto, WorkOrder } from '../types';

const photo = (id: string): OSPhoto => ({ id, createdAt: '2026-03-01T12:00:00.000Z' });
const os = (over: Partial<WorkOrder> = {}): WorkOrder => ({
  id: 'os1', osNumber: 7, vehicle: 'Gol - AAA-0001', clientName: 'Cliente Teste', clientPhone: '1', mileage: 100,
  clientId: 'c1', vehicleId: 'v1', technicianId: 't1', technician: 'Zé',
  status: 'EM_SERVICO', parts: [{ id: 'p1', description: 'Filtro', price: 5000, cost: 2000 }],
  services: [{ id: 's1', description: 'Troca', price: 10000 }], total: 15000, totalCost: 2000,
  createdAt: '2026-01-10T12:00:00.000Z', publicNotes: 'nota', financialId: 'f1',
  advances: [{ id: 'a1', amount: 3000, date: '2026-03-01T12:00:00.000Z', entryId: 'e1' }], ...over,
});

/** Salva como se a janela tivesse aberto a própria OS atual. */
const save = (cur: WorkOrder, input: Omit<FieldSaveInput, 'opened'>) => applyFieldSave(cur, { opened: cur, ...input });

describe('applyFieldSave', () => {
  it('só o texto mudou: km e foto de outro aparelho ficam', () => {
    const opened = os({ photos: [photo('f1')] });
    const current = os({ mileage: 900, photos: [photo('f1'), photo('f9')] });
    const out = applyFieldSave(current, { opened, mileage: 100, photos: [photo('f1')], texts: { complaint: 'Barulho' } }).os;
    expect(out).toMatchObject({ mileage: 900, complaint: 'Barulho' });
    expect(out.photos?.map(p => p.id)).toEqual(['f1', 'f9']);
  });
  it('remoção e acréscimo daqui valem sobre a lista atual', () => {
    const opened = os({ photos: [photo('f1'), photo('f2')] });
    const current = os({ photos: [photo('f1'), photo('f2'), photo('f9')] });
    const r = applyFieldSave(current, { opened, mileage: 120, photos: [photo('f2'), photo('f3')] });
    expect(r.os.mileage).toBe(120);
    expect(r.os.photos?.map(p => p.id)).toEqual(['f2', 'f9', 'f3']);
  });
  it('muda só a quilometragem; o resto fica idêntico', () => {
    const cur = os();
    const out = save(cur, { mileage: 250 }).os;
    expect(out.mileage).toBe(250);
    expect({ ...out, mileage: 100 }).toEqual(cur);
    expect(out.parts).toBe(cur.parts);
    expect(out.services).toBe(cur.services);
    expect(out.advances).toBe(cur.advances);
    expect(out.total).toBe(15000);
  });
  it('não altera o objeto de entrada', () => {
    const cur = os();
    const snapshot = JSON.stringify(cur);
    save(cur, { mileage: 1, photos: [photo('f1')] }).os;
    expect(JSON.stringify(cur)).toBe(snapshot);
  });
  it('fotos do rascunho substituem as da OS; lista vazia remove o campo', () => {
    const cur = os({ photos: [photo('f1'), photo('f2')] });
    expect(save(cur, { mileage: 100, photos: [photo('f1'), photo('f3')] }).os.photos?.map(p => p.id)).toEqual(['f1', 'f3']);
    expect('photos' in save(cur, { mileage: 100, photos: [] })).toBe(false);
  });
  it('sem lista de fotos mantém as da OS', () => {
    const cur = os({ photos: [photo('f1')] });
    expect(save(cur, { mileage: 100 }).os.photos).toEqual([photo('f1')]);
  });
  it('limita a 20 fotos', () => {
    const many = Array.from({ length: 25 }, (_, i) => photo(`f${i}`));
    expect(save(os(), { mileage: 1, photos: many }).os.photos).toHaveLength(20);
  });
  it('km inválida (NaN, negativa) mantém a da OS; fracionária arredonda para baixo', () => {
    expect(save(os(), { mileage: Number.NaN }).os.mileage).toBe(100);
    expect(save(os(), { mileage: -5 }).os.mileage).toBe(100);
    expect(save(os(), { mileage: 10.9 }).os.mileage).toBe(10);
  });
  it('status e vistoria de outro PC ficam como estão no banco', () => {
    const cur = os({ status: 'AGUARDANDO_PAGAMENTO' });
    expect(save(cur, { mileage: 5 }).os.status).toBe('AGUARDANDO_PAGAMENTO');
  });
});
