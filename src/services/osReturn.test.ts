import { describe, expect, it } from 'vitest';
import type { WorkOrder } from '../types';
import { suggestReturnOrigins } from './osReturn';

const os = (id: string, day: number, extra: Partial<WorkOrder> = {}): WorkOrder => ({
  id, osNumber: day, vehicle: 'Gol - ABC1D23', clientName: 'Ana', clientPhone: '', mileage: 0, status: 'FINALIZADO',
  parts: [], services: [], total: 0, createdAt: `2026-12-${String(day).padStart(2, '0')}T12:00:00.000Z`, ...extra,
});

describe('OS anterior do mesmo veículo', () => {
  const current = os('atual', 20, { status: 'ORCAMENTO' });
  const ids = (list: WorkOrder[], c = current) => suggestReturnOrigins(c, list).map(o => o.id);

  it('mais recente primeiro, sem a própria, sem posteriores', () => {
    expect(ids([os('a', 1), os('b', 10), current, os('c', 25)])).toEqual(['b', 'a']);
  });
  it('placa manda, mesmo com outro dono ou outra escrita', () => {
    expect(ids([os('a', 1, { clientName: 'Beto', vehicle: 'VW Gol abc-1d23' })])).toEqual(['a']);
    expect(ids([os('a', 1, { vehicle: 'Gol - XYZ9999', vehicleId: 'v1' })], { ...current, vehicleId: 'v1' })).toEqual([]);
  });
  it('sem placa: mesmo veículo do mesmo cliente', () => {
    const c = os('atual', 20, { vehicle: 'Gol' });
    expect(ids([os('a', 1, { vehicle: 'gol' }), os('b', 2, { vehicle: 'Gol', clientName: 'Beto' })], c)).toEqual(['a']);
  });
  it('só OS com serviço feito', () => {
    expect(ids([
      os('orc', 1, { status: 'ORCAMENTO' }), os('exec', 2, { status: 'EM_SERVICO' }), os('arq', 3, { status: 'ARQUIVADO' }),
      os('pago', 4, { status: 'ARQUIVADO', financialId: 'l' }), os('quitada', 6, { status: 'ARQUIVADO', paymentDate: '2026-12-06' }), os('pag', 5, { status: 'AGUARDANDO_PAGAMENTO' }),
    ])).toEqual(['quitada', 'pag', 'pago']);
  });
});
