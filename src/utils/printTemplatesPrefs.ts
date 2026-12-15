import { SINTETICA_COUNTS, type SinteticaCount } from './printTemplates';

// Preferência da aba Impressos, só neste aparelho (localStorage; nunca no banco nem na nuvem).
// Toda leitura e escrita é protegida: o armazenamento pode falhar em janela privada.

const KEY = 'oficina_impressos';

const isCount = (v: unknown): v is SinteticaCount => (SINTETICA_COUNTS as readonly unknown[]).includes(v);

/** Fichas sintéticas por folha escolhidas por último; qualquer valor ausente ou inválido vira 1. */
export function readSinteticaCount(): SinteticaCount {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return 1;
    const parsed: unknown = JSON.parse(raw);
    const value = parsed && typeof parsed === 'object' ? (parsed as { sinteticaPerSheet?: unknown }).sinteticaPerSheet : undefined;
    return isCount(value) ? value : 1;
  } catch {
    return 1;
  }
}

export function writeSinteticaCount(n: SinteticaCount): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ sinteticaPerSheet: n }));
  } catch {
    /* sem armazenamento: segue sem lembrar */
  }
}
