import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readReciboCount, readSinteticaCount, writeReciboCount, writeSinteticaCount } from './printTemplatesPrefs';

const KEY = 'oficina_impressos';

const mem = () => {
  const d: Record<string, string> = {};
  return {
    d,
    getItem: (k: string) => (k in d ? d[k] : null),
    setItem: (k: string, v: string) => { d[k] = v; },
    removeItem: (k: string) => { delete d[k]; },
  };
};

describe('printTemplatesPrefs', () => {
  let store: ReturnType<typeof mem>;
  beforeEach(() => {
    store = mem();
    vi.stubGlobal('localStorage', store);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sem valor guardado: 1 por folha', () => {
    expect(readSinteticaCount()).toBe(1);
  });

  it('grava e lê 1, 2 e 3', () => {
    for (const n of [1, 2, 3] as const) {
      writeSinteticaCount(n);
      expect(readSinteticaCount()).toBe(n);
    }
    expect(store.d[KEY]).toBe('{"sinteticaPerSheet":3}');
  });

  it.each(['{"sinteticaPerSheet":7}', '{"sinteticaPerSheet":0}', '{"sinteticaPerSheet":"2"}', '{"sinteticaPerSheet":1.5}', 'abc', 'null', '[]', ''])(
    'valor inválido %j volta para 1',
    (raw) => {
      store.d[KEY] = raw;
      expect(readSinteticaCount()).toBe(1);
    },
  );

  it('recibos por folha: padrão 2, grava e lê 2 e 3, valor inválido volta para 2', () => {
    expect(readReciboCount()).toBe(2);
    writeReciboCount(3);
    expect(readReciboCount()).toBe(3);
    store.d[KEY] = '{"reciboPerSheet":5}';
    expect(readReciboCount()).toBe(2);
  });

  it('gravar um modelo não apaga a preferência do outro', () => {
    writeSinteticaCount(3);
    writeReciboCount(3);
    expect(readSinteticaCount()).toBe(3);
    expect(readReciboCount()).toBe(3);
    writeSinteticaCount(2);
    expect(readReciboCount()).toBe(3);
  });

  it('localStorage que falha ao ler: 1, sem lançar', () => {
    vi.stubGlobal('localStorage', { ...store, getItem: () => { throw new Error('bloqueado'); } });
    expect(readSinteticaCount()).toBe(1);
  });

  it('localStorage que falha ao gravar: não propaga', () => {
    vi.stubGlobal('localStorage', { ...store, setItem: () => { throw new Error('cheio'); } });
    expect(() => writeSinteticaCount(2)).not.toThrow();
  });
});
