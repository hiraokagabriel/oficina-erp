import React, { useMemo, useState } from 'react';
import type { WorkshopSettings } from '../types';
import { Icon } from '../components/ui/Icon';
import {
  AVISO_PER_SHEET,
  CADASTRO_PER_SHEET,
  CHAVEIRO_PER_SHEET,
  RECIBO_COUNTS,
  SINTETICA_COUNTS,
  buildAvisoSheet,
  buildCadastroSheet,
  buildChaveiroSheet,
  buildReciboSheet,
  buildSinteticaSheet,
  buildVistoriaSheet,
  printAviso,
  printCadastro,
  printChaveiro,
  printRecibo,
  printSintetica,
  printVistoria,
  type ReciboCount,
  type SinteticaCount,
} from '../utils/printTemplates';
import { readReciboCount, readSinteticaCount, writeReciboCount, writeSinteticaCount } from '../utils/printTemplatesPrefs';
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

interface CardProps {
  id: string;
  title: string;
  text: string;
  html: string;
  previewLabel: string;
  onPrint: () => void;
  /** Controle de quantidade por folha: seletor (várias opções) ou número fixo. */
  perSheet: React.ReactNode;
}

const TemplateCard: React.FC<CardProps> = ({ id, title, text, html, previewLabel, onPrint, perSheet }) => (
  <section className="tpl-card" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`} className="tpl-card__title">{title}</h2>
    <p className="tpl-card__text">{text}</p>
    <div className="tpl-opts">{perSheet}</div>
    <Preview html={html} label={previewLabel} />
    <button type="button" className="btn tpl-print" onClick={onPrint}>
      <Icon name="imprimir" size={18} /> Imprimir
    </button>
  </section>
);

const FixedCount: React.FC<{ n: number; label?: string }> = ({ n, label = 'Por folha' }) => (
  <>
    <span className="tpl-opts__label">{label}</span>
    <strong className="tpl-opts__fixed">{n}</strong>
  </>
);

function CountPicker<T extends number>({ id, label, options, value, onPick }: {
  id: string;
  label: string;
  options: readonly T[];
  value: T;
  onPick: (n: T) => void;
}) {
  return (
    <>
      <span className="tpl-opts__label" id={id}>{label}</span>
      <div className="segmented" role="group" aria-labelledby={id}>
        {options.map(n => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onPick(n)}>{n}</button>
        ))}
      </div>
    </>
  );
}

export const PrintTemplatesPage: React.FC<Props> = ({ settings }) => {
  const [sintCount, setSintCount] = useState<SinteticaCount>(() => readSinteticaCount());
  const [reciboCount, setReciboCount] = useState<ReciboCount>(() => readReciboCount());
  const shop = useMemo(() => ({ name: settings.name, logoText: settings.logoText }), [settings.name, settings.logoText]);
  const sintetica = useMemo(() => buildSinteticaSheet(shop, sintCount), [shop, sintCount]);
  const cadastro = useMemo(() => buildCadastroSheet(shop), [shop]);
  const chaveiro = useMemo(() => buildChaveiroSheet(shop), [shop]);
  const aviso = useMemo(() => buildAvisoSheet(shop), [shop]);
  const vistoria = useMemo(() => buildVistoriaSheet(shop), [shop]);
  const recibo = useMemo(() => buildReciboSheet(shop, reciboCount), [shop, reciboCount]);

  return (
    <div className="tpl-page">
      <div className="tpl-head">
        <h1 className="tpl-title">Impressos</h1>
        <p className="tpl-subtitle">Modelos em branco para imprimir. Nada que você faz aqui é gravado no sistema.</p>
      </div>

      <div className="tpl-grid">
        <TemplateCard
          id="tpl-sint"
          title="Ficha sintética"
          text="O mecânico preenche à mão e entrega para o dono. Fichas divididas na horizontal da folha A4."
          html={sintetica.html}
          previewLabel={`Pré-visualização da folha com ${sintCount} ${sintCount === 1 ? 'ficha sintética' : 'fichas sintéticas'}`}
          onPrint={() => printSintetica(shop, sintCount)}
          perSheet={
            <CountPicker
              id="tpl-sint-count"
              label="Fichas por folha"
              options={SINTETICA_COUNTS}
              value={sintCount}
              onPick={n => { setSintCount(n); writeSinteticaCount(n); }}
            />
          }
        />

        <TemplateCard
          id="tpl-cad"
          title="Ficha de cadastro"
          text={`${CADASTRO_PER_SHEET} por folha, cada uma com um furo para prender no arame e sair com um puxão.`}
          html={cadastro.html}
          previewLabel={`Pré-visualização da folha com ${CADASTRO_PER_SHEET} fichas de cadastro`}
          onPrint={() => printCadastro(shop)}
          perSheet={<FixedCount n={CADASTRO_PER_SHEET} label="Fichas por folha" />}
        />

        <TemplateCard
          id="tpl-key"
          title="Etiqueta de chave"
          text={`${CHAVEIRO_PER_SHEET} por folha, com furo para o chaveiro e a placa em destaque para achar o carro no pátio.`}
          html={chaveiro.html}
          previewLabel={`Pré-visualização da folha com ${CHAVEIRO_PER_SHEET} etiquetas de chave`}
          onPrint={() => printChaveiro(shop)}
          perSheet={<FixedCount n={CHAVEIRO_PER_SHEET} label="Etiquetas por folha" />}
        />

        <TemplateCard
          id="tpl-warn"
          title="Aviso “Não ligar”"
          text="Para deixar no volante ou no painel do carro que não pode ser ligado nem movido."
          html={aviso.html}
          previewLabel={`Pré-visualização da folha com ${AVISO_PER_SHEET} avisos`}
          onPrint={() => printAviso(shop)}
          perSheet={<FixedCount n={AVISO_PER_SHEET} label="Avisos por folha" />}
        />

        <TemplateCard
          id="tpl-vist"
          title="Vistoria em branco"
          text="Os mesmos itens do checklist do sistema, com OK, Trocar e Urgente para marcar à mão na bancada."
          html={vistoria.html}
          previewLabel="Pré-visualização da folha de vistoria em branco"
          onPrint={() => printVistoria(shop)}
          perSheet={<FixedCount n={1} label="Folhas por vistoria" />}
        />

        <TemplateCard
          id="tpl-rec"
          title="Recibo"
          text="Recibo simples com valor, quem pagou, referente a, data e assinatura."
          html={recibo.html}
          previewLabel={`Pré-visualização da folha com ${reciboCount} recibos`}
          onPrint={() => printRecibo(shop, reciboCount)}
          perSheet={
            <CountPicker
              id="tpl-rec-count"
              label="Recibos por folha"
              options={RECIBO_COUNTS}
              value={reciboCount}
              onPick={n => { setReciboCount(n); writeReciboCount(n); }}
            />
          }
        />
      </div>
    </div>
  );
};
