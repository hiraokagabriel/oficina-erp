import { ALL_STAGES, STAGE_LABELS, type StageFilter } from '../services/osStage';

/** Filtro por etapa do quadro (só com "Etapas e laudo" ligado). */
export function StageFilterSelect({ id, value, onChange }: { id: string; value: StageFilter; onChange: (v: StageFilter) => void }) {
  return (
    <div className="kanban-tech-filter">
      <label htmlFor={id} className="kanban-filter-label">Etapa</label>
      <select id={id} className="form-input" value={value} onChange={(e) => onChange(e.target.value as StageFilter)}>
        <option value="ALL">Todas as etapas</option>
        {ALL_STAGES.map(s => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
        <option value="ENTREGUE">Entregue</option>
      </select>
    </div>
  );
}
