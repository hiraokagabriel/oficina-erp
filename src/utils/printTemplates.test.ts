import { describe, expect, it } from 'vitest';
import { DEFAULT_CHECKLIST_CATEGORIES } from '../types';
import {
  AVISO_PER_SHEET,
  CADASTRO_PER_SHEET,
  CHAVEIRO_PER_SHEET,
  RECIBO_COUNTS,
  SINTETICA_COUNTS,
  buildAvisoSheet,
  buildCadastroSheet,
  buildChaveiroSheet,
  buildReciboSheet,
  buildSinteticaSheet,
  buildVistoriaSheet,
  type TemplateShop,
} from './printTemplates';

const SHOP: TemplateShop = { name: 'Oficina Teste', logoText: 'OT' };

const count = (html: string, needle: string): number => html.split(needle).length - 1;
const styleOf = (html: string): string => /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? '';

describe('buildSinteticaSheet', () => {
  it.each(SINTETICA_COUNTS)('%i por folha: fichas empilhadas em 1 coluna', (n) => {
    const doc = buildSinteticaSheet(SHOP, n);
    expect(doc.slots).toBe(n);
    expect(count(doc.html, 'class="slot')).toBe(n);
    expect(doc.html).toContain('grid-template-columns: repeat(1, 1fr)');
    expect(doc.html).toContain(`grid-template-rows: repeat(${n}, 1fr)`);
  });

  it('título pelo número de fichas', () => {
    expect(buildSinteticaSheet(SHOP, 1).title).toBe('Ficha sintética (1 por folha)');
    expect(buildSinteticaSheet(SHOP, 2).title).toBe('Ficha sintética (2 por folha)');
    expect(buildSinteticaSheet(SHOP, 3).title).toBe('Ficha sintética (3 por folha)');
  });

  it('cada ficha tem os campos do spec', () => {
    const { html } = buildSinteticaSheet(SHOP, 2);
    for (const label of ['Data', 'OS nº', 'Placa', 'Veículo', 'Km', 'Serviços e peças', 'Valor (R$)', 'Total', 'Observações', 'Mecânico']) {
      expect(count(html, `>${label}<`), label).toBe(2);
    }
  });

  it('caixas de marcar "Serviço concluído" e "Precisa de retorno" em cada ficha', () => {
    for (const n of SINTETICA_COUNTS) {
      const { html } = buildSinteticaSheet(SHOP, n);
      expect(count(html, '>Serviço concluído<'), `concluído ${n}`).toBe(n);
      expect(count(html, '>Precisa de retorno<'), `retorno ${n}`).toBe(n);
      expect(count(html, 'class="box"'), `caixas ${n}`).toBe(2 * n);
    }
  });

  it('linha Total alinhada à coluna de valor, uma por ficha', () => {
    for (const n of SINTETICA_COUNTS) {
      const { html } = buildSinteticaSheet(SHOP, n);
      expect(count(html, 'class="tot"'), `total ${n}`).toBe(n);
    }
  });

  it('uma só lista de serviços e peças, com coluna de valor em cada linha', () => {
    const { html } = buildSinteticaSheet(SHOP, 2);
    expect(html).not.toContain('>Serviço feito<');
    expect(html).not.toContain('>Peças usadas<');
    expect(count(html, 'class="v"')).toBe(2 * 9);
  });

  it('mais linhas pautadas quando há menos fichas por folha', () => {
    const lines = (n: 1 | 2 | 3): number => count(buildSinteticaSheet(SHOP, n).html, 'class="ln"');
    expect(lines(1) / 1).toBeGreaterThan(lines(2) / 2);
    expect(lines(2) / 2).toBeGreaterThan(lines(3) / 3);
  });
});

describe('buildCadastroSheet', () => {
  it('8 fichas em 2 colunas por 4 linhas, um furo em cada', () => {
    const doc = buildCadastroSheet(SHOP);
    expect(CADASTRO_PER_SHEET).toBe(8);
    expect(doc.slots).toBe(8);
    expect(count(doc.html, 'class="slot')).toBe(8);
    expect(count(doc.html, 'class="hole"')).toBe(8);
    expect(doc.html).toContain('grid-template-columns: repeat(2, 1fr)');
    expect(doc.html).toContain('grid-template-rows: repeat(4, 1fr)');
    expect(doc.title).toBe('Fichas de cadastro (8 por folha)');
  });

  it('campos de cadastro em todas as fichas', () => {
    const { html } = buildCadastroSheet(SHOP);
    for (const label of ['Nome e sobrenome', 'Veículo', 'Placa', 'Cor', 'Ano']) {
      expect(count(html, `>${label}<`), label).toBe(8);
    }
  });
});

describe.each([
  ['sintética 1', () => buildSinteticaSheet(SHOP, 1)],
  ['sintética 2', () => buildSinteticaSheet(SHOP, 2)],
  ['sintética 3', () => buildSinteticaSheet(SHOP, 3)],
  ['cadastro', () => buildCadastroSheet(SHOP)],
])('folha %s', (_name, build) => {
  it('A4 sem margem de impressora própria, 5 mm de segurança e grade 1fr', () => {
    const { html } = build();
    expect(html).toContain('@page { size: A4; margin: 0; }');
    expect(html).toContain('padding: 5mm');
    expect(html).toContain('width: 210mm');
    expect(html).toContain('1fr');
  });

  it('preto e branco: sem fundo nem sombra', () => {
    const css = styleOf(build().html);
    expect(css).not.toMatch(/background/);
    expect(css).not.toMatch(/box-shadow/);
  });

  it('snapshot do documento', () => {
    expect(build().html).toMatchSnapshot();
  });
});

describe('buildChaveiroSheet', () => {
  it('21 etiquetas em 3 colunas por 7 linhas, um furo em cada', () => {
    const doc = buildChaveiroSheet(SHOP);
    expect(doc.slots).toBe(CHAVEIRO_PER_SHEET);
    expect(count(doc.html, 'class="slot tag"')).toBe(21);
    expect(count(doc.html, 'class="hole"')).toBe(21);
    expect(doc.html).toContain('grid-template-columns: repeat(3, 1fr)');
    expect(doc.html).toContain('grid-template-rows: repeat(7, 1fr)');
  });

  it('placa em caixa própria e demais campos em cada etiqueta', () => {
    const { html } = buildChaveiroSheet(SHOP);
    expect(count(html, 'class="fld plate"')).toBe(21);
    for (const label of ['Placa', 'Veículo', 'OS nº', 'Data', 'Cliente']) {
      expect(count(html, `>${label}<`), label).toBe(21);
    }
  });
});

describe('buildAvisoSheet', () => {
  it('2 avisos empilhados com o título NÃO LIGAR e os campos', () => {
    const doc = buildAvisoSheet(SHOP);
    expect(doc.slots).toBe(AVISO_PER_SHEET);
    expect(count(doc.html, 'class="slot warn"')).toBe(2);
    expect(count(doc.html, '<b>NÃO LIGAR</b>')).toBe(2);
    for (const label of ['Veículo', 'Placa', 'Motivo', 'Data', 'Responsável']) {
      expect(count(doc.html, `>${label}<`), label).toBe(2);
    }
  });
});

describe('buildReciboSheet', () => {
  it.each(RECIBO_COUNTS)('%i por folha: recibos empilhados em 1 coluna', (n) => {
    const doc = buildReciboSheet(SHOP, n);
    expect(doc.slots).toBe(n);
    expect(count(doc.html, 'class="slot"')).toBe(n);
    expect(doc.html).toContain(`grid-template-rows: repeat(${n}, 1fr)`);
    expect(doc.title).toBe(`Recibo (${n} por folha)`);
  });

  it('campos do recibo em cada via', () => {
    const { html } = buildReciboSheet(SHOP, 3);
    for (const label of ['Nº', 'Valor (R$)', 'Recebi de', 'A importância de (por extenso)', 'Referente a', 'Data', 'Assinatura']) {
      expect(count(html, `>${label}<`), label).toBe(3);
    }
  });
});

describe('buildVistoriaSheet', () => {
  it('uma folha só, com todas as categorias e itens do checklist do sistema', () => {
    const doc = buildVistoriaSheet(SHOP);
    expect(doc.slots).toBe(1);
    for (const cat of DEFAULT_CHECKLIST_CATEGORIES) {
      expect(doc.html, cat.label).toContain(`>${cat.label}<`);
      for (const item of cat.items) expect(doc.html, item.label).toContain(`>${item.label}<`);
    }
  });

  it('3 quadrados (OK, Trocar, Urgente) por item', () => {
    const items = DEFAULT_CHECKLIST_CATEGORIES.reduce((n, c) => n + c.items.length, 0);
    const { html } = buildVistoriaSheet(SHOP);
    expect(count(html, 'class="box s"')).toBe(items * 3);
    expect(count(html, '>OK<')).toBe(2);
    expect(count(html, '>Trocar<')).toBe(2);
  });

  it('duas colunas, sem categoria repetida nem perdida', () => {
    const { html } = buildVistoriaSheet(SHOP);
    expect(count(html, 'class="col"')).toBe(2);
    expect(count(html, 'class="cat"')).toBe(DEFAULT_CHECKLIST_CATEGORIES.length);
  });
});

describe('versão de uma unidade (ampliação na tela)', () => {
  const docs = [
    ['sintética 1', buildSinteticaSheet(SHOP, 1), 1],
    ['sintética 3', buildSinteticaSheet(SHOP, 3), 3],
    ['cadastro', buildCadastroSheet(SHOP), 8],
    ['chaveiro', buildChaveiroSheet(SHOP), 21],
    ['aviso', buildAvisoSheet(SHOP), 2],
    ['vistoria', buildVistoriaSheet(SHOP), 1],
    ['recibo 2', buildReciboSheet(SHOP, 2), 2],
  ] as const;

  it.each(docs)('%s: uma só ficha, do tamanho de uma célula da grade', (_nome, doc, slots) => {
    expect(doc.slots).toBe(slots);
    expect(count(doc.unitHtml, 'class="slot')).toBe(1);
    expect(doc.unitHtml).toContain(`width: ${doc.unitMm.width}mm; height: ${doc.unitMm.height}mm; padding: 0`);
    expect(doc.unitMm.width).toBeGreaterThan(0);
    expect(doc.unitMm.height).toBeGreaterThan(0);
  });

  it('medidas: cadastro 100 x ~71,6 mm; chaveiro ~66,7 x ~40,9 mm; sintética 1 ocupa a área útil', () => {
    const cad = buildCadastroSheet(SHOP).unitMm;
    expect(cad.width).toBeCloseTo(100, 5);
    expect(cad.height).toBeCloseTo((296.5 - 10) / 4, 5);
    const key = buildChaveiroSheet(SHOP).unitMm;
    expect(key.width).toBeCloseTo(200 / 3, 5);
    expect(key.height).toBeCloseTo((296.5 - 10) / 7, 5);
    const s1 = buildSinteticaSheet(SHOP, 1).unitMm;
    expect(s1.width).toBeCloseTo(200, 5);
    expect(s1.height).toBeCloseTo(286.5, 5);
  });

  it('a folha impressa não muda: continua com todas as fichas', () => {
    expect(count(buildCadastroSheet(SHOP).html, 'class="slot')).toBe(8);
  });
});

describe('texto da oficina', () => {
  const evil: TemplateShop = { name: '<b>A&B "x"</b>', logoText: '<x>' };

  it('escapa o nome e normaliza o logo', () => {
    for (const doc of [buildSinteticaSheet(evil, 2), buildCadastroSheet(evil)]) {
      expect(doc.html).not.toContain('<b>A&B');
      expect(doc.html).toContain('&lt;b&gt;A&amp;B');
      expect(doc.html).not.toContain('<x>');
    }
  });

  it('nada da configuração dentro do <style>', () => {
    const css = styleOf(buildSinteticaSheet({ name: 'NomeUnicoXYZ', logoText: 'QZ' }, 1).html);
    expect(css).not.toContain('NomeUnicoXYZ');
    expect(css).not.toContain('QZ');
  });

  it('nome vazio vira OFICINA e logo ausente vira AM', () => {
    const { html } = buildCadastroSheet({ name: '', logoText: undefined });
    expect(html).toContain('>OFICINA<');
    expect(html).toContain('>AM<');
  });
});
