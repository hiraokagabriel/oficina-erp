import type { OSStatus, WorkOrder } from '../types';

// Etapa do manual (`WorkOrder.stage`). Pura.

/**
 * Para somar a toda mudança de status: a etapa de outro status é gravada como `null` (senão voltaria a valer quando a
 * OS retornasse àquele status). Só quando a chave existe com uma etapa; não inventa o campo em OS sem etapa.
 */
export const stageReset = (os: Pick<WorkOrder, 'stage'>, status: OSStatus): { stage?: null } =>
  os.stage && os.stage.status !== status ? { stage: null } : {};
