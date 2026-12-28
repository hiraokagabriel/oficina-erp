import type { OrderItem, OSAdvanceDraft, OSStatus, WorkOrder } from '../types';
import { mergeById, stable } from '../utils/merge3';
import {
  applyNewFields, DECLINE_BLOCKED, DECLINED_REMOVED, itemChangeBlock, itemLineage, RESTORED_TWICE, restoreGeneration, STAGE_DROPPED,
} from './osNewFields';
import { calculateFinancials } from '../utils/helpers';
import { formatDateOnly, parseDateFlexible } from '../utils/dates';
import { MAX_PHOTOS_PER_OS, mergePhotos } from './photos';
import { advanceRowsToPayload, buildAdvanceRows } from './advancesDraft';
import { isAdvanceSyncLocked } from './osFinanceService';

// Salvar a janela da OS sem regravar o que ela não editou (2 PCs no mesmo banco). Função pura.
//
// A janela guarda `opened` (cópia tirada ao abrir). O usuário edita um rascunho; `edited` é a OS que o formulário
// produz (opened + campos do formulário). `current` é a OS no banco AGORA (pode ter mudado em outro PC).
// Merge de 3 vias por campo: só entra no resultado o campo que o usuário de fato mudou (edited != opened);
// o resto vem de `current`. Assim status, paymentDate, financialId, installmentConfig, checklist, advances, fotos
// novas e demais campos que a janela não edita nunca voltam ao valor antigo.
// Mesmo campo mudado nos dois lados: vence o do usuário e o campo é listado em `conflicts`.

export type MergeOSEditResult =
  | { ok: false; reason: 'DELETED' }
  | {
      ok: true;
      /** OS atual do banco com as edições do usuário por cima (ainda sem aplicar adiantamentos). */
      base: WorkOrder;
      /** Lista COMPLETA de adiantamentos a aplicar sobre `current`; undefined = o usuário não mexeu neles. */
      drafts: OSAdvanceDraft[] | undefined;
      /** Rótulos dos campos que o usuário e outro PC mudaram (valeu o do usuário). */
      conflicts: string[];
      /** A OS no banco já era diferente da cópia de abertura (outro PC salvou nesse meio-tempo). */
      changedElsewhere: boolean;
      /** O usuário mexeu nos adiantamentos, mas a OS ficou travada (finalizada/lançada) em outro PC: não aplicados. */
      advancesIgnored: boolean;
      /** A soma das fotos dos dois PCs passou do limite por OS: as últimas ficaram de fora. */
      photosTrimmed: boolean;
      /** Ids das fotos cortadas pelo limite: já podem ter arquivo no disco e precisam ir para a lixeira. */
      trimmedPhotoIds: string[];
    };

export const OS_DELETED_MESSAGE =
  'Esta OS foi excluída em outro PC enquanto a janela estava aberta. Nada foi salvo para não recriá-la. Feche a janela e, se precisar, crie a OS de novo.';

export const conflictsMessage = (labels: string[]): string => {
  const own: Record<string, string> = {
    [STAGE_DROPPED]: STAGE_DROPPED_MESSAGE, [DECLINED_REMOVED]: DECLINED_REMOVED_MESSAGE, [DIAGNOSIS_TOO_BIG]: DIAGNOSIS_TOO_BIG_MESSAGE,
    [DECLINE_BLOCKED]: DECLINE_BLOCKED_MESSAGE, [RESTORED_TWICE]: RESTORED_TWICE_MESSAGE,
  };
  const common = labels.filter(l => !own[l]);
  return [
    ...(common.length ? [`Outro PC também mudou: ${common.join(', ')}. Ficou o que você digitou.`] : []),
    ...labels.filter(l => own[l]).map(l => own[l]),
  ].join(' ');
};

/** Sync: a soma dos laudos de dois aparelhos passou do limite que o servidor aceita do Mecânico. */
export const DIAGNOSIS_TOO_BIG = 'laudo grande demais';
export const DIAGNOSIS_TOO_BIG_MESSAGE =
  'O laudo ficou grande demais ao juntar com o que foi escrito em outro aparelho. Abra a OS, confira o laudo e resuma o texto.';

export const STAGE_DROPPED_MESSAGE =
  'A etapa que você marcou não foi aplicada: o status da OS mudou em outro aparelho. Confira e marque de novo.';

export const DECLINED_REMOVED_MESSAGE =
  'Um item recusado pelo cliente em um dos aparelhos foi retirado das peças e serviços, e o total foi recalculado. Confira a OS.';

export const DECLINE_BLOCKED_MESSAGE =
  'A recusa ou devolução de item não foi aplicada: a OS foi finalizada, arquivada ou lançada no financeiro em outro aparelho. Os itens e o total ficaram como estavam.';

export const RESTORED_TWICE_MESSAGE =
  'Um item foi devolvido em outro aparelho e também estava nesta edição. Ficou só um na OS. Confira o item e o preço.';

const allItemsOf = (o: WorkOrder): OrderItem[] => [...o.parts, ...o.services];
const declinedIds = (o: WorkOrder): Set<string> => new Set((o.declinedItems ?? []).map(d => d.id));
/** Há item devolvido (id de devolução) que a abertura não tinha? */
const hasNewRestored = (opened: WorkOrder, o: WorkOrder): boolean => {
  const had = new Set(allItemsOf(opened).map(i => i.id));
  return allItemsOf(o).some(i => restoreGeneration(i.id) > 0 && !had.has(i.id));
};

/** A edição recusa ou devolve item (mesmo que o outro aparelho já o tenha devolvido)? */
const changesDeclined = (opened: WorkOrder, edited: WorkOrder, current: WorkOrder): boolean => {
  const [before, after, now] = [declinedIds(opened), declinedIds(edited), declinedIds(current)];
  const there = new Set(allItemsOf(current).map(i => i.id));
  const had = new Set(allItemsOf(opened).map(i => i.id));
  return [...after].some(id => !before.has(id) && !now.has(id))
    || [...before].some(id => !after.has(id))
    || allItemsOf(edited).some(i => restoreGeneration(i.id) > 0 && !had.has(i.id) && !there.has(i.id));
};

/** Total e custo refeitos dos itens. Item antigo sem preço conta como zero (o item em si não muda). */
const recalc = (os: WorkOrder): void => {
  const priced = (list: OrderItem[]): OrderItem[] => list.map(i => ({ ...i, price: i.price ?? 0 }));
  const fin = calculateFinancials(priced(os.parts), priced(os.services));
  os.total = fin.totalRevenue;
  os.totalCost = fin.totalCost;
  os.profit = fin.profit;
};

/**
 * Original e devolvido (ou duas devoluções) nunca sobram juntos: fica o de devolução mais nova, com o que foi digitado
 * nesta edição. Devolve `true` se tirou algum.
 */
const keepOnePerItem = (base: WorkOrder, opened: WorkOrder, edited: WorkOrder): boolean => {
  const before = new Map(allItemsOf(opened).map(i => [i.id, stable(i)]));
  const typed = new Map(allItemsOf(edited).filter(i => before.has(i.id) && before.get(i.id) !== stable(i)).map(i => [i.id, i]));
  const groups = new Map<string, OrderItem[]>();
  for (const i of allItemsOf(base)) groups.set(itemLineage(i.id), [...(groups.get(itemLineage(i.id)) ?? []), i]);
  const drop = new Set<string>();
  const overlay = new Map<string, OrderItem>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const [winner, ...losers] = [...group].sort((a, b) => restoreGeneration(b.id) - restoreGeneration(a.id));
    for (const l of losers) {
      drop.add(l.id);
      const mine = typed.get(l.id);
      if (mine) overlay.set(winner.id, { ...mine, id: winner.id });
    }
  }
  if (drop.size === 0) return false;
  const fix = (list: OrderItem[]): OrderItem[] => list.filter(i => !drop.has(i.id)).map(i => overlay.get(i.id) ?? i);
  base.parts = fix(base.parts);
  base.services = fix(base.services);
  return true;
};

export const CHANGED_ELSEWHERE_MESSAGE =
  'Esta OS foi alterada em outro PC enquanto a janela estava aberta. As mudanças de lá foram mantidas.';

export const ADVANCES_IGNORED_MESSAGE =
  'Os adiantamentos não foram alterados: a OS foi finalizada ou lançada no financeiro em outro PC.';

export const PHOTOS_TRIMMED_MESSAGE =
  `Outro PC também anexou fotos e o limite de ${MAX_PHOTOS_PER_OS} por OS foi passado. As últimas fotos não foram mantidas.`;

const day10 = (iso: string | undefined): string => (iso ?? '').slice(0, 10);
const localDay = (iso: string | undefined): string => (iso ? formatDateOnly(parseDateFlexible(iso)) : '');
// Forma canônica do item: sem id nem catalogItemId (vínculo), custo 0 = não informado. Os ids agora são estáveis,
// mas a comparação continua sem id por compatibilidade com bancos e PCs em versão antiga (que regeravam o id).
const itemsKey = (items: OrderItem[]): string =>
  JSON.stringify(items.map(i => [i.description, i.price, i.cost && i.cost > 0 ? i.cost : null, i.category ?? null]));
export { stable };

interface ScalarRule { key: keyof WorkOrder; label?: string; same: (a: WorkOrder, b: WorkOrder) => boolean }
const byValue = (key: keyof WorkOrder, label?: string): ScalarRule => ({
  key, label, same: (a, b) => (a[key] ?? '') === (b[key] ?? ''),
});
const SCALARS: ScalarRule[] = [
  byValue('osNumber', 'número da OS'),
  byValue('vehicle', 'veículo'),
  byValue('clientName', 'cliente'),
  byValue('clientPhone', 'telefone'),
  byValue('mileage', 'km'),
  byValue('publicNotes', 'observações'),
  byValue('technician', 'técnico'),
  { key: 'expectedDate', label: 'previsão de entrega', same: (a, b) => localDay(a.expectedDate) === localDay(b.expectedDate) },
  { key: 'createdAt', label: 'data da OS', same: (a, b) => day10(a.createdAt) === day10(b.createdAt) },
];

const sameDraft = (d: OSAdvanceDraft, o: { date: string; amount: number }): boolean =>
  d.amount === o.amount && localDay(d.date) === localDay(o.date);

export const mergeOSEdit = ({ opened, edited: typed, current, drafts, today = formatDateOnly(new Date()), finalStatus }: {
  opened: WorkOrder;
  edited: WorkOrder;
  /** OS no banco agora; undefined = foi excluída. */
  current: WorkOrder | undefined;
  /** Lista de adiantamentos do formulário (undefined = janela travada, não editou). */
  drafts: OSAdvanceDraft[] | undefined;
  today?: string;
  /** Status que a OS vai ter (fusão do sync). Ausente = o atual: a janela da OS não muda status. A etapa segue ele. */
  finalStatus?: OSStatus;
}): MergeOSEditResult => {
  if (!current) return { ok: false, reason: 'DELETED' };

  const conflicts: string[] = [];
  // Recusa/devolução feita sem internet numa OS que já virou cobrança em outro aparelho: não muda itens nem total.
  let edited = typed;
  if (itemChangeBlock(current) && changesDeclined(opened, typed, current)) {
    edited = { ...typed, parts: opened.parts, services: opened.services, declinedItems: opened.declinedItems };
    conflicts.push(DECLINE_BLOCKED);
  }
  const { profitMargin: _legacyMargin, ...cur } = current; // margem gravada é obsoleta (igual updateWorkOrderData)
  const base: WorkOrder = { ...cur };
  const assign = <K extends keyof WorkOrder>(k: K, v: WorkOrder[K]): void => { base[k] = v; };

  // Campos simples.
  const assigned = new Set<keyof WorkOrder>();
  for (const rule of SCALARS) {
    if (rule.same(opened, edited)) continue; // o usuário não mexeu: fica o do banco
    assign(rule.key, edited[rule.key]);
    assigned.add(rule.key);
    if (rule.label && !rule.same(current, opened) && !rule.same(current, edited)) conflicts.push(rule.label);
  }

  // Campos da 1ª onda (etapa, queixa, laudo, retorno, entrega, aprovações, recusados).
  conflicts.push(...applyNewFields(base, opened, edited, current, finalStatus ?? current.status));

  // Ids de vínculo andam junto do texto que identificam: só vêm da edição se o texto veio (ou se só o id mudou, ex.: homônimo escolhido).
  const linkId = (idKey: 'clientId' | 'vehicleId' | 'technicianId', textKeys: (keyof WorkOrder)[]): void => {
    const textFromEdit = textKeys.some(k => assigned.has(k));
    const idTouched = (opened[idKey] ?? '') !== (edited[idKey] ?? '');
    const sameText = textKeys.every(k => (current[k] ?? '') === (edited[k] ?? ''));
    if (textFromEdit || (idTouched && sameText)) assign(idKey, edited[idKey]);
  };
  linkId('clientId', ['clientName']);
  linkId('vehicleId', ['vehicle', 'clientName']);
  linkId('technicianId', ['technician']);

  // Itens (peças e serviços): ids estáveis; comparação continua sem id por compatibilidade com bancos e PCs em versão antiga.
  // Com recusa ou devolução em jogo, as listas fundem item a item (ids estáveis): trocar a lista inteira apagaria o
  // item devolvido ou acrescentado no outro aparelho. Aí a comparação também olha os ids: recusar e devolver deixa
  // o mesmo texto e preço num item novo.
  const declinedMoved = [edited, current].some(o => stable(o.declinedItems ?? []) !== stable(opened.declinedItems ?? [])
    || hasNewRestored(opened, o));
  const idsKey = (list: OrderItem[]): string => list.map(i => i.id).sort().join();
  const changed = (o: OrderItem[], e: OrderItem[]): boolean => itemsKey(o) !== itemsKey(e) || (declinedMoved && idsKey(o) !== idsKey(e));

  // Item recém-recusado (por qualquer um dos lados) sai da OS, mesmo que o outro lado o traga (ou o tenha devolvido):
  // na dúvida, não se cobra. `OSDeclinedItem.id` é o id do item de origem.
  const wasDeclined = declinedIds(opened);
  const nowDeclined = new Set((base.declinedItems ?? []).filter(d => !wasDeclined.has(d.id)).map(d => itemLineage(d.id)));
  const keep = (i: OrderItem): boolean => !nowDeclined.has(itemLineage(i.id));

  const partsChanged = changed(opened.parts, edited.parts);
  const servicesChanged = changed(opened.services, edited.services);
  const mergeList = (key: 'parts' | 'services', label: string): void => {
    const o = opened[key], e = edited[key], c = current[key];
    if (declinedMoved) {
      const r = mergeById(o.filter(keep), e.filter(keep), c.filter(keep));
      base[key] = r.val;
      if (r.conflict) conflicts.push(label);
    } else {
      base[key] = e;
      if (itemsKey(c) !== itemsKey(o) && itemsKey(c) !== itemsKey(e)) conflicts.push(label);
    }
  };
  // Também avisa quando um lado tinha mexido ou devolvido justamente o item recusado (a mudança dele se perde).
  const openedItem = new Map(allItemsOf(opened).map(i => [i.id, stable(i)]));
  const sides = [...allItemsOf(current), ...allItemsOf(edited)];
  const overridden = sides.some(i => !keep(i) && openedItem.get(i.id) !== stable(i));
  if (partsChanged) mergeList('parts', 'peças');
  if (servicesChanged) mergeList('services', 'serviços');
  const removed = !allItemsOf(base).every(keep);
  if (removed) {
    base.parts = base.parts.filter(keep);
    base.services = base.services.filter(keep);
  }
  let doubled = false;
  if (declinedMoved) {
    doubled = keepOnePerItem(base, opened, edited);
    if (doubled) conflicts.push(RESTORED_TWICE);
    // Um registro de recusado por item (o da devolução mais nova).
    const list = base.declinedItems ?? [];
    const one = list.filter(d => !list.some(x => itemLineage(x.id) === itemLineage(d.id) && restoreGeneration(x.id) > restoreGeneration(d.id)));
    if (one.length < list.length) base.declinedItems = one;
  }
  if (partsChanged || servicesChanged || removed || doubled) recalc(base);
  if (removed || overridden) conflicts.push(DECLINED_REMOVED);

  // Fotos: remoções e acréscimos do usuário sobre a lista ATUAL (fotos que outro PC anexou ficam).
  const merged = mergePhotos(opened.photos ?? [], edited.photos ?? [], current.photos ?? []);
  const { trimmedPhotoIds } = merged;
  if (merged.touched) {
    if (merged.photos.length > 0) base.photos = merged.photos;
    else delete base.photos;
  }

  // Adiantamentos: 3 vias sobre a lista atual.
  let mergedDrafts: OSAdvanceDraft[] | undefined;
  let advancesIgnored = false;
  if (drafts) {
    const openedRows = advanceRowsToPayload(buildAdvanceRows(opened, today));
    const rowKey = (r: OSAdvanceDraft): string => `${r.id ?? ''}|${localDay(r.date)}|${r.amount}`;
    const touched = drafts.length !== openedRows.length
      || drafts.map(rowKey).join(';') !== openedRows.map(rowKey).join(';');
    if (touched) {
      // OS aberta no formato legado (advanceAmount sem lista): a linha legada não tem id.
      const legacy = (opened.advances?.length ?? 0) === 0 && (opened.advanceAmount ?? 0) > 0;
      let openedList = opened.advances ?? [];
      let formDrafts = drafts;
      if (legacy && (current.advances?.length ?? 0) === 0) {
        mergedDrafts = drafts; // continua legada no banco: vale a lista do formulário
      } else {
        if (legacy) {
          // Outro PC já converteu: casa a linha legada com o adiantamento equivalente em `current` (mesmo valor).
          const row = openedRows[0];
          const match = (current.advances ?? []).find(a => a.amount === row.amount && localDay(a.date) === row.date)
            ?? (current.advances ?? []).find(a => a.amount === row.amount);
          if (match) {
            openedList = [{ ...match, amount: row.amount }]; // data do adiantamento do banco: o casamento por valor não prova a data
            const idx = drafts.findIndex(d => !d.id && sameDraft(d, row));
            formDrafts = drafts.map((d, i) => (i === idx ? { id: match.id, date: match.date, amount: d.amount } : d));
          } else {
            const idx = drafts.findIndex(d => !d.id && sameDraft(d, row));
            formDrafts = drafts.filter((_, i) => i !== idx); // outro PC tirou a legada e o usuário não mexeu nela
          }
        }
        const openedById = new Map(openedList.map(a => [a.id, a]));
        const draftById = new Map(formDrafts.filter(d => d.id).map(d => [d.id as string, d]));
        const currentList = current.advances ?? [];
        const currentById = new Map(currentList.map(a => [a.id, a]));
        const out: OSAdvanceDraft[] = [];
        let advConflict = false;
        for (const a of currentList) {
          const o = openedById.get(a.id);
          const d = draftById.get(a.id);
          if (o && !d) { // o usuário removeu
            if (!sameDraft({ date: a.date, amount: a.amount }, o)) advConflict = true;
            continue;
          }
          if (o && d && !sameDraft(d, o)) { // o usuário editou
            if (!sameDraft({ date: a.date, amount: a.amount }, o) && !sameDraft(d, a)) advConflict = true;
            out.push({ id: a.id, date: d.date, amount: d.amount });
            continue;
          }
          out.push({ id: a.id, date: localDay(a.date), amount: a.amount });
        }
        for (const d of formDrafts) {
          if (!d.id || !openedById.has(d.id)) { out.push(d.id ? { date: d.date, amount: d.amount } : d); continue; } // novo
          const o = openedById.get(d.id);
          if (!currentById.has(d.id) && o && !sameDraft(d, o)) { // outro PC removeu, o usuário editou: recria com o valor dele
            out.push({ date: d.date, amount: d.amount });
            advConflict = true;
          }
        }
        if (advConflict) conflicts.push('adiantamentos');
        mergedDrafts = out;
      }
      if (isAdvanceSyncLocked(current)) advancesIgnored = true;
    }
  }

  const changedElsewhere = current !== opened && stable(current) !== stable(opened);
  return { ok: true, base, drafts: mergedDrafts, conflicts, changedElsewhere, advancesIgnored, photosTrimmed: trimmedPhotoIds.length > 0, trimmedPhotoIds };
};
