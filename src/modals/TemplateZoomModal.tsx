import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useTopmostEscape } from '../hooks/useTopmostEscape';
import { PAGE_MM, type TemplateDoc } from '../utils/printTemplates';

interface Props {
  title: string;
  doc: TemplateDoc;
  onClose: () => void;
}

type Mode = 'unit' | 'sheet';

const PX_PER_MM = 96 / 25.4;
/** A folha inteira é renderizada com 0,5 mm a menos que o A4 (ver printTemplates.ts). */
const SHEET_PX = { width: PAGE_MM.width * PX_PER_MM, height: (PAGE_MM.height - 0.5) * PX_PER_MM };
const MAX_SCALE = 3;
/** Respiro do palco (px); o CSS usa o mesmo valor. A área útil é o palco menos o respiro dos dois lados. */
const STAGE_PAD = 12;

/** Conferência do que vai sair na impressora: uma ficha em tamanho grande ou a folha inteira. Só leitura. */
export const TemplateZoomModal: React.FC<Props> = ({ title, doc, onClose }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [mode, setMode] = useState<Mode>('unit');
  const [scale, setScale] = useState(1);

  useFocusTrap(true, dialogRef);
  useTopmostEscape(true, onClose);
  useEffect(() => { closeRef.current?.focus(); }, []);

  const natural = mode === 'unit'
    ? { width: doc.unitMm.width * PX_PER_MM, height: doc.unitMm.height * PX_PER_MM }
    : SHEET_PX;

  // Encaixa o documento na área disponível (a janela pode ser redimensionada com ela aberta).
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const fit = () => {
      const w = stage.clientWidth - 2 * STAGE_PAD;
      const h = stage.clientHeight - 2 * STAGE_PAD;
      if (w > 0 && h > 0) setScale(Math.min(w / natural.width, h / natural.height, MAX_SCALE));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [natural.width, natural.height]);

  return (
    <div className="modal-overlay tpl-zoom-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="tpl-zoom" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="tpl-zoom__head">
          <h2 id={titleId} className="tpl-zoom__title">{title}</h2>
          <div className="segmented" role="group" aria-label="O que ampliar">
            <button type="button" aria-pressed={mode === 'unit'} onClick={() => setMode('unit')}>
              {doc.slots > 1 ? 'Uma unidade' : 'Documento'}
            </button>
            {doc.slots > 1 && (
              <button type="button" aria-pressed={mode === 'sheet'} onClick={() => setMode('sheet')}>Folha inteira</button>
            )}
          </div>
          <button ref={closeRef} type="button" className="btn-secondary tpl-zoom__close" onClick={onClose}>
            <Icon name="fechar" size={18} /> Fechar
          </button>
        </div>

        <div ref={stageRef} className="tpl-zoom__stage">
          <div className="tpl-zoom__paper" style={{ width: natural.width * scale, height: natural.height * scale }}>
            <iframe
              className="tpl-zoom__frame"
              srcDoc={mode === 'unit' ? doc.unitHtml : doc.html}
              title={`${title}: ${mode === 'unit' ? 'uma unidade' : 'folha inteira'}`}
              sandbox=""
              scrolling="no"
              tabIndex={-1}
              style={{ width: natural.width, height: natural.height, transform: `scale(${scale})` }}
            />
          </div>
        </div>

        <p className="tpl-zoom__hint">
          {mode === 'unit'
            ? `Tamanho real de uma unidade: ${Math.round(doc.unitMm.width)} × ${Math.round(doc.unitMm.height)} mm. `
            : 'Folha A4 inteira, como vai sair na impressora. '}
          Esc fecha.
        </p>
      </div>
    </div>
  );
};
