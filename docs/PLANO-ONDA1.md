# 1ª onda: o carro na OS

Plano de 2026-12-28, feito pelo `arquiteto` por leitura do código. Nada foi implementado nem executado. O comparativo que originou o plano está em `REVISAO-WORKFLOW.md`.

**Estado (2026-12-28):** R0 a R6 commitadas na branch `feat/onda1-etapas` (no GitHub). Migração `20261228120000_os_etapas.sql` aplicada só no projeto de TESTE. A função `money` do TESTE está na versão da R5 (funções 91 de 91): **falta implantar a da R6**. Nada no real. Próximas: R7 e entrega. Passo a passo para retomar: `docs/CONTINUAR.md`. Achado na R5 e presente no app 0.3.0: o "Salvar" do Mecânico pode apagar foto ou km gravados por outro aparelho (corrigido na branch, não em produção). Reversão: cópias diárias v6 não abrem no app 0.3.0.

## Ideia central

- `OSStatus` não muda. A etapa do manual é um campo separado (`stage`) que refina o status. Status novo quebraria PCs antigos, os guardas SQL e a função `money`.
- A data de cada mudança é gravada por **gatilho no servidor**, que vale também para PC antigo, celular e função `money`.
- Um interruptor em Config (`settings.osFlow`, só o Dono) liga a gravação: basta uma instalação nos PCs.

## O que o código exige

- Campo novo fora de `MAIN_KEYS` (`src/sync/split.ts`) vai para `work_order_finance.data.extra`: um PC 0.3.0 tiraria o campo da visão do Mecânico.
- `mergeOSEdit` e `mergeOSRecord` só levam campos conhecidos: campo novo sem regra perde a edição local sem aviso.
- `app.guard_work_orders` aceita do Mecânico só `status`, `checklist`, `photos` e `mileage`.

## Formato (tudo opcional em `WorkOrder`)

```ts
// work_orders.data (os três papéis leem; entram em MAIN_KEYS)
stage?: { status: OSStatus; id: OSStage; at: string }
complaint?: string
diagnosis?: { cause?: string; tests?: string; needs?: string; by?: string; at?: string }
returnOf?: { osId: string; osNumber: number; note?: string;
  cause?: 'PECA'|'EXECUCAO'|'DIAGNOSTICO'|'MAU_USO'|'SEM_RELACAO' }
deliveredAt?: string

// work_order_finance.data.extra (Dono e Recepção)
quoteSentAt?: string
approvals?: { id; at; kind: 'ORCAMENTO'|'ADICIONAL'; by: string;
  via: 'PRESENCIAL'|'TELEFONE'|'WHATSAPP'; registeredBy?: string; total: number;
  items: { id; description; price }[] }[]
declinedItems?: { id; kind: 'part'|'service'; description; price; category?;
  catalogItemId?; at; approvalId? }[]   // nunca com custo

// WorkshopSettings
osFlow?: true
```

| Status (colunas iguais às de hoje) | Etapas possíveis | Sem registro |
|---|---|---|
| Orçamento | Aguardando diagnóstico; Aguardando aprovação | sem itens: diagnóstico; com itens: aprovação |
| Aprovado | Aguardando peça | nenhuma |
| Em Serviço | Em execução; Aguardando peça; Aguardando aprovação (adicional); Em conferência | Em execução |
| Aguardando Pagamento | Pronto para entrega | Pronto para entrega |
| Finalizado | nenhuma | nenhuma |

A etapa só vale se `stage.status === os.status`. "Entregue" é `deliveredAt`, não etapa.

## Servidor (migração nova, compatível com o app 0.3.0)

1. Tabela `os_stage_events`, somente acréscimo, preenchida por gatilho em `work_orders`. Membros leem, ninguém grava direto. Fora do motor de sync e da cópia diária.
2. Gatilho `a0_keep`, antes de `a_guard`: se a linha nova vier sem a chave `stage`, `complaint`, `diagnosis`, `returnOf` ou `deliveredAt`, copia a antiga. Limpar grava `''` ou `null`.
3. `guard_work_orders` libera ao Mecânico `stage`, `complaint` e `diagnosis`, com limite de tamanho.

## Rodadas

| # | Conteúdo | Arquivos principais | Prova | Risco |
|---|---|---|---|---|
| R0 | Garantia nova nos textos | `utils/warranty.ts`, `printOS.ts`, `serviceSummary*.ts` | snapshots | Baixo (texto jurídico) |
| R1 | Histórico, `a0_keep`, guarda | migração nova, `supabase/tests/11_etapas.sql` | pgTAP | Médio |
| R2 | Tipos, split, merge, permissões, schema local v6, bundle | `types.ts`, `sync/{split,mergeRecord,diff}.ts`, `services/{osEditMerge,permissions,fieldOSSave}.ts`, `utils/migrations.ts`, `server/moneyHandler.ts` | ida e volta por papel, 2 aparelhos | **Alto** |
| R3 | Regras puras | `services/{osStage,osApproval,osReturn}.ts` | Vitest, vários fusos | Baixo |
| R4 | Etapas, entrega, interruptor | `App.tsx`, `Kanban*.tsx`, `ConfigPage.tsx` | navegador, 3 papéis, 800 px, celular | Médio |
| R5 | Queixa e laudo | `OSModal.tsx`, `agenda.ts`, `printOS.ts` | snapshots, offline | Médio |
| R6 | Aprovação, recusados, adicional | `modals/ApprovalModal.tsx`, `KanbanCardMenu.tsx` | total, bloqueio com receita | Médio |
| R7 | Retorno | `OSModal.tsx`, `App.tsx` | sugestão por veículo | Baixo |

R4 a R7 em sequência (todas tocam `App.tsx`). `revisor` obrigatório em R1, R2 e R6.

**Entrega no real, nesta ordem:** migração; função `money`; site e instalador 0.4.0 com o interruptor desligado; instalar em todos os PCs e reabrir o site nos celulares; o Dono liga o interruptor. **Reversão:** desligar o interruptor.

**Regras de recusa:** recusar move o item para `declinedItems` e recalcula o total; é bloqueado se a OS tem receita ou está Finalizada ou Arquivada. Item fora de qualquer aprovação mostra "Adicional sem aprovação" (avisa, não bloqueia).

## Ondas 2 e 3

5. Entrada: campo `intake`, aviso ao ir para "Em execução". 6. Conferência: campo `qualityCheck` na etapa "Em conferência". 7. Pós-venda: item G, contado de `deliveredAt`. 8. Peças: pedido e chegada ligados a "Aguardando peça". 9. Terceirização: campo `outsourced`, valor na parte financeira. 10. Categoria de serviço: item B Fase 1, **antes do pós-venda**. 11. Indicadores: leem o histórico, entregas, aprovações e retornos. 12. Escopo: aviso no agendamento. 13. Rotinas: lista no "Hoje".

## Decisões tomadas pela sessão (o dono pode reverter)

1. Etapa separada do status; colunas do quadro não mudam; a etapa aparece como selo e filtro.
2. Histórico gravado no servidor.
3. Entrega tem data própria e botão separado do pagamento.
4. Item recusado sai da lista e do total (substitui `OrderItem.declined` do item F).
5. O Mecânico não vê aprovações, porque contêm valores.
6. Sem aprovação registrada, o programa avisa e não bloqueia.
7. Mecânico escreve etapa, queixa e laudo; Dono e Recepção registram aprovação, entrega e causa do retorno.
8. A queixa sai nas duas vias impressas; o laudo, só na via da oficina.
9. O motivo do agendamento passa a preencher a queixa.
10. O retorno sugere a OS anterior do mesmo veículo; a pessoa escolhe.
11. Quem compra anota o preço no papel ou na nota; a administração lança.
12. OS antigas não são convertidas.

## Decidido pelo dono em 2026-12-28

- **A Recepção lança e vê o custo das peças** (substitui o "só o Dono" de 18/11). Rodada própria, ainda não implementada: RLS de `work_order_costs` e `catalog_costs`, `split.ts`, `permissions.ts`, `outbox.ts`, `moneyHandler.ts` e testes.
- **Começar R0 e R1** no projeto de teste.

## Precisa do dono

1. **Texto da garantia.** O dono definiu "90 dias ou 10.000 km para defeitos de fábrica". O CDC garante 90 dias em qualquer quilometragem, então o texto proposto é "90 dias ou 10.000 km para defeitos de fábrica, sem prejuízo da garantia legal". Confirmar com advogado ou contador.
2. **Aprovação para R2 em diante** (mudança de formato no app).
