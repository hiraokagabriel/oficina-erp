import type { OSPhoto, WorkOrder } from '../types';
import { stable } from '../utils/merge3';
import { applyNewFields } from './osNewFields';
import { fieldLimitError } from './osLimits';
import { mergePhotos } from './photos';

// Salvar da "visão de campo" (Mecânico, docs/NUVEM-UX.md 7.3): quem não tem `os.editFields` grava SÓ km, fotos,
// queixa e laudo por cima da OS ATUAL do banco, e só o que mudou desde a abertura da janela (o que outro aparelho
// mudou fica). Puro. Nada de cliente, veículo, itens, preços, adiantamentos, status, vistoria
// ou lançamentos: o resto da OS sai idêntico (mesmas referências).

type FieldTexts = Pick<WorkOrder, 'complaint' | 'diagnosis'>;

export interface FieldSaveInput {
  /** A OS como a janela abriu. */
  opened: Pick<WorkOrder, 'mileage' | 'photos'> & FieldTexts;
  mileage: number;
  /** Lista do rascunho do modal. Sem lista, mantém as da OS. */
  photos?: readonly OSPhoto[];
  /** Queixa e laudo como ficaram na janela; ausente = não mexeu. */
  texts?: FieldTexts;
}

export interface FieldSaveResult {
  os: WorkOrder;
  /** Campos que outro aparelho também mudou (ficou o digitado). */
  conflicts: string[];
  /** Fotos acrescentadas aqui que passaram do limite (os arquivos vão para a lixeira). */
  trimmedPhotoIds: string[];
  /** Recusado (texto grande demais): `os` é a atual, sem mudança; mostrar a mensagem e não salvar. */
  error?: string;
}

export const DIAGNOSIS_MERGED_TOO_BIG =
  'O laudo ficou grande demais ao juntar com o que foi escrito em outro aparelho. Resuma o seu texto e salve de novo.';

export function applyFieldSave(current: WorkOrder, input: FieldSaveInput): FieldSaveResult {
  const { opened } = input;
  const typed = Number.isFinite(input.mileage) && input.mileage >= 0 ? Math.floor(input.mileage) : opened.mileage;
  const out: WorkOrder = { ...current };
  if (typed !== opened.mileage) out.mileage = typed;

  let trimmedPhotoIds: string[] = [];
  if (input.photos) {
    const merged = mergePhotos(opened.photos ?? [], input.photos, current.photos ?? []);
    trimmedPhotoIds = merged.trimmedPhotoIds;
    if (merged.touched) {
      if (merged.photos.length > 0) out.photos = merged.photos;
      else delete out.photos;
    }
  }

  const conflicts = input.texts
    ? applyNewFields(out, opened, { complaint: input.texts.complaint, diagnosis: input.texts.diagnosis }, current, current.status)
    : [];

  const error = fieldLimitError(current, out);
  if (!error) return { os: out, conflicts, trimmedPhotoIds };
  const joined = conflicts.length > 0 || stable(current.diagnosis ?? null) !== stable(opened.diagnosis ?? null);
  return { os: current, conflicts: [], trimmedPhotoIds: [], error: joined && error.startsWith('O laudo') ? DIAGNOSIS_MERGED_TOO_BIG : error };
}
