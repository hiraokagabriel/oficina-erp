// Garantia dos serviços: fonte única para a OS impressa (printOS.ts) e o resumo do cliente.

export const WARRANTY_DAYS = 90;

/** Limite de quilometragem da garantia para defeitos de fábrica. */
export const WARRANTY_KM_TEXT = '10.000 km';

/** Prazo por extenso, como aparece na cláusula 4 da OS impressa. */
export const WARRANTY_TERM_TEXT = `90 (noventa) dias ou ${WARRANTY_KM_TEXT}`;

/** Ressalva obrigatória: o prazo da oficina não reduz o que a lei já garante. */
export const WARRANTY_LEGAL_TEXT = 'sem prejuízo da garantia legal';

/** Texto curto de garantia para o resumo do cliente. */
export const WARRANTY_SUMMARY_TEXT =
  `Garantia de ${WARRANTY_TERM_TEXT} para defeitos de fábrica, ${WARRANTY_LEGAL_TEXT}. ` +
  'Conta da data de entrega do veículo e vale apenas para os itens cobrados.';
