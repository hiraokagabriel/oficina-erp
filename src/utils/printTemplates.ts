import { DEFAULT_CHECKLIST_CATEGORIES, type WorkshopSettings } from '../types';
import { escapeHtml } from './html';
import { normalizeLogoText } from './logo';
import { printHtml } from './documentOutput';

// Modelos em branco para imprimir (aba Impressos). Nada aqui lê ou grava dados da oficina: só nome e logo.
// Uma folha A4 é uma grade CSS de `1fr` por linha e coluna, então as fichas dividem a área útil sem vão e
// o conteúdo de cada uma (linhas pautadas com `flex`) estica até a borda dela. Preto e branco, sem fundo.

export const SINTETICA_COUNTS = [1, 2, 3] as const;
export type SinteticaCount = typeof SINTETICA_COUNTS[number];

export const CADASTRO_PER_SHEET = 8;

/** Etiquetas de chave: 3 colunas por 7 linhas. */
export const CHAVEIRO_PER_SHEET = 21;

/** Avisos "Não ligar": meia folha cada. */
export const AVISO_PER_SHEET = 2;

export const RECIBO_COUNTS = [2, 3] as const;
export type ReciboCount = typeof RECIBO_COUNTS[number];

/** Folha A4 e margem de segurança (impressoras comuns não imprimem nos ~5 mm da borda). */
export const PAGE_MM = { width: 210, height: 297, margin: 5 } as const;

/** A folha renderizada fica 0,5 mm abaixo dos 297 mm: arredondar para cima geraria uma segunda página em branco. */
const SHEET_HEIGHT_MM = PAGE_MM.height - 0.5;

export type TemplateShop = Pick<WorkshopSettings, 'name' | 'logoText'>;

export interface TemplateDoc {
  /** Folha A4 inteira, o mesmo HTML que vai para a impressora. */
  html: string;
  title: string;
  /** Quantas fichas cabem na folha. */
  slots: number;
  /** Uma única ficha, em tamanho real, para ampliar na tela (nunca é impressa). */
  unitHtml: string;
  /** Tamanho real de uma ficha, em milímetros. */
  unitMm: { width: number; height: number };
}

const FONT = "'Inter', Arial, sans-serif";

const BASE_CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: ${FONT}; color: #000; font-size: 9pt; }
  .sheet { width: ${PAGE_MM.width}mm; height: ${SHEET_HEIGHT_MM}mm; padding: ${PAGE_MM.margin}mm; display: grid; overflow: hidden; }
  .slot { border: 0.4pt dashed #000; padding: 3mm; display: flex; flex-direction: column; gap: 1.6mm; overflow: hidden; position: relative; min-width: 0; min-height: 0; }
  .hd { display: flex; align-items: center; gap: 2.5mm; flex: none; }
  .logo { width: 8mm; height: 8mm; border: 0.9pt solid #000; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 8pt; font-weight: 800; flex: none; }
  .shop { font-size: 10pt; font-weight: 700; line-height: 1.1; }
  .ttl { margin-left: auto; font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .row { display: flex; gap: 2.5mm; flex: none; }
  .fld { flex: 1; min-width: 0; border-bottom: 0.6pt solid #000; min-height: 8mm; display: flex; flex-direction: column; }
  .fld.w2 { flex: 2; }
  .fld.grow { flex: 1 1 0; min-height: 0; }
  .lbl { font-size: 6.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; line-height: 1; }
  .blk { display: flex; flex-direction: column; min-height: 0; }
  .blk .lbl { padding-bottom: 0.6mm; }
  .ln { flex: 1; min-height: 0; border-bottom: 0.5pt solid #000; display: flex; }
  .v { width: 30mm; flex: none; margin-left: auto; border-left: 0.5pt solid #000; }
  .blk-hd { display: flex; padding-bottom: 0.6mm; }
  .blk-hd .lbl { flex: 1; padding: 0; }
  .blk-hd .vh { flex: none; width: 30mm; text-align: center; padding: 0; }
  .tot { flex: none; display: flex; align-items: stretch; min-height: 7mm; }
  .tot .lbl { flex: 1; align-self: center; text-align: right; padding-right: 2mm; font-size: 8pt; }
  .tot .tv { width: 30mm; flex: none; border: 0.9pt solid #000; }
  .ft { flex: none; display: flex; align-items: flex-end; gap: 4mm; margin-top: auto; }
  .chk { display: flex; align-items: center; gap: 1.5mm; padding-bottom: 0.8mm; flex: none; }
  .chk .lbl { font-size: 7.5pt; }
  .box { display: inline-block; width: 4mm; height: 4mm; border: 0.7pt solid #000; flex: none; }
  .hole { position: absolute; top: 3.5mm; left: 50%; margin-left: -2.5mm; width: 5mm; height: 5mm; border: 0.6pt solid #000; border-radius: 50%; }
  .cad { padding-top: 11mm; }
  .tag { padding: 9mm 3mm 2.5mm; gap: 1mm; }
  .tag .logo { position: absolute; top: 2.5mm; left: 3mm; width: 6mm; height: 6mm; font-size: 6pt; border-width: 0.8pt; }
  .tag .shop { position: absolute; top: 3.5mm; right: 3mm; font-size: 6.5pt; }
  .tag .fld { flex: 1 1 0; min-height: 0; }
  .tag .fld.plate { flex: 1.5 1 0; border: 1.2pt solid #000; padding: 0.8mm 1.5mm; }
  .tag .row { flex: 1 1 0; min-height: 0; gap: 2mm; }
  .tag .lbl { font-size: 6pt; }
  .warn { padding: 4mm; gap: 3mm; }
  .warn .big { flex: none; border: 2.5pt solid #000; text-align: center; padding: 3mm 2mm; }
  .warn .big b { display: block; font-size: 30pt; line-height: 1; font-weight: 900; letter-spacing: 0.02em; }
  .warn .big span { display: block; margin-top: 1.5mm; font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; }
  .warn .fld { min-height: 9mm; }
  .money { flex: none; width: 48mm; border: 1.2pt solid #000; padding: 1mm 2mm; min-height: 11mm; display: flex; flex-direction: column; }
  .money .lbl { font-size: 7pt; }
  .vist { padding: 3mm; gap: 1.5mm; }
  .legend { flex: none; font-size: 6.5pt; font-weight: 600; }
  .cols { flex: 1 1 0; min-height: 0; display: flex; gap: 6mm; }
  .col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; }
  .cat { flex: none; font-size: 7pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 0.9pt solid #000; padding-top: 1mm; line-height: 1.1; }
  .it { flex: 1 1 0; min-height: 0; display: flex; align-items: center; border-bottom: 0.4pt solid #000; font-size: 7pt; }
  .it-l { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; }
  .mk { width: 9mm; flex: none; text-align: center; display: flex; justify-content: center; }
  .it.hdr { font-size: 6pt; font-weight: 800; text-transform: uppercase; border-bottom: 0.9pt solid #000; }
  .box.s { width: 3mm; height: 3mm; border-width: 0.6pt; }
`;

const header = (shop: TemplateShop, title?: string): string => `
  <div class="hd">
    <div class="logo">${escapeHtml(normalizeLogoText(shop.logoText))}</div>
    <span class="shop">${escapeHtml(shop.name || 'OFICINA')}</span>
    ${title ? `<span class="ttl">${title}</span>` : ''}
  </div>`;

const field = (label: string, cls = ''): string =>
  `<div class="fld${cls ? ` ${cls}` : ''}"><span class="lbl">${label}</span></div>`;

const check = (label: string): string =>
  `<span class="chk"><i class="box"></i><span class="lbl">${label}</span></span>`;

const ruled = (label: string, lines: number): string =>
  `<div class="blk" style="flex: ${lines} 1 0"><span class="lbl">${label}</span>${'<div class="ln"></div>'.repeat(lines)}</div>`;

/** Lista com coluna de valor: cabeçalho "rótulo | Valor (R$)" e linhas pautadas divididas pela coluna do valor. */
const valued = (label: string, lines: number): string =>
  `<div class="blk" style="flex: ${lines} 1 0"><div class="blk-hd"><span class="lbl">${label}</span><span class="lbl vh">Valor (R$)</span></div>${'<div class="ln"><span class="v"></span></div>'.repeat(lines)}<div class="tot"><span class="lbl">Total</span><span class="tv"></span></div></div>`;

const documentHtml = (title: string, sheetCss: string, body: string): string => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>${BASE_CSS}
  ${sheetCss}
</style>
</head>
<body>
<div class="sheet">
${body}</div>
</body>
</html>`;

/** Monta a folha A4: `slotHtml` repetido `cols * rows` vezes numa grade de `1fr`. */
function buildSheet(opts: { title: string; cols: number; rows: number; slotHtml: string }): TemplateDoc {
  const { title, cols, rows, slotHtml } = opts;
  const slots = cols * rows;
  const html = documentHtml(title, `.sheet { grid-template-columns: repeat(${cols}, 1fr); grid-template-rows: repeat(${rows}, 1fr); }`, slotHtml.repeat(slots));
  // Uma ficha: a área útil da folha dividida pela grade, sem margem própria.
  const unitMm = {
    width: (PAGE_MM.width - 2 * PAGE_MM.margin) / cols,
    height: (SHEET_HEIGHT_MM - 2 * PAGE_MM.margin) / rows,
  };
  const unitHtml = documentHtml(
    title,
    `html, body { overflow: hidden; } .sheet { width: ${unitMm.width}mm; height: ${unitMm.height}mm; padding: 0; grid-template-columns: 1fr; grid-template-rows: 1fr; }`,
    slotHtml,
  );
  return { html, title, slots, unitHtml, unitMm };
}

/** Linhas por bloco (lista de serviços e peças com valor, observações): mais fichas por folha, menos linhas em cada. */
const SINTETICA_LINES: Record<SinteticaCount, { list: number; obs: number }> = {
  1: { list: 18, obs: 4 },
  2: { list: 9, obs: 2 },
  3: { list: 6, obs: 1 },
};

/** Ficha sintética: o mecânico preenche à mão e entrega ao dono. Fichas empilhadas, sempre uma coluna. */
export function buildSinteticaSheet(shop: TemplateShop, perSheet: SinteticaCount): TemplateDoc {
  const n = SINTETICA_LINES[perSheet];
  const slotHtml = `<div class="slot">${header(shop, 'Ficha de serviço')}
  <div class="row">${field('Data')}${field('OS nº')}${field('Placa')}${field('Km')}</div>
  <div class="row">${field('Veículo', 'w2')}</div>
  ${valued('Serviços e peças', n.list)}
  ${ruled('Observações', n.obs)}
  <div class="ft">${field('Mecânico')}${check('Serviço concluído')}${check('Precisa de retorno')}</div>
</div>
`;
  return buildSheet({
    title: `Ficha sintética (${perSheet} por folha)`,
    cols: 1,
    rows: perSheet,
    slotHtml,
  });
}

/** Ficha de cadastro: 8 por folha, com furo para prender em arame e sair com um puxão. */
export function buildCadastroSheet(shop: TemplateShop): TemplateDoc {
  const slotHtml = `<div class="slot cad"><div class="hole"></div>${header(shop)}
  ${field('Nome e sobrenome', 'grow')}
  ${field('Veículo', 'grow')}
  <div class="row grow" style="flex: 1 1 0; min-height: 0">${field('Placa', 'grow')}${field('Cor', 'grow')}${field('Ano', 'grow')}</div>
</div>
`;
  return buildSheet({
    title: `Fichas de cadastro (${CADASTRO_PER_SHEET} por folha)`,
    cols: 2,
    rows: 4,
    slotHtml,
  });
}

/** Etiqueta de chave (21 por folha): furo no topo para o chaveiro e a placa em caixa própria, o dado que se procura no pátio. */
export function buildChaveiroSheet(shop: TemplateShop): TemplateDoc {
  const slotHtml = `<div class="slot tag"><div class="hole"></div>
  <div class="logo">${escapeHtml(normalizeLogoText(shop.logoText))}</div><span class="shop">${escapeHtml(shop.name || 'OFICINA')}</span>
  <div class="fld plate"><span class="lbl">Placa</span></div>
  ${field('Veículo')}
  <div class="row">${field('OS nº')}${field('Data')}</div>
  ${field('Cliente')}
</div>
`;
  return buildSheet({
    title: `Etiquetas de chave (${CHAVEIRO_PER_SHEET} por folha)`,
    cols: 3,
    rows: 7,
    slotHtml,
  });
}

/** Aviso "Não ligar": 2 por folha, para deixar no volante ou no painel do carro. */
export function buildAvisoSheet(shop: TemplateShop): TemplateDoc {
  const slotHtml = `<div class="slot warn">${header(shop)}
  <div class="big"><b>NÃO LIGAR</b><span>Não dar partida · Não mover · Aguardando liberação</span></div>
  <div class="row">${field('Veículo', 'w2')}${field('Placa')}</div>
  <div class="blk" style="flex: 1 1 0"><span class="lbl">Motivo</span><div class="ln"></div><div class="ln"></div></div>
  <div class="row">${field('Data')}${field('Responsável')}</div>
</div>
`;
  return buildSheet({
    title: `Aviso não ligar (${AVISO_PER_SHEET} por folha)`,
    cols: 1,
    rows: AVISO_PER_SHEET,
    slotHtml,
  });
}

/** Recibo simples em branco: fichas empilhadas, sempre uma coluna. */
export function buildReciboSheet(shop: TemplateShop, perSheet: ReciboCount): TemplateDoc {
  const slotHtml = `<div class="slot">${header(shop, 'Recibo')}
  <div class="row"><div class="fld"><span class="lbl">Nº</span></div><div class="money"><span class="lbl">Valor (R$)</span></div></div>
  ${field('Recebi de')}
  ${field('A importância de (por extenso)')}
  ${ruled('Referente a', 2)}
  <div class="row">${field('Data')}${field('Assinatura', 'w2')}</div>
</div>
`;
  return buildSheet({
    title: `Recibo (${perSheet} por folha)`,
    cols: 1,
    rows: perSheet,
    slotHtml,
  });
}

type Cat = { label: string; items: string[] };

/** Divide as categorias em duas colunas com quase o mesmo número de linhas (título conta como linha), sem partir categoria. */
function splitCategories(): [Cat[], Cat[]] {
  const cats: Cat[] = DEFAULT_CHECKLIST_CATEGORIES.map(c => ({ label: c.label, items: c.items.map(i => i.label) }));
  const total = cats.reduce((n, c) => n + c.items.length + 1, 0);
  const left: Cat[] = [];
  let acc = 0;
  let i = 0;
  while (i < cats.length) {
    const rows = cats[i].items.length + 1;
    // para quando a próxima categoria afastaria a coluna da metade
    if (acc > 0 && Math.abs(acc + rows - total / 2) >= Math.abs(acc - total / 2)) break;
    left.push(cats[i]);
    acc += rows;
    i += 1;
  }
  return [left, cats.slice(i)];
}

/** Vistoria em branco: as mesmas categorias e itens do checklist do sistema, com OK, Trocar e Urgente para marcar à mão. */
export function buildVistoriaSheet(shop: TemplateShop): TemplateDoc {
  const column = (cats: Cat[]): string =>
    `<div class="col"><div class="it hdr"><span class="it-l"></span><span class="mk">OK</span><span class="mk">Trocar</span><span class="mk">Urg.</span></div>${cats
      .map(c => `<div class="cat">${escapeHtml(c.label)}</div>${c.items
        .map(l => `<div class="it"><span class="it-l">${escapeHtml(l)}</span>${'<span class="mk"><i class="box s"></i></span>'.repeat(3)}</div>`)
        .join('')}`)
      .join('')}</div>`;
  const [left, right] = splitCategories();
  const slotHtml = `<div class="slot vist">${header(shop, 'Vistoria')}
  <div class="row">${field('Data')}${field('Placa')}${field('Km')}${field('Veículo', 'w2')}</div>
  <div class="legend">Marque um quadrado por item: OK (bom ou feito), Trocar ou Urg. (urgente).</div>
  <div class="cols">${column(left)}${column(right)}</div>
  <div class="blk" style="flex: none"><span class="lbl">Observações</span>${'<div class="ln" style="flex: none; height: 6mm"></div>'.repeat(2)}</div>
  <div class="ft">${field('Mecânico')}</div>
</div>
`;
  return buildSheet({
    title: 'Vistoria em branco',
    cols: 1,
    rows: 1,
    slotHtml,
  });
}

export function printChaveiro(shop: TemplateShop): void {
  const doc = buildChaveiroSheet(shop);
  printHtml(doc.html, doc.title);
}

export function printAviso(shop: TemplateShop): void {
  const doc = buildAvisoSheet(shop);
  printHtml(doc.html, doc.title);
}

export function printRecibo(shop: TemplateShop, perSheet: ReciboCount): void {
  const doc = buildReciboSheet(shop, perSheet);
  printHtml(doc.html, doc.title);
}

export function printVistoria(shop: TemplateShop): void {
  const doc = buildVistoriaSheet(shop);
  printHtml(doc.html, doc.title);
}

export function printSintetica(shop: TemplateShop, perSheet: SinteticaCount): void {
  const doc = buildSinteticaSheet(shop, perSheet);
  printHtml(doc.html, doc.title);
}

export function printCadastro(shop: TemplateShop): void {
  const doc = buildCadastroSheet(shop);
  printHtml(doc.html, doc.title);
}
