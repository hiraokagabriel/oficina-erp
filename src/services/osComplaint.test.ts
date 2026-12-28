import { describe, it, expect } from 'vitest';
import type { WorkOrder } from '../types';
import { complaintChanges, complaintDraft, complaintFromPayload, complaintLimitErrors } from './osComplaint';
import { applyFieldSave, DIAGNOSIS_MERGED_TOO_BIG } from './fieldOSSave';
import { mergeOSEdit } from './osEditMerge';
import { mergeOSRecord, mergeRecord } from '../sync/mergeRecord';
import { appointmentReasonTarget } from './agenda';

const NOW = '2026-12-28T15:00:00.000Z';

const os = (extra: Partial<WorkOrder> = {}): WorkOrder => ({
  id: 'os-1', osNumber: 1, vehicle: 'Uno', clientName: 'Ana', clientPhone: '', mileage: 10,
  status: 'EM_SERVICO', parts: [], services: [], total: 0, createdAt: '2026-12-01T15:00:00.000Z', ...extra,
});

const full = os({ complaint: 'Barulho', diagnosis: { cause: 'Bucha', tests: 'P0300', needs: '2 h', by: 'Zé', at: NOW } });

describe('complaintChanges', () => {
  it('sem mudança não cria chave', () => {
    expect(complaintChanges(os(), complaintDraft(os()), 'Zé', NOW)).toEqual({});
    expect(complaintChanges(full, complaintDraft(full), 'Outro', NOW)).toEqual({});
    expect(complaintChanges(undefined, { complaint: '  \n', cause: '', tests: '', needs: '' }, 'Zé', NOW)).toEqual({});
  });

  it('preenche quem e quando no laudo e não corta o texto', () => {
    const long = 'a'.repeat(5000);
    const r = complaintChanges(os(), { complaint: long, cause: ' Junta ', tests: '', needs: '' }, 'Zé', NOW);
    expect(r.complaint).toBe(long);
    expect(r.diagnosis).toEqual({ cause: ' Junta ', tests: '', needs: '', by: 'Zé', at: NOW });
  });

  it('limpar grava vazio, sem omitir a chave', () => {
    const r = complaintChanges(full, { complaint: '', cause: '', tests: '', needs: '' }, 'Zé', NOW);
    expect(r).toEqual({ complaint: '', diagnosis: { cause: '', tests: '', needs: '', by: '', at: '' } });
    const saved = applyFieldSave(full, { opened: full, mileage: 10, texts: r }).os;
    expect(saved.complaint).toBe('');
    expect(saved.diagnosis).toBeNull();
    expect('diagnosis' in saved).toBe(true);
  });

  it('complaintFromPayload não cria chave undefined', () => {
    expect(Object.keys(complaintFromPayload({ complaint: undefined }))).toEqual([]);
  });
});

describe('salvar mantém queixa e laudo', () => {
  it('janela completa: campo não tocado fica o do banco; tocado vai por cima', () => {
    const current = os({ complaint: 'De outro PC', diagnosis: { tests: 'novo' } });
    const opened = os();
    const same = mergeOSEdit({ opened, edited: { ...opened, mileage: 11 }, current, drafts: undefined });
    expect(same.ok && same.base.complaint).toBe('De outro PC');
    const edited = { ...opened, ...complaintChanges(opened, { complaint: '', cause: 'Junta', tests: '', needs: '' }, 'Zé', NOW) };
    const r = mergeOSEdit({ opened, edited, current, drafts: undefined });
    expect(r.ok && r.base.diagnosis).toMatchObject({ cause: 'Junta', tests: 'novo', by: 'Zé' });
  });

  it('sync (mergeOSRecord) mantém os campos digitados aqui e os do servidor', () => {
    const base = os();
    const r = mergeOSRecord(base, os({ complaint: 'Daqui' }), os({ diagnosis: { cause: 'De lá' } }));
    expect(r?.value.complaint).toBe('Daqui');
    expect(r?.value.diagnosis).toEqual({ cause: 'De lá' });
  });
});

describe('quem assina o laudo na fusão', () => {
  const opened = os({ diagnosis: { cause: 'Bucha', by: 'Zé', at: NOW } });
  const later = '2026-12-29T10:00:00.000Z';
  const current = os({ diagnosis: { cause: 'Bucha', tests: 'de outro', by: 'Ana', at: later } });
  const merge = (cause: string) => {
    const texts = complaintChanges(opened, { complaint: '', cause, tests: '', needs: '' }, 'Zé', NOW);
    return mergeOSRecord(opened, { ...opened, ...texts }, current)?.value.diagnosis;
  };

  it('texto desta edição leva o carimbo dela, mesmo igual ao da abertura', () => {
    expect(merge('Junta')).toEqual({ cause: 'Junta', tests: 'de outro', by: 'Zé', at: NOW });
  });
  it('apagar o próprio texto, sobrando texto de outro, mantém o carimbo atual', () => {
    expect(merge('')).toEqual({ cause: '', tests: 'de outro', by: 'Ana', at: later });
  });
});

describe('laudo grande demais depois de juntar dois aparelhos', () => {
  const half = 'x'.repeat(9000);
  const opened = os();
  const current = os({ diagnosis: { tests: half } });
  const texts = { diagnosis: { cause: half } };

  it('visão de campo recusa e diz o motivo, sem gravar', () => {
    const r = applyFieldSave(current, { opened, mileage: 10, texts });
    expect(r.os).toBe(current);
    expect(r.error).toBe(DIAGNOSIS_MERGED_TOO_BIG);
  });
  it('sync avisa que o laudo ficou grande demais', () => {
    const r = mergeRecord('workOrders', { base: opened, value: { ...opened, ...texts }, server: current });
    expect(r.kind === 'merged' && r.message).toContain('grande demais');
  });
});

describe('complaintLimitErrors', () => {
  it('avisa só no campo que passou', () => {
    const draft = { complaint: 'a'.repeat(4001), cause: 'ok', tests: '', needs: '' };
    const e = complaintLimitErrors(os(), draft, 'Zé', NOW);
    expect(e.complaint).toContain('4000');
    expect(e.diagnosis).toBeUndefined();
    expect(complaintLimitErrors(os(), { ...draft, complaint: '', cause: 'b'.repeat(17000) }, 'Zé', NOW).diagnosis).toBeTruthy();
  });
});

describe('motivo do agendamento', () => {
  it('com etapas e laudo vai para a queixa; sem, segue para a observação interna', () => {
    expect(appointmentReasonTarget(' Freio ', true)).toEqual({ complaint: 'Freio', note: '' });
    expect(appointmentReasonTarget(' Freio ', false)).toEqual({ complaint: '', note: 'Freio' });
  });
});
