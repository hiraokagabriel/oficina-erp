// Peças da fusão de 3 vias (edição salva por cima da versão atual, sync entre aparelhos). Puro e sem imports.

// JSON com as chaves em ordem fixa: a ordem de gravação das chaves não conta como diferença.
export const stable = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => {
  if (x && typeof x === 'object' && !Array.isArray(x)) {
    const o = x as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
  }
  return x;
});

const eq = (a: unknown, b: unknown): boolean => stable(a) === stable(b);

/** 3 vias de um valor: o local vence se ele mexeu; senão vale o do servidor. */
export function pick3<T>(b: T | undefined, v: T | undefined, s: T | undefined): { val: T | undefined; conflict: boolean } {
  if (eq(b, v)) return { val: s, conflict: false };
  return { val: v, conflict: !eq(s, b) && !eq(s, v) };
}

type Keyed = { id: string };

/** Lista com `id` por item. `mergeItem` resolve o item mexido dos dois lados. Ordem: a do servidor, depois os novos do local. */
export function mergeById<T extends Keyed>(
  b: readonly T[] | undefined, v: readonly T[] | undefined, s: readonly T[] | undefined,
  mergeItem?: (b: T, v: T, s: T) => { val: T; conflict: boolean },
): { val: T[]; conflict: boolean } {
  const bm = new Map((b ?? []).map(x => [x.id, x]));
  const vm = new Map((v ?? []).map(x => [x.id, x]));
  const sm = new Map((s ?? []).map(x => [x.id, x]));
  let conflict = false;
  const out: T[] = [];
  const seen = new Set<string>();
  const resolve = (id: string): void => {
    seen.add(id);
    const bi = bm.get(id); const vi = vm.get(id); const si = sm.get(id);
    if (bi && vi && si && mergeItem && !eq(bi, vi) && !eq(bi, si)) {
      const r = mergeItem(bi, vi, si);
      out.push(r.val);
      conflict = conflict || r.conflict;
      return;
    }
    const r = pick3<T>(bi, vi, si);
    conflict = conflict || r.conflict;
    if (r.val !== undefined) out.push(r.val);
  };
  for (const x of s ?? []) resolve(x.id);
  for (const x of v ?? []) if (!seen.has(x.id)) resolve(x.id);
  return { val: out, conflict };
}
