// Tema por computador: fica no localStorage ("oficina.theme"), nunca no database.json.
// O index.html lê a mesma chave antes do primeiro desenho; aqui o React lê, grava e aplica.

export type Theme = 'dark' | 'pastel' | 'neobrutal';

export const THEME_STORAGE_KEY = 'oficina.theme';
export const DEFAULT_THEME: Theme = 'dark';

const THEME_COLORS: Record<Theme, string> = { dark: '#0E0F12', pastel: '#F2F3F4', neobrutal: '#F2F3F4' };

/** Neobrutalismo é uma "pele" sobre o claro: `data-theme="pastel"` (tokens e ajustes de contraste do claro) + `data-skin="neobrutal"` (bordas grossas, sombra dura, menu no topo). */
export const THEME_ATTRS: Record<Theme, { theme: 'dark' | 'pastel'; skin: 'neobrutal' | null }> = {
  dark: { theme: 'dark', skin: null },
  pastel: { theme: 'pastel', skin: null },
  neobrutal: { theme: 'pastel', skin: 'neobrutal' },
};

const isTheme = (raw: unknown): raw is Theme => raw === 'dark' || raw === 'pastel' || raw === 'neobrutal';

/** Só 'dark', 'pastel' e 'neobrutal' valem; qualquer outra coisa cai no escuro. */
export const parseTheme = (raw: unknown): Theme => (isTheme(raw) ? raw : DEFAULT_THEME);

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

const defaultStorage = (): Storage | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
};

/** Lê o tema salvo. localStorage pode lançar (bloqueado, modo privado): nesse caso volta o padrão. */
export const readStoredTheme = (storage: ReadableStorage | null = defaultStorage()): Theme => {
  try { return storage ? parseTheme(storage.getItem(THEME_STORAGE_KEY)) : DEFAULT_THEME; } catch { return DEFAULT_THEME; }
};

/** Grava o tema. Devolve false se não foi possível (o app segue funcionando só nesta sessão). */
export const writeStoredTheme = (theme: Theme, storage: WritableStorage | null = defaultStorage()): boolean => {
  try { if (!storage) return false; storage.setItem(THEME_STORAGE_KEY, theme); return true; } catch { return false; }
};

/** Aplica o tema no <html> e na cor da barra do sistema. */
export const applyTheme = (theme: Theme): void => {
  if (typeof document === 'undefined') return;
  const { theme: attr, skin } = THEME_ATTRS[theme];
  const root = document.documentElement;
  root.setAttribute('data-theme', attr);
  if (skin) root.setAttribute('data-skin', skin); else root.removeAttribute('data-skin');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
};

/** Modo nuvem: o tema também vale por pessoa (`oficina.theme.<userId>`), com o tema do aparelho como reserva. */
export const userThemeKey = (userId: string): string => `${THEME_STORAGE_KEY}.${userId}`;

/** Tema da pessoa; sem escolha dela (ou valor inválido), o tema do aparelho. */
export const readUserTheme = (userId: string, storage: ReadableStorage | null = defaultStorage()): Theme => {
  try {
    const raw = storage ? storage.getItem(userThemeKey(userId)) : null;
    if (isTheme(raw)) return raw;
  } catch { /* cai no tema do aparelho */ }
  return readStoredTheme(storage);
};

/** Grava para a pessoa e também como tema do aparelho (a próxima abertura já nasce sem piscar). */
export const writeUserTheme = (userId: string, theme: Theme, storage: WritableStorage | null = defaultStorage()): boolean => {
  try { if (!storage) return false; storage.setItem(userThemeKey(userId), theme); } catch { return false; }
  return writeStoredTheme(theme, storage);
};
