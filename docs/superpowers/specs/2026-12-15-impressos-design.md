# Aba "Impressos": modelos em branco para imprimir (design)

Status: aguardando aprovação do dono. Tamanho: pequeno projeto (aba nova, um módulo puro, uma página, testes). Sem mudança de schema, de banco ou de nuvem.

## Intenção e por quê

Hoje não existe ficha de papel no fluxo da oficina. O dono quer que o mecânico escreva à mão uma ficha curta do serviço e a entregue a ele, e que a recepção tenha fichas de cadastro soltas, presas em um arame, que saem com um puxão. Para isso o OficinaPro ganha uma área só de **imprimir modelos em branco**: nada digitado, nada gravado, nada sincronizado. O valor está em aproveitar o máximo da folha A4, sem desperdício, e em manter o visual da oficina (logo e nome).

## Objetivos

1. **Ficha sintética:** 1, 2 ou 3 fichas por A4 (escolha do usuário), divididas na horizontal (empilhadas), cada uma ocupando a sua fatia inteira da folha.
2. **Ficha de cadastro:** 8 por A4 (2 colunas por 4 linhas), cada uma com um pequeno círculo (furo) para prender no arame.
3. Aproveitar o A4 ao máximo: as fichas se encostam, compartilham as linhas de corte e o conteúdo de cada ficha se distribui por toda a altura dela (sem faixa vazia embaixo).
4. Visual da oficina: logo em círculo com `logoText` e `name` de `WorkshopSettings`, fonte Inter, preto e branco, igual aos outros impressos.
5. Estrutura que aceite novos modelos depois com pouco código.

## Não objetivos e antiobjetivos

- Não grava, lê nem sincroniza dados da OS, de clientes ou do banco; os modelos saem sempre em branco. (Preencher a partir de uma OS existente fica de fora de propósito.)
- Não é área de relatórios nem de administração: só modelos para imprimir.
- Não editar o texto dos campos pela tela nesta versão.
- Antiobjetivo: uma folha que "funciona" mas sai com margem sobrando, fichas cortadas pela impressora ou campos que não dão espaço para letra de mão.

## Restrições

- Impressão pelo `printHtml` de `src/utils/documentOutput.ts` (iframe, funciona em impressora e PDF, no Tauri e no navegador).
- Todo texto vindo de configuração passa por `escapeHtml` (`src/utils/html.ts`); nada digitado entra no `<style>`.
- Impressoras comuns não imprimem nos ~5 mm da borda: a folha usa 5 mm de margem de segurança e nada fica fora dela.
- Sem cor, fundo ou sombra (economiza toner e fotocopia bem).
- Aba nova passa pelos três lugares de navegação: `App.tsx` (`activeTab`), `Sidebar.tsx` e `src/services/accessView.ts` / `mobileNav.ts` (`NavId`, `canSeeTab`).

## Abordagens consideradas

1. **Construtor de folha compartilhado (escolhida pelo dono).** Um módulo puro monta o A4 a partir de "desenho de uma ficha" + "quantas por folha" e cuida de medidas, linhas de corte e furo. As duas fichas são só desenhos de uma ficha. Segue o padrão dos impressos existentes, tem teste de snapshot e de geometria, e novos modelos entram quase de graça.
2. Um arquivo de impressão por modelo, como `printChecklist.ts`. Mais simples agora, mas repete a conta do A4 e dos cortes a cada modelo.
3. PDFs fixos no projeto. Não acompanham logo, nome nem fichas por folha.

## Design

### Módulo `src/utils/printTemplates.ts` (puro)

- `buildSheet({ slots, cols, rows, slotHtml, title })` devolve o HTML de **uma** folha A4 (`@page { size: A4; margin: 0 }`, sem quebra de página extra). A folha tem padding de 5 mm; a grade usa `grid` com `1fr` por linha e coluna, então as fichas dividem exatamente a área útil de 200 × 287 mm. Entre fichas só há uma linha tracejada de corte (borda compartilhada, sem vão).
- `slotLayout(kind, perSheet)` devolve `cols` e `rows`: sintética 1 = 1x1, 2 = 1x2, 3 = 1x3 (sempre empilhadas na horizontal); cadastro fixo 2x4.
- Cada ficha é um bloco `flex` em coluna: cabeçalho, campos e linhas pautadas. As linhas pautadas ocupam o espaço restante com `flex: 1`, então o conteúdo sempre vai até a borda inferior da ficha, seja em 1, 2 ou 3 por folha.
- Cada ficha é impressa uma vez por posição da grade (a folha inteira de fichas em branco, para recortar ou usar na hora).

### Modelos

- **Ficha sintética** (`slotHtml` com cabeçalho): logo e nome da oficina; campos Data, OS nº, Placa, Veículo, Km; uma única lista "Serviços e peças" (linhas pautadas, a maior parte da altura) com uma coluna "Valor (R$)" à direita de cada linha (ajuste do dono em 2026-12-15, no lugar dos blocos separados "Serviço feito" e "Peças usadas"); linha "Total" alinhada à coluna de valor; "Observações"; rodapé "Mecânico" com as caixas "Serviço concluído" e "Precisa de retorno" (sugestões aceitas pelo dono em 2026-12-15). Larguras dos campos proporcionais para caber em 1 ficha por folha sem desperdiçar espaço e legíveis em 3.
- **Ficha de cadastro** (8 por folha, ~99 × 72 mm cada): furo (círculo pequeno, borda fina, ~5 mm) centralizado perto da borda superior de cada ficha, com folga acima para o arame não rasgar o texto; campos Nome e sobrenome, Veículo, Placa, Cor, Ano, em linhas largas para letra de mão; logo pequeno.

### Tela e navegação

- Aba nova **"Impressos"** (`activeTab = 'IMPRESSOS'`), depois de Peças e antes de Config. Página `src/pages/PrintTemplatesPage.tsx`.
- Cada modelo é um cartão com pré-visualização (o mesmo HTML num `<iframe srcDoc>` reduzido), as opções (sintética: 1, 2 ou 3 por folha) e o botão **Imprimir**.
- Escolha de fichas por folha lembrada só neste aparelho (`localStorage`, chave `oficina_impressos`), nunca no banco nem na nuvem.
- Título do documento impresso: `Ficha sintética (N por folha)` e `Fichas de cadastro (8 por folha)`.

### Quem vê

Dono e Recepção. No celular a aba aparece como "Disponível no computador" (`DesktopOnly`), já que a ideia é imprimir de um PC.

## Testes

Vitest, módulo puro, sem testes de tela (como no resto do projeto):
- geometria: para 1, 2, 3 e 8 fichas, número de células, sem vão entre fichas e área útil igual a 200 × 287 mm;
- snapshot do HTML de cada modelo e de cada contagem;
- `escapeHtml` aplicado ao nome da oficina e ao `logoText`; nada de nome da oficina dentro de `<style>`;
- preto e branco: sem `color`, `background` nem `box-shadow` coloridos.

## Decisões minhas para o dono conferir

- Nome da aba "Impressos" (em vez de "Administrativo").
- Campos da ficha sintética e da ficha de cadastro (o dono não tem papel de referência).
- Furo no topo, centralizado, em cada ficha de cadastro.
- Margem de segurança de 5 mm e linhas de corte tracejadas.
- Visível só para Dono e Recepção; no celular, "Disponível no computador".
- Ficha sintética é sempre empilhada (só divide a altura), nunca em colunas.

## Fica para o construtor

- Tamanhos de fonte e de linha exatos, depois de ver a impressão de teste.
- Ícone da aba (reusar o sprite local `Icon`).
- Textos da pré-visualização e dos botões em pt-BR.
