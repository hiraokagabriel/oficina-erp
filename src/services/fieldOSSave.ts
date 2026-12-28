import type { OSPhoto, WorkOrder } from '../types';
import { applyNewFields } from './osNewFields';
import { fieldLimitError } from './osLimits';
import { resolveSavedPhotos } from './photoDraft';
import { MAX_PHOTOS_PER_OS } from './photos';

// Salvar da "visão de campo" (Mecânico, docs/NUVEM-UX.md 7.3): quem não tem `os.editFields` grava SÓ km, fotos,
// queixa e laudo por cima da OS ATUAL do banco. Puro. Nada de cliente, veículo, itens, preços, adiantamentos, status, vistoria
// ou lançamentos: o resto da OS sai idêntico (mesmas referências).

export interface FieldSaveInput {
  mileage: number;
  /** Lista do rascunho do modal (a verdade para as fotos). Sem lista, mantém as da OS. */
  photos?: readonly OSPhoto[];
  /** Queixa e laudo: como a janela abriu e como ficou. Só o que o Mecânico mexeu é gravado. */
  edits?: { opened: FieldTexts; edited: FieldTexts };
}

type FieldTexts = Pick<WorkOrder, 'complaint' | 'diagnosis'>;

export interface FieldSaveResult {
  os: WorkOrder;
  /** Campos que outro aparelho também mudou (ficou o digitado). */
  conflicts: string[];
  /** Recusado (texto grande demais): `os` é a atual, sem mudança; mostrar a mensagem e não salvar. */
  error?: string;
}

export function applyFieldSave(current: WorkOrder, input: FieldSaveInput): FieldSaveResult {
  const mileage = Number.isFinite(input.mileage) && input.mileage >= 0 ? Math.floor(input.mileage) : current.mileage;
  const { photos: currentPhotos, ...rest } = current;
  const photos = resolveSavedPhotos(currentPhotos, input.photos)?.slice(0, MAX_PHOTOS_PER_OS);
  const out: WorkOrder = { ...rest, mileage, ...(photos && photos.length > 0 ? { photos } : {}) };
  let conflicts: string[] = [];
  if (input.edits) {
    const { opened, edited } = input.edits;
    conflicts = applyNewFields(out, opened, { complaint: edited.complaint, diagnosis: edited.diagnosis }, current, current.status);
  }
  const error = fieldLimitError(current, out);
  return error ? { os: current, conflicts: [], error } : { os: out, conflicts };
}
