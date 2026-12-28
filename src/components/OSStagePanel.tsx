import { useEffect, useState } from 'react';
import { STATUS_LABELS, type WorkOrder } from '../types';
import { useDatabase } from '../context/DatabaseContext';
import { stageBadge } from '../services/osStage';
import { needsAdditionalApproval } from '../services/osApproval';
import { stageEventLine, type StageEvent } from '../services/stageHistory';
import { Icon } from './ui/Icon';

/** "Andamento" na janela da OS: etapa atual, entrega e, na nuvem com internet, o histórico gravado no servidor. */
export function OSStagePanel({ os }: { os: WorkOrder }) {
  const { cloud } = useDatabase();
  const load = cloud?.stageHistory;
  const online = cloud?.online !== false;
  const [open, setOpen] = useState(false);
  // Guarda de qual OS é a lista: a de outra OS nunca aparece. list null = falhou.
  const [loaded, setLoaded] = useState<{ osId: string; list: StageEvent[] | null } | null>(null);
  const events = loaded?.osId === os.id ? loaded.list : undefined; // undefined = carregando
  const synced = (cloud?.pending ?? 0) === 0;
  const badge = stageBadge(os);

  useEffect(() => {
    if (!open || !load || !online) return;
    let alive = true;
    void load(os.id).then(list => { if (alive) setLoaded({ osId: os.id, list }); });
    return () => { alive = false; };
  }, [open, load, online, os.id, synced]); // `synced`: busca de novo quando a fila de envio esvazia

  return (
    <section className="osm-section" aria-labelledby="osm-h-andamento">
      <h3 id="osm-h-andamento" className="osm-h"><Icon name="processos" size={18} /> Andamento</h3>
      <p className="osm-stage-now">
        {STATUS_LABELS[os.status]}
        {badge && <span className={`stage-badge stage-badge--${badge.kind.toLowerCase().replace(/_/g, '-')}`}>{badge.label}</span>}
      </p>
      {/* O Mecânico não recebe as aprovações, então nunca vê este aviso. */}
      {needsAdditionalApproval(os) && (
        <p className="osm-note osm-note--warn" role="status">
          <Icon name="alerta" size={16} />
          <span>Adicional sem aprovação. Para registrar, feche esta janela e use "Aprovação do cliente" no botão "Mais" do cartão.</span>
        </p>
      )}
      {load && (
        <details className="osm-stage-history" onToggle={e => setOpen(e.currentTarget.open)}>
          <summary>Ver histórico</summary>
          {!online ? <p className="osm-hint">O histórico precisa de internet.</p>
            : events === undefined ? <p className="osm-hint">Carregando...</p>
            : events === null ? <p className="osm-hint">Não deu para buscar o histórico agora.</p>
            : events.length === 0 ? <p className="osm-hint">Ainda sem mudanças registradas.</p>
            : (
              <ul>
                {events.map(e => {
                  const line = stageEventLine(e);
                  return <li key={e.id}><span>{line.when}</span><strong>{line.what}</strong></li>;
                })}
              </ul>
            )}
        </details>
      )}
    </section>
  );
}
