import { STATUS_LABELS, type OSStatus, type OSStage } from '../types';
import { STAGE_LABELS } from './osStage';

// Histórico de etapas (`os_stage_events`, gravado pelo servidor). Puro: só lê as linhas e monta o texto.

export interface StageEvent {
  id: number;
  /** Hora do aparelho quando a etapa veio junto (vale para mudança feita sem internet); senão a do servidor. */
  at: string;
  status: string;
  stage: string | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const validDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(new Date(v).getTime());

/** Linhas do banco em eventos, do horário mais novo para o mais antigo. Linha ilegível é ignorada. */
export function parseStageEvents(rows: readonly unknown[]): StageEvent[] {
  const out: StageEvent[] = [];
  for (const r of rows) {
    if (!isObj(r) || typeof r.to_status !== 'string') continue;
    const at = validDate(r.client_at) ? r.client_at : r.at;
    if (!validDate(at)) continue;
    out.push({ id: Number(r.id), at, status: r.to_status, stage: typeof r.to_stage === 'string' ? r.to_stage : null });
  }
  // Pelo horário exibido (mudança feita sem internet chega depois ao servidor); empate: ordem de gravação.
  return out.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime() || b.id - a.id);
}

const two = (n: number): string => String(n).padStart(2, '0');

export function stageEventLine(e: StageEvent): { when: string; what: string } {
  const d = new Date(e.at);
  const status = STATUS_LABELS[e.status as OSStatus] ?? e.status;
  const stage = e.stage ? STAGE_LABELS[e.stage as OSStage] : undefined;
  return {
    when: `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} às ${two(d.getHours())}:${two(d.getMinutes())}`,
    what: stage ? `${status}: ${stage}` : status,
  };
}
