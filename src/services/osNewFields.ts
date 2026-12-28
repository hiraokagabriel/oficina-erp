import type { OSDiagnosis, OSStageMark, OSStatus, WorkOrder } from '../types';
import { mergeById, pick3, stable } from '../utils/merge3';
import { backInShop } from './osStage';

// Fusão de 3 vias dos campos da 1ª onda (docs/PLANO-ONDA1.md): etapa, queixa, laudo, retorno, entrega, orçamento
// enviado, aprovações e itens recusados. Pura. Regra comum: chave AUSENTE na edição = não mexeu (o app limpa gravando
// '' ou null, nunca tirando a chave, e o servidor copia de volta a chave omitida).

type Rec = Record<string, unknown>;

export const RESTORED_TWICE = 'item devolvido em dobro';

// Item devolvido: o id nasce do id recusado (`x` -> `x-r` -> `x-r2`), então dois aparelhos que devolvem o mesmo item
// criam o mesmo registro, e a fusão reconhece original e devolvido como o mesmo item. Cabe nos 64 do servidor.
const RESTORE_SUFFIX = /-r(\d*)$/;
const MAX_ID = 64;

export const restoreGeneration = (id: string): number => {
  const m = RESTORE_SUFFIX.exec(id);
  return m ? Number(m[1] || 1) : 0;
};

export function restoredItemId(id: string, taken: ReadonlySet<string>): string {
  const root = id.replace(RESTORE_SUFFIX, '');
  for (let n = restoreGeneration(id) + 1; ; n++) {
    const suffix = n === 1 ? '-r' : `-r${n}`;
    const next = `${root.slice(-(MAX_ID - suffix.length))}${suffix}`; // corta o começo: o fim diferencia os itens
    if (!taken.has(next)) return next;
  }
}

/** Mesma chave = mesmo item, antes e depois de devolvido. */
export const itemLineage = (id: string): string => id.replace(RESTORE_SUFFIX, '').slice(-(MAX_ID - 4));

/** Recusar ou devolver item muda o total: proibido com receita lançada ou OS finalizada/arquivada. */
export function itemChangeBlock(os: WorkOrder): string | null {
  if (os.status === 'FINALIZADO' || os.status === 'ARQUIVADO') return 'A OS já foi finalizada ou arquivada. Os itens não podem mais mudar.';
  if (os.financialId || os.installmentConfig) return 'A OS já tem cobrança no Financeiro. Os itens não podem mais mudar.';
  return null;
}

/** Rótulos de conflito com mensagem própria (`conflictsMessage`): aqui não vale o "ficou o que você digitou". */
export const STAGE_DROPPED = 'etapa descartada';
export const DECLINED_REMOVED = 'item recusado retirado';
export const DECLINE_BLOCKED = 'recusa não aplicada';

const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): unknown => v ?? '';
const eq = (a: unknown, b: unknown): boolean => stable(a) === stable(b);

/** Marca de etapa legível; '' / null / lixo = sem etapa. */
const mark = (v: unknown): OSStageMark | null =>
  isRec(v) && typeof v.status === 'string' && typeof v.id === 'string' ? (v as unknown as OSStageMark) : null;
const sameMark = (a: OSStageMark | null, b: OSStageMark | null): boolean => a?.status === b?.status && a?.id === b?.id;

/** A etapa anda junto do status: só vale a marca cujo `status` é o status que a OS vai ter depois da fusão. */
function mergeStage(o: OSStageMark | null, e: OSStageMark | null | undefined, c: OSStageMark | null,
  before: OSStatus, final: OSStatus): { val: OSStageMark | null; conflict: boolean; dropped: boolean } {
  let val = c;
  let conflict = false;
  let dropped = false;
  if (e !== undefined && !eq(o, e)) {
    if (e) {
      if (e.status === final) {
        val = e;
        conflict = !sameMark(o, c) && !sameMark(c, e) && (!c || c.status === final);
      } else dropped = !sameMark(e, c); // o status que ficou é outro: a etapa marcada aqui não se aplica
    } else if (!(c && c.status === final && o?.status !== final)) { // limpar a etapa velha não apaga a nova de outro aparelho
      val = null;
      conflict = !!c && c.status === final && !sameMark(o, c);
    }
  }
  // Status mudou e a etapa que sobrou é do status antigo: sai, senão voltaria a valer quando a OS voltasse.
  if (val && val.status !== final && final !== before) val = null;
  return { val, conflict, dropped };
}

/** Objeto de textos fundido por subcampo. `meta` = carimbos (quem/quando), que nunca contam como conflito. */
function mergeFields(o: Rec, e: Rec, c: Rec, meta: readonly string[]): { val: Rec | null; conflict: boolean } {
  const out: Rec = {};
  let conflict = false;
  const keys = [...new Set([...Object.keys(c), ...Object.keys(o), ...Object.keys(e)])];
  // Algum texto veio desta edição: o carimbo é o dela, mesmo igual ao da abertura (outro aparelho pode ter assinado depois).
  const textFromEdit = keys.some(k => !meta.includes(k) && text(o[k]) !== text(e[k]));
  for (const k of keys) {
    let val = c[k];
    if (meta.includes(k) && textFromEdit) {
      if (text(e[k]) !== '') val = e[k]; // carimbo vazio (a edição limpou o texto dela): fica o atual, se sobrar texto
    } else if (text(o[k]) !== text(e[k])) {
      val = e[k];
      if (!meta.includes(k) && text(c[k]) !== text(o[k]) && text(c[k]) !== text(e[k])) conflict = true;
    }
    if (val !== undefined) out[k] = val;
  }
  return { val: keys.some(k => !meta.includes(k) && text(out[k]) !== '') ? out : null, conflict };
}

const rec = (v: unknown): Rec => (isRec(v) ? v : {});

/**
 * Aplica sobre `base` (que já traz os valores atuais) o que `edited` mudou em relação a `opened`.
 * `finalStatus` = status que a OS vai ter. Devolve os rótulos dos campos em conflito (ficou o da edição).
 */
export function applyNewFields(
  base: WorkOrder, opened: Partial<WorkOrder>, edited: Partial<WorkOrder>, current: WorkOrder, finalStatus: OSStatus,
): string[] {
  const conflicts: string[] = [];

  const c = mark(current.stage);
  const e = edited.stage === undefined ? undefined : mark(edited.stage);
  const stage = mergeStage(mark(opened.stage), e, c, current.status, finalStatus);
  if (!eq(stage.val, c)) base.stage = stage.val;
  if (stage.conflict) conflicts.push('etapa');
  if (stage.dropped) conflicts.push(STAGE_DROPPED);

  // Textos simples.
  const scalar = (k: 'complaint' | 'deliveredAt' | 'quoteSentAt', label: string): void => {
    const v = edited[k];
    if (v === undefined || text(opened[k]) === text(v)) return;
    base[k] = v;
    if (text(current[k]) !== text(opened[k]) && text(current[k]) !== text(v)) conflicts.push(label);
  };
  scalar('complaint', 'queixa');
  scalar('deliveredAt', 'entrega');
  scalar('quoteSentAt', 'envio do orçamento');
  // O carro voltou para a oficina: a entrega não vale mais. Só quando o status muda nesta gravação ou a entrega é
  // nova: sem isso, um salvar do Mecânico (que não pode gravar a entrega) seria recusado pelo servidor.
  if (base.deliveredAt && backInShop(finalStatus) && (finalStatus !== current.status || !current.deliveredAt)) base.deliveredAt = null;

  if (edited.diagnosis !== undefined && !eq(rec(opened.diagnosis), rec(edited.diagnosis))) {
    const r = mergeFields(rec(opened.diagnosis), rec(edited.diagnosis), rec(current.diagnosis), ['by', 'at']);
    base.diagnosis = r.val as OSDiagnosis | null;
    if (r.conflict) conflicts.push('laudo');
  }

  const ret = edited.returnOf;
  if (ret !== undefined && !eq(opened.returnOf || null, ret || null)) {
    const cur = current.returnOf || null;
    if (ret && cur && ret.osId === cur.osId) { // mesma OS de origem: causa e observação fundem separadas
      const o = opened.returnOf && opened.returnOf.osId === ret.osId ? opened.returnOf : undefined;
      const r = mergeFields(rec(o), rec(ret), rec(cur), []);
      base.returnOf = r.val as unknown as WorkOrder['returnOf'];
      if (r.conflict) conflicts.push('retorno');
    } else {
      const r = pick3(opened.returnOf || null, ret || null, cur);
      base.returnOf = r.val;
      if (r.conflict) conflicts.push('retorno');
    }
  }

  // Listas por id: o que dois aparelhos acrescentam fica.
  const list = <K extends 'approvals' | 'declinedItems'>(k: K, label: string): void => {
    const v = edited[k];
    if (v === undefined || eq(opened[k] ?? [], v)) return;
    const r = mergeById<{ id: string }>(opened[k], v, current[k]);
    base[k] = r.val as WorkOrder[K];
    // Dois aparelhos que recusam o mesmo item só diferem no carimbo (hora e aprovação ligada): não é conflito.
    const unstamped = (l: readonly { id: string }[] | undefined): { id: string }[] =>
      (l ?? []).map(x => ({ ...x, at: '', approvalId: '' }));
    const conflict = k === 'declinedItems'
      ? mergeById(unstamped(opened[k]), unstamped(v), unstamped(current[k])).conflict
      : r.conflict;
    if (conflict) conflicts.push(label);
  };
  list('approvals', 'aprovações');
  list('declinedItems', 'itens recusados');

  return conflicts;
}
