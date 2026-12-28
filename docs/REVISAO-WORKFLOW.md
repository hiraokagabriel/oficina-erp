# Workflow da oficina × OficinaPro

Revisão de 2026-12-28. **Proposta: nada foi implementado.**
Fontes: os artifacts "Manual de Processos", "Obrigações dos Mecânicos", "Obrigações do Escritório" e "Fluxo de Informações", e o código atual (`src/types.ts`, `permissions.ts`, `fieldOSSave.ts`, `warranty.ts`, `todaySummary.ts`, `partsToBuy.ts`). As telas não foram testadas no navegador.

## Resumo

O programa cobre bem o dinheiro (OS, parcelas, adiantamentos, contas, margem), a agenda, as fotos, a vistoria e a impressão. Ele não cobre o caminho do carro descrito no manual: etapas, laudo, aprovação, conferência, retorno e pós-venda. A regra "o que não está na OS não aconteceu" hoje não pode ser cumprida, porque faltam os campos.

## Comparativo por etapa

| Etapa do manual | O que o programa tem | O que falta |
|---|---|---|
| 1. Agendamento e triagem | Agenda com motivo; cliente, veículo e placa | Queixa como campo da OS (o motivo vai para a observação interna); origem do cliente; aviso de serviço fora do escopo ou de frota |
| 2. Entrada | Km, fotos, vistoria, previsão de entrega | Combustível, avarias, objetos no carro; vistoria obrigatória antes do box |
| 3. Diagnóstico | Fotos; observações em texto livre | Laudo (causa, códigos, medições, peças e horas); validação pelo outro mecânico; o Mecânico não grava texto na OS |
| 4. Orçamento e aprovação | OS com peças e serviços separados; impressão | Data de envio; aprovação (quem, quando, como); itens recusados; nova aprovação de adicional |
| 5. Peças | Lista "Peças a comprar"; custo por item (só Dono) | Fornecedor, pedido, chegada; "aguardando peça"; peça trazida pelo cliente |
| 6. Execução | Status "Em Serviço"; técnico | O que foi feito, torques, adicional encontrado |
| 7. Conferência cruzada | Vistoria (é a de entrada) | Checklist de qualidade, teste de rodagem, km de saída, quem conferiu diferente de quem fez |
| 8. Entrega e cobrança | Pagamento, parcelas, garantia de 90 dias impressa | Data de entrega; peça velha oferecida; próxima revisão; agendar pós-venda |
| 9. Pós-venda | Nada (planejado no item G) | Contatos por tipo de serviço, registrados na OS |
| Retorno em garantia | Nada | OS vinculada à original; causa (peça, execução, diagnóstico, mau uso, sem relação) |
| Terceirização | Nada | Parceiro, valor, prazo; aviso ao cliente |
| Indicadores | Ticket médio, margem, atrasos em aberto | Prazo cumprido, aprovação, retorno, atraso de fornecedor, tempo por etapa |
| Rotinas de apoio | Lançamentos e contas a pagar | Abertura e fechamento; datas de elevador, torquímetro e extintor; comprovante de óleo |

## Três bloqueios de base

1. **Quadro com status diferentes.** O manual usa: aguardando diagnóstico, aguardando aprovação, aguardando peça, em execução, em conferência, pronto para entrega. O programa usa: Orçamento, Aprovado, Em Serviço, Aguardando Pagamento, Finalizado, Arquivado.
2. **Mecânico quase não escreve.** Ele grava status, vistoria, fotos e km. Laudo, execução e conferência são obrigações dele no manual.
3. **Não há datas das mudanças de etapa nem data de entrega.** Sem elas não há "prazo cumprido" nem "tempo em cada etapa". O manual diz que o prazo cumprido já pode ser medido, mas a data de entrega não é gravada.

## Lacunas priorizadas

Tamanho: P (pequeno), M (médio), G (grande).

### 1ª onda: o carro na OS

| # | Lacuna | Tam. | Já está em PROXIMOS-PASSOS? |
|---|---|---|---|
| 1 | Etapas do manual no quadro, com data e hora de cada mudança (inclui a entrega) | G | Não |
| 2 | Queixa e laudo na OS, com permissão para o Mecânico escrever | M | Não |
| 3 | Aprovação registrada à mão (quem, quando, como), itens recusados e nova aprovação de adicional | M | Em parte (F é a versão por link) |
| 4 | Retorno: OS vinculada e causa | P/M | Não |

### 2ª onda: qualidade e cliente

| # | Lacuna | Tam. | Já está? |
|---|---|---|---|
| 5 | Entrada completa (combustível, avarias, objetos) e obrigatória | P | Não |
| 6 | Conferência cruzada com checklist, teste de rodagem e km de saída | M | Não |
| 7 | Pós-venda com os prazos do manual | M | Sim (G) |
| 8 | Peças: fornecedor, pedido, chegada, peça do cliente | M | Em parte (C, D1) |
| 9 | Terceirização: parceiro, valor, prazo | P | Não |

### 3ª onda: gestão

| # | Lacuna | Tam. | Já está? |
|---|---|---|---|
| 10 | Categoria de serviço (lista fechada) | M | Sim (B Fase 1) |
| 11 | Painel de indicadores e origem do cliente | M | Em parte (C) |
| 12 | Aviso de escopo e frota na triagem | P | Não |
| 13 | Abertura e fechamento do dia; vencimento de manutenções e extintores | P | Não |

**Deixar fora do programa:** EPIs, regras do elevador, limpeza, resíduos, atas e empréstimo de ferramentas. Papel e cartaz resolvem.

## Ordem sugerida

1. A segurança (item E) continua primeiro, como você decidiu.
2. Depois, a 1ª onda, antes de C e B. Os lembretes (G), o link de orçamento (F) e os indicadores dependem desses registros.
3. A 1ª onda muda o formato da OS e o que o Mecânico grava. Precisa de plano do `arquiteto` e de todos os PCs atualizados antes de gravar dados novos.

## Contradições

Decididas pelo dono em 2026-12-28:

| Assunto | Decisão |
|---|---|
| Garantia | 90 dias ou 10.000 km para defeitos de fábrica |
| Pós-venda | 3 ou 7 dias, conforme o serviço |
| Preço da peça | Quem compra anota; a parte administrativa lança |

Em aberto no manual:

- Quem faz a entrada: a tabela do workflow diz Atendimento; a seção "Entrada" e as obrigações dizem Mecânico. O plano assume Mecânico para a vistoria.
- Retorno: o manual diz que causa e vínculo estão "em produção", mas não achei esses campos no código desta branch.

O plano da 1ª onda está em `PLANO-ONDA1.md`.
