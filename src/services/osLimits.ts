import type { WorkOrder } from '../types';
import { stable } from '../utils/merge3';

// Limites do que o Mecânico grava: os mesmos de `app.guard_work_orders`
// (supabase/migrations/20261228120000_os_etapas.sql). Mudou lá, mude aqui. Puro. O texto nunca é cortado.

export const STAGE_MAX_BYTES = 300;
export const COMPLAINT_MAX_CHARS = 4000;
export const DIAGNOSIS_MAX_BYTES = 16000;

/** Tamanho em bytes como o Postgres mede um objeto plano (`octet_length(jsonb::text)`): há um espaço após ':' e ','. */
export function jsonbBytes(v: unknown): number {
  const json = JSON.stringify(v ?? null);
  const keys = v && typeof v === 'object' ? Object.keys(JSON.parse(json) as object).length : 0;
  return new TextEncoder().encode(json).length + (keys > 0 ? keys * 2 - 1 : 0);
}

type LimitedFields = Pick<WorkOrder, 'stage' | 'complaint' | 'diagnosis'>;

/** Mensagem se algum campo que MUDOU passou do limite; `null` se pode salvar. */
export function fieldLimitError(before: LimitedFields, after: LimitedFields): string | null {
  const changed = (k: 'stage' | 'complaint' | 'diagnosis'): boolean => stable(before[k] ?? null) !== stable(after[k] ?? null);
  if (changed('complaint') && [...(after.complaint ?? '')].length > COMPLAINT_MAX_CHARS) {
    return `A queixa passou de ${COMPLAINT_MAX_CHARS} letras. Resuma o texto e salve de novo.`;
  }
  if (changed('diagnosis') && after.diagnosis && jsonbBytes(after.diagnosis) > DIAGNOSIS_MAX_BYTES) {
    return 'O laudo ficou grande demais. Resuma o texto e salve de novo.';
  }
  if (changed('stage') && after.stage && jsonbBytes(after.stage) > STAGE_MAX_BYTES) {
    return 'A etapa informada é inválida (grande demais).';
  }
  return null;
}
