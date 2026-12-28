import { describe, expect, it } from 'vitest';
import type { OSStatus, WorkOrder } from '../types';
import {
  allowedStages, canDeliver, currentStage, defaultStage, isDelivered, markDelivered, matchesStageFilter,
  setStage, stageBadge, stageChoices, stageReset, undoDelivery,
} from './osStage';

const NOW = '2026-12-28T12:00:00.000Z';
const os = (status: OSStatus, extra: Partial<WorkOrder> = {}): WorkOrder => ({
  id: 'o1', osNumber: 1, vehicle: 'Gol - ABC1D23', clientName: 'Ana', clientPhone: '', mileage: 0,
  status, parts: [], services: [], total: 0, createdAt: NOW, ...extra,
});
const item = { id: 'i1', description: 'Filtro', price: 100 };

describe('etapa atual', () => {
  it('padrão por status', () => {
    expect(defaultStage(os('ORCAMENTO'))).toBe('AGUARDANDO_DIAGNOSTICO');
    expect(defaultStage(os('ORCAMENTO', { services: [item] }))).toBe('AGUARDANDO_APROVACAO');
    expect(defaultStage(os('APROVADO'))).toBeNull();
    expect(defaultStage(os('EM_SERVICO'))).toBe('EM_EXECUCAO');
    expect(defaultStage(os('AGUARDANDO_PAGAMENTO'))).toBe('PRONTO_ENTREGA');
    expect(defaultStage(os('FINALIZADO'))).toBeNull();
    expect(defaultStage(os('ARQUIVADO'))).toBeNull();
  });

  it('marca só vale no status em que foi feita e se couber nele', () => {
    const stage = { status: 'EM_SERVICO' as const, id: 'AGUARDANDO_PECA' as const, at: NOW };
    expect(currentStage(os('EM_SERVICO', { stage }))).toBe('AGUARDANDO_PECA');
    expect(currentStage(os('APROVADO', { stage }))).toBeNull();
    expect(currentStage(os('EM_SERVICO', { stage: { ...stage, id: 'PRONTO_ENTREGA' } }))).toBe('EM_EXECUCAO');
    expect(currentStage(os('EM_SERVICO', { stage: null }))).toBe('EM_EXECUCAO');
  });

  it('etapas permitidas e opções de escolha', () => {
    expect(allowedStages('FINALIZADO')).toEqual([]);
    expect(stageChoices(os('APROVADO'))).toEqual([null, 'AGUARDANDO_PECA']);
    expect(stageChoices(os('ORCAMENTO'))).toEqual(['AGUARDANDO_DIAGNOSTICO', 'AGUARDANDO_APROVACAO']);
    expect(stageChoices(os('AGUARDANDO_PAGAMENTO'))).toEqual([]);
    expect(stageChoices(os('ARQUIVADO'))).toEqual([]);
  });
});

describe('mudar etapa', () => {
  it('grava status, etapa e hora', () => {
    expect(setStage(os('EM_SERVICO'), 'EM_CONFERENCIA', NOW)).toEqual({ stage: { status: 'EM_SERVICO', id: 'EM_CONFERENCIA', at: NOW } });
  });
  it('não muda o que já é nem aceita etapa de outro status', () => {
    expect(setStage(os('EM_SERVICO'), 'EM_EXECUCAO', NOW)).toEqual({});
    expect(setStage(os('APROVADO'), 'EM_CONFERENCIA', NOW)).toEqual({});
    expect(setStage(os('FINALIZADO'), null, NOW)).toEqual({});
  });
  it('tirar a etapa grava null', () => {
    const stage = { status: 'APROVADO' as const, id: 'AGUARDANDO_PECA' as const, at: NOW };
    expect(setStage(os('APROVADO', { stage }), null, NOW)).toEqual({ stage: null });
  });
  it('mudança de status zera a etapa velha', () => {
    const stage = { status: 'APROVADO' as const, id: 'AGUARDANDO_PECA' as const, at: NOW };
    expect(stageReset({ stage }, 'EM_SERVICO')).toEqual({ stage: null });
    expect(stageReset({}, 'EM_SERVICO')).toEqual({});
  });
});

describe('entrega', () => {
  it('ida e volta: voltar para a oficina apaga a entrega; arquivar e receber não', () => {
    const delivered = { deliveredAt: NOW };
    for (const s of ['ORCAMENTO', 'APROVADO', 'EM_SERVICO'] as const) expect(stageReset(delivered, s)).toEqual({ deliveredAt: null });
    for (const s of ['AGUARDANDO_PAGAMENTO', 'FINALIZADO', 'ARQUIVADO'] as const) expect(stageReset(delivered, s)).toEqual({});
    expect(stageReset({ deliveredAt: null }, 'EM_SERVICO')).toEqual({});
    const start = os('AGUARDANDO_PAGAMENTO', delivered);
    const back = { ...start, status: 'EM_SERVICO' as const, ...stageReset(start, 'EM_SERVICO') };
    const again = { ...back, status: 'AGUARDANDO_PAGAMENTO' as const, ...stageReset(back, 'AGUARDANDO_PAGAMENTO') };
    expect(again.deliveredAt).toBeNull();
    expect(canDeliver(again)).toBe(true);
    expect(stageBadge(again)?.kind).toBe('PRONTO_ENTREGA');
  });
  it('só onde o serviço acabou, uma vez, e desfaz com null', () => {
    expect(canDeliver(os('EM_SERVICO'))).toBe(false);
    expect(markDelivered(os('EM_SERVICO'), NOW)).toEqual({});
    expect(markDelivered(os('AGUARDANDO_PAGAMENTO'), NOW)).toEqual({ deliveredAt: NOW });
    expect(markDelivered(os('FINALIZADO', { deliveredAt: NOW }), NOW)).toEqual({});
    expect(undoDelivery(os('FINALIZADO', { deliveredAt: NOW }))).toEqual({ deliveredAt: null });
    expect(undoDelivery(os('FINALIZADO'))).toEqual({});
  });
  it('OS que voltou para a oficina mostra a etapa, não "Entregue"', () => {
    expect(isDelivered(os('EM_SERVICO', { deliveredAt: NOW }))).toBe(false);
    expect(stageBadge(os('EM_SERVICO', { deliveredAt: NOW }))?.kind).toBe('EM_EXECUCAO');
  });
});

describe('selo e filtro', () => {
  it('entregue tem a data e sai de "Pronto para entrega"', () => {
    const delivered = os('AGUARDANDO_PAGAMENTO', { deliveredAt: new Date(2026, 0, 5, 12).toISOString() });
    expect(stageBadge(delivered)).toEqual({ kind: 'ENTREGUE', label: 'Entregue em 05/01' });
    expect(matchesStageFilter(delivered, 'PRONTO_ENTREGA')).toBe(false);
    expect(matchesStageFilter(delivered, 'ENTREGUE')).toBe(true);
  });
  it('sem etapa não tem selo; "Todas" aceita tudo', () => {
    expect(stageBadge(os('APROVADO'))).toBeNull();
    expect(matchesStageFilter(os('APROVADO'), 'ALL')).toBe(true);
    expect(matchesStageFilter(os('APROVADO'), 'EM_EXECUCAO')).toBe(false);
  });
});
