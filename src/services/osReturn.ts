import type { WorkOrder } from '../types';
import { normalizeName, normalizePlate, vehicleParts } from '../utils/links';

// Sugestão da OS anterior do mesmo veículo para marcar retorno. Puro. A pessoa escolhe.

type Ref = Pick<WorkOrder, 'id' | 'vehicle' | 'vehicleId' | 'clientId' | 'clientName' | 'createdAt'>;

const plateOf = (os: Ref): string => normalizePlate(vehicleParts(os.vehicle).plate);

const sameClient = (a: Ref, b: Ref): boolean =>
  a.clientId && b.clientId ? a.clientId === b.clientId : normalizeName(a.clientName) === normalizeName(b.clientName);

/** Placa manda (vale mesmo se o carro trocou de dono). Sem placa nos dois: id do veículo, ou mesmo nome e mesmo cliente. */
function sameVehicle(a: Ref, b: Ref): boolean {
  const pa = plateOf(a);
  const pb = plateOf(b);
  if (pa && pb) return pa === pb;
  if (a.vehicleId && a.vehicleId === b.vehicleId) return true;
  return !!a.vehicle.trim() && normalizeName(a.vehicle) === normalizeName(b.vehicle) && sameClient(a, b);
}

/** Houve serviço: cobrada, finalizada, paga ou entregue (orçamento arquivado sem serviço não conta). */
const wasDone = (os: WorkOrder): boolean =>
  os.status === 'AGUARDANDO_PAGAMENTO' || os.status === 'FINALIZADO' || !!os.deliveredAt || !!os.paymentDate
  || (os.status === 'ARQUIVADO' && !!os.financialId);

/** OS anteriores do mesmo veículo, a mais recente primeiro. */
export function suggestReturnOrigins(current: Ref, workOrders: readonly WorkOrder[]): WorkOrder[] {
  return workOrders
    .filter(o => o.id !== current.id && o.createdAt <= current.createdAt && wasDone(o) && sameVehicle(current, o))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.osNumber - a.osNumber);
}
