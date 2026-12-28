import React from 'react';
import type { OSDiagnosis } from '../types';
import { ComplaintDraft, ComplaintErrors, DIAGNOSIS_FIELDS, DIAGNOSIS_LABELS } from '../services/osComplaint';
import { formatDateOnly, parseDateFlexible } from '../utils/dates';
import { Icon } from './ui/Icon';

interface Props {
  draft: ComplaintDraft;
  onChange: (draft: ComplaintDraft) => void;
  errors: ComplaintErrors;
  /** Laudo já gravado: mostra quem preencheu e quando. */
  saved?: OSDiagnosis | null;
}

const PLACEHOLDERS = {
  cause: 'Ex.: junta do cabeçote queimada',
  tests: 'Ex.: teste de compressão, código P0300',
  needs: 'Ex.: junta, óleo, 6 horas',
};

const madeBy = (saved: OSDiagnosis | null | undefined): string => {
  if (!saved?.by) return '';
  const day = saved.at ? formatDateOnly(parseDateFlexible(saved.at)).split('-').reverse().join('/') : '';
  return `Laudo preenchido por ${saved.by}${day ? ` em ${day}` : ''}.`;
};

/** Queixa do cliente e laudo (janela completa e visão de campo). Só aparece com "Etapas e laudo" ligado. */
export const OSComplaintFields: React.FC<Props> = ({ draft, onChange, errors, saved }) => {
  const box = (id: string, key: keyof ComplaintDraft, label: string, placeholder: string, errorId?: string) => (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      <textarea id={id} className="form-input form-textarea" value={draft[key]} placeholder={placeholder}
        aria-invalid={errorId ? true : undefined} aria-describedby={errorId}
        onChange={e => onChange({ ...draft, [key]: e.target.value })} style={{ minHeight: 60 }} />
    </div>
  );
  const info = madeBy(saved);

  return (
    <section className="osm-section" aria-labelledby="osm-h-laudo">
      <h3 id="osm-h-laudo" className="osm-h"><Icon name="prancheta" size={18} /> Queixa e laudo</h3>
      {box('os-complaint', 'complaint', 'Queixa do cliente', 'O que o cliente contou', errors.complaint ? 'os-complaint-error' : undefined)}
      {errors.complaint && <p id="os-complaint-error" className="field-error" role="alert">{errors.complaint}</p>}
      {DIAGNOSIS_FIELDS.map(k => (
        <React.Fragment key={k}>
          {box(`os-diag-${k}`, k, DIAGNOSIS_LABELS[k], PLACEHOLDERS[k], errors.diagnosis ? 'os-diag-error' : undefined)}
        </React.Fragment>
      ))}
      {errors.diagnosis && <p id="os-diag-error" className="field-error" role="alert">{errors.diagnosis}</p>}
      {info && <p className="osm-hint">{info}</p>}
    </section>
  );
};
