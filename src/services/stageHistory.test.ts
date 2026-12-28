import { describe, expect, it } from 'vitest';
import { parseStageEvents, stageEventLine } from './stageHistory';

const local = (h: number) => new Date(2026, 11, 28, h, 5).toISOString();

describe('histórico de etapas', () => {
  it('mais novo primeiro, hora do aparelho quando veio, linha ruim fora', () => {
    const events = parseStageEvents([
      { id: 1, at: local(8), to_status: 'ORCAMENTO', to_stage: null, client_at: null },
      { id: 2, at: local(18), to_status: 'EM_SERVICO', to_stage: 'AGUARDANDO_PECA', client_at: local(10) },
      { id: 3, at: 'x', to_status: 'APROVADO' },
      null,
      { id: 4, at: local(20), to_status: 'APROVADO', client_at: local(9) },
    ]);
    expect(events.map(e => e.id)).toEqual([2, 4, 1]);
    expect(stageEventLine(events[0])).toEqual({ when: '28/12/2026 às 10:05', what: 'Em Serviço: Aguardando peça' });
    expect(stageEventLine(events[2])).toEqual({ when: '28/12/2026 às 08:05', what: 'Orçamento' });
  });
});
