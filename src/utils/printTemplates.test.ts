import { describe, expect, it } from 'vitest';
import {
  CADASTRO_PER_SHEET,
  SINTETICA_COUNTS,
  buildCadastroSheet,
  buildSinteticaSheet,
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
