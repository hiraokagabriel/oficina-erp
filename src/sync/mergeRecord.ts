import type { ChecklistSchema, InspectionCategory, InspectionItem, WorkOrder } from '../types';
import { conflictsMessage, DIAGNOSIS_TOO_BIG, mergeOSEdit, OS_DELETED_MESSAGE, stable } from '../services/osEditMerge';
import { statusNeedsMoney } from './diff';
import { DIAGNOSIS_MAX_BYTES, jsonbBytes } from '../services/osLimits';
import { mergeById, pick3 } from '../utils/merge3';
import type { CollectionKey } from './types';

// Resolução de conflito do sync (docs/NUVEM-SPEC.md seção 4, "Conflito"). Pura.
// `base` = registro quando a edição começou; `value` = o que o usuário quer gravar (null = excluir);
// `server` = registro atual no servidor (null/undefined = não existe ou foi excluído).

export { OS_DELETED_MESSAGE };

export const RECORD_DELETED_MESSAGE =
  'Este registro foi excluído em outro aparelho enquanto você o editava. Nada foi salvo para não recriá-lo.';

export const RECORD_EDITED_MESSAGE =
  'Este registro foi alterado em outro aparelho antes da sua exclusão. A exclusão foi cancelada e ficou o que está lá.';

export const CHANGE_NOT_APPLIED_MESSAGE =
  'Uma alteração sua não foi aplicada: o registro já estava diferente em outro aparelho. Confira o que ficou.';

export type MergeRecordResult =
  /**
   * Op concluída. Sem `message`: o servidor já estava igual ao desejado (ack perdido). Com `message`: a mudança do
   * usuário NÃO foi aplicada (o servidor ficou diferente do valor local) e o usuário precisa saber.
   */
  | { kind: 'done'; message?: string }
  /** Regravar `value` (null = excluir) sobre a versão do servidor; `message` lista conflitos, se houve. */
  | { kind: 'merged'; value: unknown | null; conflicts: string[]; message?: string }
  /** Descartar a op e ficar com o servidor. */
  | { kind: 'drop'; reason: 'server_deleted' | 'server_edited'; message: string };

const eq = (a: unknown, b: unknown): boolean => stable(a) === stable(b);
const absent = (v: unknown): boolean => v === undefined || v === null;

/** Categoria mexida dos dois lados: campos em 3 vias e itens da vistoria por `id`. */
function mergeCategory(b: InspectionCategory, v: InspectionCategory, s: InspectionCategory): { val: InspectionCategory; conflict: boolean } {
  const label = pick3(b.label, v.label, s.label);
  const custom = pick3(b.custom, v.custom, s.custom);
  const items = mergeById<InspectionItem>(b.items, v.items, s.items);
  const val: InspectionCategory = { ...s, label: label.val ?? s.label, items: items.val };
  if (custom.val === undefined) delete val.custom; else val.custom = custom.val;
  return { val, conflict: label.conflict || custom.conflict || items.conflict };
}

/** Vistoria: campos simples em 3 vias; categorias e itens por `id`. Item mexido só de um lado vale o de quem mexeu. */
function mergeChecklist(
  b: ChecklistSchema | undefined, v: ChecklistSchema | undefined, s: ChecklistSchema | undefined,
): { val: ChecklistSchema | undefined; conflict: boolean } {
  if (!b || !v || !s) return pick3(b, v, s);
  const mileageIn = pick3(b.mileageIn, v.mileageIn, s.mileageIn);
  const notes = pick3(b.notes, v.notes, s.notes);
  const inspectedAt = pick3(b.inspectedAt, v.inspectedAt, s.inspectedAt);
  const cats = mergeById<InspectionCategory>(b.categories, v.categories, s.categories, mergeCategory);
  const val: ChecklistSchema = { ...s, categories: cats.val, notes: notes.val ?? '' };
  if (mileageIn.val === undefined) delete val.mileageIn; else val.mileageIn = mileageIn.val;
  if (inspectedAt.val === undefined) delete val.inspectedAt; else val.inspectedAt = inspectedAt.val;
  return { val, conflict: mileageIn.conflict || notes.conflict || inspectedAt.conflict || cats.conflict };
}

/**
 * OS: `mergeOSEdit` (campos, itens, fotos; o que o local não mexeu vem do servidor) mais 3 vias em `status`
 * e na vistoria por `id` de item, que o `mergeOSEdit` não trata. Conflito vence o local.
 * Adiantamentos e dinheiro não entram aqui: só mudam pela função `money`, então vêm sempre do servidor.
 */
export function mergeOSRecord(base: WorkOrder | null, value: WorkOrder, server: WorkOrder): { value: WorkOrder; conflicts: string[] } | null {
  const opened = base ?? server; // sem base, vale o que o usuário mudou em relação ao servidor
  // Status decidido antes: a etapa (`stage`) só vale junto do status que ficar.
  const st = pick3(opened.status, value.status, server.status);
  let status = st.val ?? server.status;
  let statusConflict = st.conflict;
  // O local só vence se a transição servidor -> local não exigir dinheiro (FINALIZADO etc.): senão fica a do servidor.
  if (status !== server.status && statusNeedsMoney(server, status)) {
    status = server.status;
    statusConflict = true;
  }

  const r = mergeOSEdit({ opened, edited: value, current: server, drafts: undefined, finalStatus: status });
  if (!r.ok) return null;
  const merged: WorkOrder = { ...r.base, status };
  const conflicts = [...r.conflicts];
  if (statusConflict) conflicts.push('status');

  const ck = mergeChecklist(opened.checklist, value.checklist, server.checklist);
  if (ck.val === undefined) delete merged.checklist; else merged.checklist = ck.val;
  if (ck.conflict) conflicts.push('vistoria');
  // Cada lado cabia, a soma não: o servidor recusa do Mecânico (o texto fica na cópia de recuperação), então avisa o motivo.
  if (merged.diagnosis && stable(merged.diagnosis) !== stable(value.diagnosis) && jsonbBytes(merged.diagnosis) > DIAGNOSIS_MAX_BYTES) {
    conflicts.push(DIAGNOSIS_TOO_BIG);
  }

  return { value: merged, conflicts };
}

/** Demais coleções: 3 vias por chave de 1º nível; listas (`vehicles`) comparadas inteiras. */
export function mergeFlatRecord(base: Record<string, unknown> | null, value: Record<string, unknown>, server: Record<string, unknown>): { value: Record<string, unknown>; conflicts: string[] } {
  const b = base ?? server;
  const out: Record<string, unknown> = {};
  const conflicts: string[] = [];
  for (const k of new Set([...Object.keys(b), ...Object.keys(value), ...Object.keys(server)])) {
    const r = pick3(b[k], value[k], server[k]);
    if (r.val !== undefined) out[k] = r.val;
    if (r.conflict) conflicts.push(k);
  }
  return { value: out, conflicts };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A fusão deu o que o servidor já tem. Se o usuário tinha mudado algo (valor diferente da base e do servidor), avisa que não foi aplicado. */
export function doneOrLost(base: unknown | null, value: unknown, server: unknown): MergeRecordResult {
  if (eq(value, server) || eq(value, base)) return { kind: 'done' };
  return { kind: 'done', message: CHANGE_NOT_APPLIED_MESSAGE };
}

export function mergeRecord(collection: CollectionKey, input: {
  base: unknown | null; value: unknown | null; server: unknown | null | undefined;
}): MergeRecordResult {
  const { base, value } = input;
  const server = input.server ?? null;

  if (eq(server, value) || (absent(server) && absent(value))) return { kind: 'done' };

  // Exclusão local: só segue se o servidor não mudou desde a base.
  if (value === null) {
    if (server !== null && base !== null && !eq(server, base)) {
      return { kind: 'drop', reason: 'server_edited', message: RECORD_EDITED_MESSAGE };
    }
    return { kind: 'merged', value: null, conflicts: [] };
  }

  // Servidor apagou, local editou: a exclusão vence (não recria).
  if (server === null) {
    if (base === null) return { kind: 'merged', value, conflicts: [] }; // registro novo
    return { kind: 'drop', reason: 'server_deleted', message: collection === 'workOrders' ? OS_DELETED_MESSAGE : RECORD_DELETED_MESSAGE };
  }

  if (collection === 'workOrders') {
    const r = mergeOSRecord(base as WorkOrder | null, value as WorkOrder, server as WorkOrder);
    if (!r) return { kind: 'drop', reason: 'server_deleted', message: OS_DELETED_MESSAGE };
    if (eq(r.value, server)) return doneOrLost(base, value, server);
    return { kind: 'merged', value: r.value, conflicts: r.conflicts, message: r.conflicts.length ? conflictsMessage(r.conflicts) : undefined };
  }

  if (isObject(value) && isObject(server) && (base === null || isObject(base))) {
    const r = mergeFlatRecord(base, value, server);
    if (eq(r.value, server)) return doneOrLost(base, value, server);
    return { kind: 'merged', value: r.value, conflicts: r.conflicts, message: r.conflicts.length ? conflictsMessage(r.conflicts) : undefined };
  }
  return { kind: 'merged', value, conflicts: [] };
}
