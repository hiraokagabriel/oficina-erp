import type { OSDiagnosis, WorkOrder } from '../types';
import { fieldLimitError } from './osLimits';

// Queixa do cliente e laudo na janela da OS (1ª onda, docs/PLANO-ONDA1.md). Puro.
// Só o que a pessoa mudou vai para a gravação; limpar grava '' (a chave nunca é tirada). O texto nunca é cortado.

/** O que está nas caixas de texto. */
export interface ComplaintDraft {
  complaint: string;
  cause: string;
  tests: string;
  needs: string;
}

/** Nomes das caixas do laudo, na tela e na via da oficina. */
export const DIAGNOSIS_LABELS = {
  cause: 'O que causou',
  tests: 'Testes e códigos',
  needs: 'Peças e horas previstas',
} as const;

export type DiagnosisField = keyof typeof DIAGNOSIS_LABELS;

export const DIAGNOSIS_FIELDS = Object.keys(DIAGNOSIS_LABELS) as DiagnosisField[];

export type ComplaintFields = Pick<WorkOrder, 'complaint' | 'diagnosis'>;

export const complaintDraft = (os?: ComplaintFields | null): ComplaintDraft => ({
  complaint: os?.complaint ?? '',
  cause: os?.diagnosis?.cause ?? '',
  tests: os?.diagnosis?.tests ?? '',
  needs: os?.diagnosis?.needs ?? '',
});

/** Só espaços e linhas vazias contam como vazio. */
const clean = (s: string): string => (s.trim() ? s : '');

/**
 * Campos a gravar: só os que mudaram em relação à OS como a janela abriu (`undefined` = OS nova).
 * `by` e `at` (quem e quando) são preenchidos quando o laudo muda.
 */
export function complaintChanges(opened: ComplaintFields | null | undefined, draft: ComplaintDraft, by: string, now: string): ComplaintFields {
  const before = complaintDraft(opened);
  const out: ComplaintFields = {};
  if (clean(draft.complaint) !== clean(before.complaint)) out.complaint = clean(draft.complaint);
  if (DIAGNOSIS_FIELDS.some(k => clean(draft[k]) !== clean(before[k]))) {
    const texts: OSDiagnosis = { cause: clean(draft.cause), tests: clean(draft.tests), needs: clean(draft.needs) };
    const empty = DIAGNOSIS_FIELDS.every(k => !texts[k]);
    out.diagnosis = { ...(opened?.diagnosis ?? {}), ...texts, by: empty ? '' : by, at: empty ? '' : now };
  }
  return out;
}

/** Só as chaves presentes, para somar à OS sem criar campo com `undefined`. */
export const complaintFromPayload = (data: ComplaintFields): ComplaintFields => ({
  ...(data.complaint !== undefined ? { complaint: data.complaint } : {}),
  ...(data.diagnosis !== undefined ? { diagnosis: data.diagnosis } : {}),
});

export interface ComplaintErrors {
  complaint?: string;
  diagnosis?: string;
}

/** Texto grande demais (mesmos limites do servidor), para avisar embaixo do campo antes de salvar. */
export function complaintLimitErrors(opened: ComplaintFields | null | undefined, draft: ComplaintDraft, by: string, now: string): ComplaintErrors {
  const before: ComplaintFields = { complaint: opened?.complaint, diagnosis: opened?.diagnosis };
  const after = complaintChanges(opened, draft, by, now);
  const complaint = after.complaint === undefined ? null : fieldLimitError(before, { ...before, complaint: after.complaint });
  const diagnosis = after.diagnosis === undefined ? null : fieldLimitError(before, { ...before, diagnosis: after.diagnosis });
  return { ...(complaint ? { complaint } : {}), ...(diagnosis ? { diagnosis } : {}) };
}
