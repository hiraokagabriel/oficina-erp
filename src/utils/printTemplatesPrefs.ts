import { RECIBO_COUNTS, SINTETICA_COUNTS, type ReciboCount, type SinteticaCount } from './printTemplates';

// Preferência da aba Impressos, só neste aparelho (localStorage; nunca no banco nem na nuvem).
// Toda leitura e escrita é protegida: o armazenamento pode falhar em janela privada.

const KEY = 'oficina_impressos';

const isCount = (v: unknown): v is SinteticaCount => (SINTETICA_COUNTS as readonly unknown[]).includes(v);
const isReciboCount = (v: unknown): v is ReciboCount => (RECIBO_COUNTS as readonly unknown[]).includes(v);

interface Prefs { sinteticaPerSheet?: unknown; reciboPerSheet?: unknown }

/** Lê o objeto guardado; qualquer falha ou formato estranho vira objeto vazio. */
function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Prefs) : {};
  } catch {
    return {};
  }
}

/** Grava mantendo as outras preferências. */
function writePrefs(patch: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), ...patch }));
  } catch {
    /* sem armazenamento: segue sem lembrar */
  }
}

/** Fichas sintéticas por folha escolhidas por último; qualquer valor ausente ou inválido vira 1. */
export function readSinteticaCount(): SinteticaCount {
  const value = readPrefs().sinteticaPerSheet;
  return isCount(value) ? value : 1;
}

export function writeSinteticaCount(n: SinteticaCount): void {
  writePrefs({ sinteticaPerSheet: n });
}

/** Recibos por folha escolhidos por último; ausente ou inválido vira 2. */
export function readReciboCount(): ReciboCount {
  const value = readPrefs().reciboPerSheet;
  return isReciboCount(value) ? value : 2;
}

export function writeReciboCount(n: ReciboCount): void {
  writePrefs({ reciboPerSheet: n });
}
