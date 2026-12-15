# Aba "Impressos" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba "Impressos" que imprime a ficha sintética (1, 2 ou 3 por A4) e a ficha de cadastro (8 por A4, com furo para arame), em branco, sem gravar nada no banco.

**Architecture:** Módulo puro `src/utils/printTemplates.ts` monta uma folha A4 por grade CSS (`1fr` por linha e coluna) a partir do HTML de uma ficha; as duas fichas são só desenhos de uma ficha. Página `PrintTemplatesPage` mostra cartões com pré-visualização (iframe) e botão Imprimir, que chama `printHtml`. A escolha de fichas por folha fica no `localStorage` do aparelho. Ação nova `templates.print` em `permissions.ts` libera a aba para Dono e Recepção.

**Tech Stack:** React 19, TypeScript, Vitest, CSS próprio (`styles-*.css`), `printHtml` de `src/utils/documentOutput.ts`.

**Spec:** `docs/superpowers/specs/2026-12-15-impressos-design.md`

## Global Constraints

- Interface e textos em pt-BR; zero `any`.
- Texto da oficina (`name`, `logoText` via `normalizeLogoText`) sempre por `escapeHtml` (`src/utils/html.ts`); nada vindo de configuração dentro de `<style>`.
- Folha A4 `210 x 297 mm`, margem de segurança `5 mm` (área útil `200 x 287 mm`), `@page { size: A4; margin: 0 }`, sem cor, sem fundo, sem sombra.
- Fichas se encostam, sem vão: linha de corte tracejada compartilhada.
- Ficha sintética: 1, 2 ou 3 por folha, sempre empilhadas (1 coluna). Ficha de cadastro: 8 por folha (2 colunas por 4 linhas), um furo (círculo ~5 mm) por ficha.
- Nada é gravado no banco nem sincronizado; só `localStorage` com a chave `oficina_impressos`.
- Aba `IMPRESSOS`: visível para Dono e Recepção; no celular, "Disponível no computador".
- Verificação mínima antes de concluir: `npm run build` e `npm test`.

## Review Focus

- Nome da oficina vazio ou com `<`, `&`, aspas: sai escapado e a ficha não quebra (teste na Task 2).
- `logoText` ausente ou com caracteres estranhos: cai em `AM` ou limpo por `normalizeLogoText` (Task 2).
- Quantidade por folha inválida lida do `localStorage` (texto, 0, 7): volta para 1 (Task 3).
- `localStorage` indisponível: nada quebra, segue com o padrão (Task 3).
- Mecânico não enxerga a aba nem a ação (Task 1).

---

### Task 1: Ação, aba e navegação

**Files:**
- Modify: `src/services/permissions.ts`, `src/services/accessView.ts`, `src/services/mobileNav.ts`, `src/components/Sidebar.tsx`
- Test: `src/services/permissions.test.ts`, `src/services/accessView.test.ts`, `src/services/mobileNav.test.ts`

**Interfaces:**
- Produces: ação `'templates.print'` (Dono e Recepção); `NavId` ganha `'IMPRESSOS'`; `canSeeTab(access, 'IMPRESSOS')` = `access.can('templates.print')`.

- [ ] **Step 1: Escrever os testes que falham.** Em `accessView.test.ts`: `canSeeTab(buildAccess('dono'|'recepcao'|undefined), 'IMPRESSOS')` é `true` e `canSeeTab(buildAccess('mecanico'), 'IMPRESSOS')` é `false`. Em `mobileNav.test.ts`: `moreSheetItems` de dono termina em `['HOJE','PROCESSOS','FINANCEIRO','PECAS','IMPRESSOS','CONFIG']`, recepção em `[..., 'PECAS', 'IMPRESSOS']`, mecânico continua `['HOJE','PROCESSOS','PECAS']`, modo arquivo igual ao dono; `desktopOnlyText('IMPRESSOS').text` contém `Impressos`.
- [ ] **Step 2: Rodar `npx vitest run src/services` e ver os testes falharem.**
- [ ] **Step 3: Implementar.** `permissions.ts`: acrescentar `'templates.print'` a `ACTIONS` (grupo Administração) e `'templates.print': GESTAO` em `ALLOWED`. `accessView.ts`: `'IMPRESSOS'` em `NavId` e `case 'IMPRESSOS': return access.can('templates.print')` em `canSeeTab`. `mobileNav.ts`: `SCREEN_LABEL.IMPRESSOS = 'Impressos'` e `'IMPRESSOS'` em `MORE_ORDER` entre `'PECAS'` e `'CONFIG'`. `Sidebar.tsx`: `'IMPRESSOS'` em `TabId` e item `{ id: 'IMPRESSOS', label: 'Impressos', icon: 'imprimir' }` entre Peças e Configurações. Se `permissions.test.ts` enumera as ações, acrescentar a nova.
- [ ] **Step 4: Rodar `npx vitest run src/services` e ver passar** (os testes antigos de lista da folha "Mais" já são atualizados no Step 1).
- [ ] **Step 5: Commit** `feat(impressos): ação templates.print e aba Impressos na navegação`.

### Task 2: Construtor de folha e modelos (módulo puro)

**Files:**
- Create: `src/utils/printTemplates.ts`
- Test: `src/utils/printTemplates.test.ts`

**Interfaces:**
- Consumes: `escapeHtml` (`./html`), `normalizeLogoText` (`./logo`), `printHtml` (`./documentOutput`), `WorkshopSettings` (`../types`).
- Produces:
  - `export const SINTETICA_COUNTS = [1, 2, 3] as const; export type SinteticaCount = typeof SINTETICA_COUNTS[number];`
  - `export const CADASTRO_PER_SHEET = 8;`
  - `export const PAGE_MM = { width: 210, height: 297, margin: 5 } as const;`
  - `export type TemplateShop = Pick<WorkshopSettings, 'name' | 'logoText'>;`
  - `export interface TemplateDoc { html: string; title: string; slots: number }`
  - `export function buildSinteticaSheet(shop: TemplateShop, perSheet: SinteticaCount): TemplateDoc`
  - `export function buildCadastroSheet(shop: TemplateShop): TemplateDoc`
  - `export function printSintetica(shop: TemplateShop, perSheet: SinteticaCount): void` e `export function printCadastro(shop: TemplateShop): void` (chamam `printHtml(doc.html, doc.title)`).

- [ ] **Step 1: Escrever os testes que falham** (`printTemplates.test.ts`), com os valores do spec:
  - `buildSinteticaSheet(shop, n).slots` é `n` para 1, 2 e 3, e o HTML tem exatamente `n` elementos `class="slot"`; as classes de grade têm `grid-template-columns: repeat(1,` e `grid-template-rows: repeat(n,`.
  - `buildCadastroSheet(shop).slots` é 8; 8 elementos `class="slot"`; `repeat(2,` colunas e `repeat(4,` linhas; 8 elementos `class="hole"` (um furo por ficha).
  - Todo HTML contém `@page { size: A4; margin: 0 }`, a margem `5mm` da folha e `1fr`.
  - Título: `Ficha sintética (2 por folha)` e `Fichas de cadastro (8 por folha)` (singular `1 por folha`).
  - Escape: com `name: '<b>A&B "x"</b>'` o HTML não contém `<b>A&B` e contém `&lt;b&gt;A&amp;B`; com `logoText: '<x>'` sai o texto normalizado e nada de `<x>`; nome vazio usa `OFICINA`; `logoText` ausente imprime `AM`.
  - Nada da oficina dentro de `<style>`: extrair o conteúdo entre `<style>` e `</style>` e conferir que não contém o nome usado no teste.
  - Preto e branco: o HTML não contém `background`, `box-shadow` nem `color:` com valor diferente de `#000`/`#000000`/`#111`/`#333`... (regra simples: nenhum `background` e nenhum `box-shadow`).
  - Snapshot (`toMatchSnapshot`) de `buildSinteticaSheet(shop, 1|2|3)` e `buildCadastroSheet(shop)` com `shop = { name: 'Oficina Teste', logoText: 'OT' }`.
- [ ] **Step 2: Rodar `npx vitest run src/utils/printTemplates.test.ts` e ver falhar** (módulo inexistente).
- [ ] **Step 3: Implementar `printTemplates.ts`.** Função interna `buildSheet({ title, cols, rows, slotHtml, css }): string` que devolve o documento completo: `html, body` com margem 0; `.sheet` com `width:210mm; height:296.5mm; padding:5mm; box-sizing:border-box; display:grid; grid-template-columns:repeat(cols, 1fr); grid-template-rows:repeat(rows, 1fr)`; `.slot` com `border: 0.4pt dashed #000; box-sizing:border-box; position:relative; display:flex; flex-direction:column; overflow:hidden`. Cada modelo gera o `slotHtml` uma vez e o repete `cols*rows` vezes. Conteúdo da ficha, com linhas pautadas feitas por `flex:1` e `border-bottom` (as linhas esticam e preenchem a altura, sem faixa vazia):
  - Sintética: cabeçalho (logo circular + nome + "Ficha de serviço"), linha de campos Data / OS nº / Placa / Km, campo Veículo, blocos "Serviço feito", "Peças usadas" e "Observações" com linhas pautadas (quantidade por folha: 1 → 12/6/4, 2 → 6/3/2, 3 → 4/2/1), rodapé "Mecânico".
  - Cadastro: logo pequeno + nome, `<div class="hole">` (círculo ~5 mm, centrado a ~3,5 mm do topo, `border: 0.6pt solid #000; border-radius:50%`) com folga de topo, campos Nome e sobrenome, Veículo, e a linha Placa / Cor / Ano, distribuídos para ocupar a altura.
  - Texto da oficina por `escapeHtml(shop.name || 'OFICINA')` e `escapeHtml(normalizeLogoText(shop.logoText))`; CSS estático, sem valores da configuração; fonte `'Inter', Arial, sans-serif`.
- [ ] **Step 4: Rodar o teste e ver passar; conferir o snapshot gerado.**
- [ ] **Step 5: Commit** `feat(impressos): construtor de folha A4, ficha sintética e ficha de cadastro`.

### Task 3: Preferência, página e ligação no App

**Files:**
- Create: `src/utils/printTemplatesPrefs.ts`, `src/pages/PrintTemplatesPage.tsx`, `src/styles-templates.css`
- Modify: `src/App.tsx`
- Test: `src/utils/printTemplatesPrefs.test.ts`

**Interfaces:**
- Consumes: Task 2 (`SINTETICA_COUNTS`, `SinteticaCount`, `buildSinteticaSheet`, `buildCadastroSheet`, `printSintetica`, `printCadastro`, `TemplateShop`) e `canSeeTab(access, 'IMPRESSOS')`.
- Produces: `readSinteticaCount(): SinteticaCount` e `writeSinteticaCount(n: SinteticaCount): void` (chave `oficina_impressos`, JSON `{"sinteticaPerSheet": n}`); `PrintTemplatesPage: React.FC<{ settings: WorkshopSettings }>`.

- [ ] **Step 1: Escrever os testes que falham** (`printTemplatesPrefs.test.ts`): sem valor guardado → 1; guardar 2 e ler → 2; valor guardado `"7"`, `"abc"`, `0`, JSON inválido → 1; `localStorage.getItem` lançando erro → 1; `setItem` lançando erro não propaga.
- [ ] **Step 2: Rodar o teste e ver falhar.**
- [ ] **Step 3: Implementar `printTemplatesPrefs.ts`** no mesmo estilo de `src/utils/todayPrefs.ts` (leitura e escrita protegidas por `try/catch`; só aceita 1, 2 ou 3).
- [ ] **Step 4: Implementar a página e a ligação.** `PrintTemplatesPage`: título e frase curta ("Modelos em branco para imprimir. Nada aqui é gravado."); dois cartões. Cartão da ficha sintética: seletor 1/2/3 por folha (grupo de botões com `aria-pressed`), pré-visualização (`<iframe srcDoc={doc.html} title=... />` em tamanho 794x1123 px reduzido por `transform: scale(...)` dentro de um contêiner com o tamanho reduzido; `tabIndex={-1}`), botão "Imprimir" (ícone `imprimir`) chamando `printSintetica`. Cartão da ficha de cadastro: 8 por folha fixo, pré-visualização e botão chamando `printCadastro`. CSS em `styles-templates.css` (classes `tpl-*`, tokens de `styles-tokens.css`, sem remendos `[style*=]`), importado na página. `App.tsx`: acrescentar `'IMPRESSOS'` à união de `activeTab` (linha do `useState`) e `{activeTab === 'IMPRESSOS' && canSeeTab(access, 'IMPRESSOS') && <PrintTemplatesPage settings={settings} />}` depois do bloco de `PECAS`.
- [ ] **Step 5: Rodar `npm run build` e `npm test`** (esperado: tudo verde).
- [ ] **Step 6: Commit** `feat(impressos): página Impressos com pré-visualização e preferência por aparelho`.

### Task 4: Verificação na tela, impressão de teste e documentação

**Files:**
- Modify: `CLAUDE.md`, `docs/HISTORICO.md`

- [ ] **Step 1: Verificar no navegador** (`npm run dev`, banco sintético): a aba aparece; trocar 1/2/3 atualiza a pré-visualização; "Imprimir" abre o diálogo; capturar a folha em A4 (página inteira) de cada modelo e conferir que ocupa a folha sem faixa vazia, que 8 fichas de cadastro cabem em uma página, que o furo fica livre do texto e que não sai segunda página em branco. Conferir 800 px. Ajustar tamanhos de linha e fonte se algo cortar.
- [ ] **Step 2: Documentar.** `CLAUDE.md`: uma linha sobre `printTemplates.ts`, `PrintTemplatesPage`, ação `templates.print` e a chave `oficina_impressos`; atualizar a contagem de testes. `docs/HISTORICO.md`: entrada da funcionalidade, com o que não foi verificado (impressão em papel real).
- [ ] **Step 3: Rodar `npm run build` e `npm test` e conferir verdes.**
- [ ] **Step 4: Commit** `docs(impressos): registra a aba Impressos`.

## Autorrevisão

- Cobertura do spec: 1/2/3 sintética (T2), 8 de cadastro com furo (T2), aproveitamento do A4 por grade `1fr` e linhas `flex:1` (T2), visual da oficina e escape (T2), aba e papéis (T1), preferência só no aparelho (T3), celular "Disponível no computador" (T1, via `mobileNav`), verificação visual (T4).
- Nomes consistentes entre tarefas: `SinteticaCount`, `TemplateShop`, `TemplateDoc`, `buildSinteticaSheet`, `buildCadastroSheet`, `printSintetica`, `printCadastro`, `templates.print`, `IMPRESSOS`.
