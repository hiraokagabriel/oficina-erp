import React, { useMemo, useState } from 'react';
import type { WorkshopSettings } from '../types';
import { Icon } from '../components/ui/Icon';
import {
  CADASTRO_PER_SHEET,
  SINTETICA_COUNTS,
  buildCadastroSheet,
  buildSinteticaSheet,
  printCadastro,
  printSintetica,
  type SinteticaCount,
} from '../utils/printTemplates';
import { readSinteticaCount, writeSinteticaCount } from '../utils/printTemplatesPrefs';
import '../styles-templates.css';

interface Props {
  settings: WorkshopSettings;
}

/** Folha A4 em branco, reduzida: o mesmo HTML que vai para a impressora. */
const Preview: React.FC<{ html: string; label: string }> = ({ html, label }) => (
  <div className="tpl-paper" role="img" aria-label={label}>
    <iframe className="tpl-frame" srcDoc={html} title={label} sandbox="" tabIndex={-1} />
  </div>
);

export const PrintTemplatesPage: React.FC<Props> = ({ settings }) => {
  const [count, setCount] = useState<SinteticaCount>(() => readSinteticaCount());
  const shop = useMemo(() => ({ name: settings.name, logoText: settings.logoText }), [settings.name, settings.logoText]);
  const sintetica = useMemo(() => buildSinteticaSheet(shop, count), [shop, count]);
  const cadastro = useMemo(() => buildCadastroSheet(shop), [shop]);

  const pick = (n: SinteticaCount) => {
    setCount(n);
    writeSinteticaCount(n);
  };

  return (
    <div className="tpl-page">
      <div className="tpl-head">
        <h1 className="tpl-title">Impressos</h1>
        <p className="tpl-subtitle">Modelos em branco para imprimir. Nada que você faz aqui é gravado no sistema.</p>
      </div>

      <div className="tpl-grid">
        <section className="tpl-card" aria-labelledby="tpl-sint-title">
          <h2 id="tpl-sint-title" className="tpl-card__title">Ficha sintética</h2>
          <p className="tpl-card__text">O mecânico preenche à mão e entrega para o dono. Fichas divididas na horizontal da folha A4.</p>
          <div className="tpl-opts">
            <span className="tpl-opts__label" id="tpl-sint-count">Fichas por folha</span>
            <div className="segmented" role="group" aria-labelledby="tpl-sint-count">
              {SINTETICA_COUNTS.map(n => (
                <button key={n} type="button" aria-pressed={count === n} onClick={() => pick(n)}>{n}</button>
              ))}
            </div>
          </div>
          <Preview html={sintetica.html} label={`Pré-visualização da folha com ${count} ${count === 1 ? 'ficha sintética' : 'fichas sintéticas'}`} />
          <button type="button" className="btn tpl-print" onClick={() => printSintetica(shop, count)}>
            <Icon name="imprimir" size={18} /> Imprimir
          </button>
        </section>

        <section className="tpl-card" aria-labelledby="tpl-cad-title">
          <h2 id="tpl-cad-title" className="tpl-card__title">Ficha de cadastro</h2>
          <p className="tpl-card__text">{CADASTRO_PER_SHEET} por folha, cada uma com um furo para prender no arame e sair com um puxão.</p>
          <div className="tpl-opts">
            <span className="tpl-opts__label">Fichas por folha</span>
            <strong className="tpl-opts__fixed">{CADASTRO_PER_SHEET}</strong>
          </div>
          <Preview html={cadastro.html} label={`Pré-visualização da folha com ${CADASTRO_PER_SHEET} fichas de cadastro`} />
          <button type="button" className="btn tpl-print" onClick={() => printCadastro(shop)}>
            <Icon name="imprimir" size={18} /> Imprimir
          </button>
        </section>
      </div>
    </div>
  );
};
