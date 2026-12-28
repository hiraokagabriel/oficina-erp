# Histórico de sessões

Registro curto do que foi feito em cada sessão de trabalho, para consulta futura. Cada entrada diz o que aconteceu, o que ficou diferente do que se esperava e onde achar o detalhe no próprio repositório. Entradas novas vão no topo. Planejamento fica em `docs/PROXIMOS-PASSOS.md`; estado da nuvem em `docs/NUVEM-ESTADO.md`; versões em `docs/VERSOES.md`.

## 2026-12-28: revisão do workflow e 1ª onda, "o carro na OS" (branch `feat/onda1-etapas`)

Comparou-se o workflow da oficina (artifacts do dono) com o programa (`docs/REVISAO-WORKFLOW.md`) e planejou-se a 1ª onda (`docs/PLANO-ONDA1.md`). Implementadas R0 a R6: garantia de 90 dias ou 10.000 km; histórico de etapas no servidor; schema local v6; etapas no quadro e entrega; queixa e laudo; aprovação do cliente e itens recusados. Quase tudo atrás de `settings.osFlow` (desligado = como antes). Decisões do dono: pós-venda em 3 ou 7 dias; quem compra anota o preço e a administração lança; a Recepção passa a ver custo (rodada ainda não feita).

Revisões acharam e a branch corrigiu: item recusado e devolvido cobrado em dobro com 2 aparelhos; data de entrega antiga voltando; "Salvar" do Mecânico apagando foto e km de outro aparelho (este último **existe na produção 0.3.0**). Verificado no navegador, na nuvem de teste, com oficina sintética. Nada no projeto real. Como retomar: `docs/CONTINUAR.md`.

## 2026-12-15 (noite, 2): ampliar o impresso (branch `feat/impressos-zoom`)

Clicar na pré-visualização de um cartão da aba Impressos abre `TemplateZoomModal`: uma unidade (uma ficha, em tamanho real e ampliada para caber na janela) ou a folha inteira, para conferir o que vai sair na impressora. `buildSheet` passou a devolver também `unitHtml` e `unitMm` (a célula da grade, sem margem). Só leitura: nada é gravado e nada é impresso por essa janela. **Não verificado:** a janela no app aberto (só as unidades em HTML renderizado pelo Edge e os testes).

## 2026-12-15 (noite): mais quatro impressos (branch `feat/impressos-2`)

Depois do PR #49 (aba Impressos, CI com `build-test` e `rust`, `Cargo.lock` versionado), entraram quatro modelos pedidos pelo dono: **etiqueta de chave** (21 por folha, 3x7, furo no topo, placa em caixa), **aviso "Não ligar"** (2 por folha), **vistoria em branco** (as categorias e itens de `DEFAULT_CHECKLIST_CATEGORIES`, com OK, Trocar e Urgente para marcar à mão, em 2 colunas) e **recibo** (2 ou 3 por folha). A etiqueta e o aviso foram aprovados por imagem antes de codificar. `PrintTemplatesPage` virou uma lista de cartões (`TemplateCard`); `printTemplatesPrefs` passou a guardar também `reciboPerSheet`, mantendo a outra preferência ao gravar. Testes: 143 arquivos, 2074; `npm run build` passou; PDFs do Edge com 1 página A4 cada. **Não verificado:** a aba no app aberto e a impressão em papel.

## 2026-12-15 (tarde): aba "Impressos" (branch `feat/impressos`)

### Resumo

Nova aba para imprimir modelos em branco, sem dados do banco nem sincronização. Pedido do dono, função a função; nesta rodada entraram as duas primeiras: **ficha sintética** (o mecânico preenche à mão e entrega ao dono; 1, 2 ou 3 por A4, empilhadas) e **ficha de cadastro** (8 por A4, com furo para prender em arame). Não existia papel de referência: os campos foram propostos por Claude e aprovados no design.

### Onde está

- Design: `docs/superpowers/specs/2026-12-15-impressos-design.md`. Plano: `docs/superpowers/plans/2026-12-15-impressos.md`.
- Código: `src/utils/printTemplates.ts` (folha A4 por grade `1fr`, 5 mm de margem, sem vão entre fichas), `src/utils/printTemplatesPrefs.ts` (`localStorage`, chave `oficina_impressos`), `src/pages/PrintTemplatesPage.tsx`, `src/styles-templates.css`. Navegação: `NavId` `IMPRESSOS` em `accessView.ts`, ação `templates.print` em `permissions.ts` (Dono e Recepção), `Sidebar`, `mobileNav` e `MobileNav` (no celular: "Disponível no computador").
- Testes: `printTemplates.test.ts` (grade, campos, escape, preto e branco, snapshots), `printTemplatesPrefs.test.ts` e os de papéis e navegação. Total: 143 arquivos, 2060 testes; `npm run build` passou.

### Verificado e não verificado

- Verificado: PDF gerado pelo Edge com cada modelo tem 1 página A4; captura mostra a folha preenchida, 8 fichas de cadastro com um furo cada, fichas sintéticas empilhadas sem faixa vazia.
- **Não verificado:** a aba dentro do app aberto (menu, pré-visualização, botão Imprimir) e a impressão em papel real (margem da impressora, posição do furo no arame).

### Próximo

O dono vai pedir as próximas funções da aba, uma a uma. Modelo novo = função que desenha uma ficha + contagem por folha em `printTemplates.ts`, cartão na página e teste.

## 2026-12-15: retomada, banco sintético, reorganização das branches

### Resumo

Primeira sessão depois da virada para a nuvem (2026-11-18). Verificou-se o estado, montou-se um banco de teste local, corrigiu-se um defeito visual no Financeiro e as branches foram reorganizadas: a linha da nuvem virou a `main`.

### 1. Estado encontrado

- Branch de trabalho era `feat/nuvem-login`, limpa e igual ao `origin`; último commit de código de 2026-11-18 (versão 0.3.0 em produção), depois só commits de `docs/PROXIMOS-PASSOS.md`.
- `npm run build` passou. `npm test` passou: 141 arquivos, 2024 testes (o `CLAUDE.md` dizia 1930 em 134; foi atualizado).
- Nada de tela ou de ambiente real foi verificado nessa conferência.

### 2. Grafo do código (graphify)

- O grafo em `graphify-out/` era de 2026-11-03 e não conhecia `src/sync`, `src/auth` nem `src/server`.
- Rodado `graphify update .` (só código, sem LLM): 3881 nós, 11791 arestas, 170 comunidades (antes 1543 e 67). A versão anterior ficou em `graphify-out/2026-12-15/`.
- Fora do grafo: 26 documentos e 51 imagens alterados (exigem `/graphify --update` completo, com LLM) e 17 arquivos `.sql` (falta `pip install "graphifyy[sql]"`). Os rótulos das comunidades estão defasados (`graphify label` refaz, usa LLM).
- `graphify-out/` é gerado por PC e está no `.gitignore`.

### 3. Como o código chega à produção (esclarecido)

Nada sobe sozinho; `git push` não publica nada. Site: `npm run deploy:web:real` (Cloudflare Pages). PCs: instalador novo com `npm run tauri:build:real`, versão subida em `package.json`, `tauri.conf.json` e `Cargo.toml`. Banco e funções: migração nova e `npx supabase db push --remote` antes das funções e do app. Detalhe em `docs/NUVEM-ESTADO.md`, seção "Virada feita em 2026-11-18". Não foi procurado se existe CI.

### 4. Banco local e modo arquivo

Em produção a fonte da verdade é o Supabase; cada aparelho guarda só cache em IndexedDB (`src/sync/idb.ts`). O `database.json` antigo está lacrado (`schemaVersion 1000`, só leitura em versão antiga). A cópia diária em `%LOCALAPPDATA%\com.oficinapro.app\backups\nuvem` é só backup; o app não a lê de volta. O modo arquivo continua no código até o item M1 de `docs/PROXIMOS-PASSOS.md`.

### 5. Banco sintético para testar localmente

- Pedido: banco com 100 ou mais OS na "Oficina Teste". O projeto Supabase de teste (`oficinapro-teste`, ref `xtnnayaxufhmyrqcwwnr`) estava **pausado (`INACTIVE`)**: o Supabase pausa projetos grátis sem uso, a CLI não tem comando para reativar e só o painel (Restore project) resolve. O dono preferiu testar localmente, então a importação na nuvem de teste **não foi feita**.
- Gerado com `node scripts/make-synthetic-db.mjs <pasta> --os 120`: 120 OS (1 Orçamento, 20 Aprovado, 20 Em Serviço, 1 Aguardando Pagamento, 58 Finalizado, 20 Arquivado), 60 clientes (2 homônimos "José Silva"), 108 lançamentos, 22 adiantamentos, 5 agendamentos, 3 técnicos. É determinístico (semente fixa). Sem fotos.
- Cópia de uso: `C:\Users\melis\OficinaTeste\database.json`. Para testar: `npm run tauri dev` (modo arquivo) e, em Config, apontar `dbPath` para esse arquivo antes de mexer em qualquer coisa (o padrão é `C:\OficinaData\database.json`, o banco real lacrado). Para recomeçar, apagar a pasta `OficinaTeste` e gerar de novo.
- Se `tauri dev` falhar com "Port 1420 is already in use", há um `vite` antigo aberto: fechá-lo.
- Resultado do roteiro de testes pelo dono: tudo passou, exceto o botão do item abaixo.

### 6. Correções de código (2 commits)

- `8f634ac` `fix(financeiro)`: "Ver quem deve" e "Ver contas" funcionavam, mas a caixa de destino já ficava visível logo abaixo e o foco dado por clique não mostra anel, então nada parecia acontecer. Agora a caixa recebe um contorno por 1,8 s. Arquivos: `src/components/finance/FinAlertStrip.tsx` (`goTo`) e `src/styles-finance.css` (`.fin-box--found`). Diagnóstico por leitura do código, `tsc` passou, não conferido na tela.
- `8c5401f` `fix(scripts)`: a CLI nova do Supabase devolve a chave de serviço com `name: "default"` e `type: "secret"` em vez de `name: "service_role"`. `scripts/test-seed-owner.cjs` e `scripts/test-seed-data.ts` agora aceitam as duas formas (o `scripts/test-functions.mjs` já aceitava).

### 7. Limpeza de disco

Apagados: a pasta `C:\Users\melis\Desktop\Gabriel\peteco\BirdieAtlas` (5,65 GB; repositório limpo, remoto `hiraokagabriel/BirdieAtlas` no GitHub), caches do npm, pip e uv e os arquivos do Temp com mais de 2 dias. O C: foi de 7,7 para 19,2 GB livres. Não tocados: `src-tauri/target`, `.cargo`, `ms-playwright` (usado pelo `verificador`) e `pnpm` (3,3 GB; usar `pnpm store prune`).

### 8. Reorganização das branches

Situação encontrada: a `main` parou em 2026-08-10 (`d536f51`) e tinha divergido: 56 commits que a linha da nuvem não tem (Firebase, login Google, nome automático do PDF) contra 202 da `feat/nuvem-login`; um merge dava conflito em 11 arquivos. A produção (`v0.3.0`, commit `af57327`) sempre saiu da `feat/nuvem-login`. A `printing-overhaul` era só um ponto antigo dessa mesma linha (contida nela, 0 commits exclusivos).

Decisão do dono e execução:

1. Criada e enviada `main-legacy` = antiga `main` (`d536f51`).
2. `main` passou a ser a linha da nuvem (`8c5401f` na hora), com push forçado (`--force-with-lease`). Não havia PR aberto. Outros clones precisam de `git fetch` e `git reset --hard origin/main` na `main`.
3. Apagadas 21 branches locais e 45 remotas, exceto `main`, `feat/nuvem-login` e `main-legacy` (esta mantida de propósito, por ser a cópia da antiga `main`). Tags `v0.2.0` e `v0.3.0` intactas.
4. **Backup antes de apagar:** `C:\Users\melis\Desktop\Gabriel\Anderson Mecânica\Gestão 2025-2026\backup-todas-as-branches-2026-12-15.bundle` (12,5 MB, 79 referências, verificado; fica fora do repositório e fora do git). 12 das branches apagadas tinham commits que não estavam em nenhum outro lugar: `features/database-sync` (62), `2.5-custo-processo` (12), `feature/custo-roi` (11), `perplexity/bazuca` (6), `3.0.x/quick-wins-performance` (4), `refactor/complete-fix-drag-and-installments` (4), `feature/resumo-pecas-pdf` (3), `perplexity/premium-edition-2025` (3), `feature/checklist-redesign-issue-43` (2), `Versao2.2` (2), `feature/margin-indicator` (2), `fix/monetary-values-correction` (2), além de `2.5`, `features/cloud-sync`, `fix/os-print-issue` e `fix/print-os-iframe` (1 cada). Para recuperar uma: `git fetch <caminho do .bundle> <branch>:<branch>`; para listar o conteúdo: `git bundle list-heads <caminho do .bundle>`.

Convenção daqui em diante: a `main` é a linha principal; trabalho novo em branches novas a partir dela. A `feat/nuvem-login` ficou igual à `main` e pode ser apagada quando quiser.

### Onde buscar

| Pergunta | Onde |
|---|---|
| Estado da nuvem e como mudar sem parar a oficina | `docs/NUVEM-ESTADO.md` |
| O que fazer a seguir, por item | `docs/PROXIMOS-PASSOS.md` |
| Versões e reversão | `docs/VERSOES.md` |
| Rodadas e portões de qualidade | `docs/PRODUCAO.md` |
| Banco sintético e teste do exe | `docs/SETUP.md` (Fases B e C), `scripts/make-synthetic-db.mjs` |
| O que mudou nesta sessão | `git show 8f634ac 8c5401f` |
| Código antigo (Firebase, login Google) | branch `main-legacy` |
| Branches apagadas | o `.bundle` acima |
