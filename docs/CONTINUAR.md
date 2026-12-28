# Continuar em outro computador

Escrito em 2026-12-28. Leia este arquivo primeiro; depois `docs/PLANO-ONDA1.md`.

## Onde o trabalho está

- **Branch `feat/onda1-etapas`** (saiu da `main`, já no GitHub): 1ª onda do plano, "o carro na OS". R0 a R6 prontas. Falta a R7 (retorno) e a entrega.
- **`main`**: produção (`v0.3.0`). Nada desta onda está em produção e nada foi aplicado no Supabase real.
- **Branch `feat/tema-neobrutalismo`**: trabalho de tema, com os ajustes locais que estavam sem commit neste PC (agentes em `.claude/agents/` e documentos).
- Documentos da onda: `docs/REVISAO-WORKFLOW.md` (comparativo do workflow da oficina com o programa e lacunas priorizadas), `docs/PLANO-ONDA1.md` (formato, rodadas, decisões e ordem de entrega), `docs/PROXIMOS-PASSOS.md` (lista viva).

## Preparar o computador novo

Precisa de Git, Node, Rust (com os pré-requisitos do Tauri no Windows) e Edge.

```powershell
git clone https://github.com/hiraokagabriel/oficina-erp.git
git switch feat/onda1-etapas
npm install
npm run build
npm test
```

Se o repositório já existir no PC: `git fetch` e `git switch feat/onda1-etapas`. A `main` local antiga pode divergir (ver `docs/HISTORICO.md`, 2026-12-15): nesse caso, `git reset --hard origin/main` estando nela.

### Arquivos que NÃO vão pelo git

Crie à mão, na raiz. Os valores vêm do painel do Supabase (Project Settings > API e Database) ou copiados do PC antigo por um meio seguro. O repositório é público: nunca os commite.

| Arquivo | Variáveis | Para quê |
|---|---|---|
| `.env.test.local` | `TEST_DB_URL`, `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY` | `npm run test:db`, `scripts/test-functions.mjs` (projeto de TESTE) |
| `.env.cloud.local` | `VITE_CLOUD=1`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SITE_URL=http://localhost:1420` | app no modo nuvem contra o TESTE |
| `.env.local`, `.env.real.local` | chaves públicas do projeto real (ver `docs/SETUP.md`, E.7) | só na hora de entregar |

Logins no terminal: `npx supabase login` e, para publicar o site, `npx wrangler login`. Para ligar a CLI ao projeto de teste: `npx supabase link --project-ref xtnnayaxufhmyrqcwwnr`.

Projetos: TESTE `xtnnayaxufhmyrqcwwnr`; REAL `stblagzkkffbjuzltfrt`. O projeto de teste **pausa** se ficar dias sem uso: reative no painel (Restore project). A migração nova (`20261228120000_os_etapas.sql`) já está aplicada no TESTE.

## Próximos passos, em ordem

1. **Implantar a função `money` no TESTE**: a versão da R6 ainda não está lá (a CLI pede a sua confirmação).
   ```powershell
   npm run build:functions
   npx supabase functions deploy money --project-ref xtnnayaxufhmyrqcwwnr --use-api --yes
   node scripts/test-functions.mjs
   ```
2. **Corrigir em produção o "Salvar" do Mecânico** (vale fazer antes da onda): na `v0.3.0` ele pode apagar foto ou km gravados por outro aparelho. A correção já está nesta branch (commit `b7fa51f`: `services/fieldOSSave.ts`, `mergePhotos` em `services/photos.ts`); falta portar só essa parte para uma branch a partir da `main` e publicar.
3. **R7, retorno** (`services/osReturn.ts` já existe; falta a tela e a impressão não muda).
4. **Entrega no real**, nesta ordem, com backup antes: migração; função `money`; site e instalador 0.4.0 com o interruptor `osFlow` desligado; instalar em todos os PCs e reabrir o site nos celulares; só então o Dono liga o interruptor. Siga "Virada feita em 2026-11-18" em `docs/NUVEM-ESTADO.md`.
5. **Rodada própria:** a Recepção lançar e ver custo de peça (decidido em 2026-12-28, não implementado; ver `docs/PLANO-ONDA1.md`).

## Precisa do dono

- Confirmar com advogado ou contador o texto da garantia ("90 dias ou 10.000 km para defeitos de fábrica, sem prejuízo da garantia legal").
- R6: registrar a aprovação não muda a etapa, então o selo "Aguardando aprovação" continua e o cartão ainda tem o botão "Aprovar" (muda o status, não registra o aval). Fica assim ou um deve mudar o outro?

## O que ainda não foi verificado

- O último ajuste da R6 (foco, Enter e Esc na janela de aprovação; aviso de OS excluída) não foi visto no navegador.
- App Tauri real, modo arquivo na tela, impressão em papel A4, celular físico, 2 PCs físicos, PWA publicada offline.
- App `0.3.0` convivendo com o novo (por isso o interruptor só liga depois de todos os PCs atualizados).
- `os.save` pela função `money` nova em OS com recusa ou devolução e com adiantamento ou cobrança.
- Reversão: cópias diárias no formato v6 não abrem no app `0.3.0`.

## Regras que valem sempre

- Nunca `npx supabase config push` no real; nunca `CORS_ALLOW_LOCALHOST` no real; nada no real sem backup e sem o seu ok.
- Nunca ler nem commitar `database.json` ou `*.csv`. Testar com banco sintético (`node scripts/make-synthetic-db.mjs <pasta> --versao 6`).
- `npm run test:db -- reset` apaga a "Oficina Teste" do dono: não use sem refazer a conta (`scripts/test-seed-owner.cjs`).
- Forma de trabalho combinada: o Claude trabalha com autonomia (commit e push liberados) e pergunta só o que for segredo, ação física ou decisão de negócio.
