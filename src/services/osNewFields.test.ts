import { describe, expect, it } from 'vitest';
import type { OSApproval, OSDeclinedItem, WorkOrder } from '../types';
import { migrate } from '../utils/migrations';
import { updateWorkOrderData } from '../utils/helpers';
import { classify } from '../sync/diff';
import { mergeOSRecord } from '../sync/mergeRecord';
import { joinWorkOrder, splitWorkOrder } from '../sync/split';
import { fixture } from '../sync/testKit';
import { handleMoneyOp } from '../server/moneyHandler';
import { OP, baseOS, makeMoney } from '../server/moneyTestKit';
import { OWNER, RECEP, auth } from '../server/testKit';
import { conflictsMessage, DECLINED_REMOVED_MESSAGE, mergeOSEdit, STAGE_DROPPED_MESSAGE } from './osEditMerge';
import { COMPLAINT_MAX_CHARS, DIAGNOSIS_MAX_BYTES, STAGE_MAX_BYTES, fieldLimitError, jsonbBytes } from './osLimits';
import { DECLINED_REMOVED, STAGE_DROPPED } from './osNewFields';
import { applyFieldSave } from './fieldOSSave';
import { applyInstallmentToOS, finalizeOSSingle, reopenOS, statusChangeEffects } from './osFinanceService';
import { prepareOSSave } from './osSave';

// Campos da 1ª onda (R2): nenhum caminho os descarta, e edições de 2 aparelhos não se perdem. Dados sintéticos.

const AT = '2026-11-02T15:00:00.000Z';
const approval = (id: string): OSApproval => ({
  id, at: AT, kind: 'ORCAMENTO', by: 'Ana', via: 'WHATSAPP', total: 6000,
  items: [{ id: 'os1-s0', description: 'Troca', price: 6000 }],
});
const declined = (id: string): OSDeclinedItem => ({ id, kind: 'part', description: 'Amortecedor', price: 30000, at: AT });

const NEW = {
  stage: { status: 'EM_SERVICO', id: 'AGUARDANDO_PECA', at: AT },
  complaint: 'Barulho na frente',
  diagnosis: { cause: 'Bucha', tests: 'Rodagem', by: 'Zé', at: AT },
  returnOf: { osId: 'os0', osNumber: 3, note: 'voltou' },
  deliveredAt: AT,
  quoteSentAt: AT,
  approvals: [approval('ap1')],
  declinedItems: [declined('d1')],
} satisfies Partial<WorkOrder>;
const KEYS = Object.keys(NEW) as (keyof typeof NEW)[];
const PROTECTED = ['quoteSentAt', 'approvals', 'declinedItems'];

const os = (over: Partial<WorkOrder> = {}): WorkOrder => baseOS({ ...NEW, ...over });
const pick = (o: WorkOrder) => Object.fromEntries(KEYS.map(k => [k, o[k]]));

describe('split/join por papel', () => {
  it.each(['dono', 'recepcao'] as const)('%s: ida e volta mantém tudo', role => {
    const s = splitWorkOrder(os(), role);
    for (const k of KEYS) {
      expect(k in s.main, `main ${k}`).toBe(!PROTECTED.includes(k));
      expect(k in (s.fin?.extra ?? {}), `extra ${k}`).toBe(PROTECTED.includes(k));
    }
    const back = joinWorkOrder(JSON.parse(JSON.stringify(s.main)), JSON.parse(JSON.stringify(s.fin)), s.cost)!;
    expect(pick(back)).toEqual(NEW);
  });
  it('mecânico: recebe etapa, queixa, laudo, retorno e entrega; nunca aprovações, recusados nem valores', () => {
    const s = splitWorkOrder(os(), 'mecanico');
    expect(s.fin).toBeUndefined();
    const back = joinWorkOrder(s.main)!;
    expect(back.stage).toEqual(NEW.stage);
    expect(back.diagnosis).toEqual(NEW.diagnosis);
    for (const k of PROTECTED) expect(k in back).toBe(false);
    expect(JSON.stringify(s)).not.toContain('30000');
  });
  it('limpar com null ou texto vazio mantém a chave', () => {
    const s = splitWorkOrder(os({ stage: null, complaint: '', diagnosis: null, returnOf: null, deliveredAt: null }), 'dono');
    expect(s.main).toMatchObject({ stage: null, complaint: '', diagnosis: null, returnOf: null, deliveredAt: null });
  });
});

describe('2 aparelhos (mergeOSRecord)', () => {
  const merge = (base: WorkOrder, mine: Partial<WorkOrder>, theirs: Partial<WorkOrder>) =>
    mergeOSRecord(base, { ...base, ...mine }, { ...base, ...theirs })!;

  it.each(KEYS)('%s mudado só aqui ou só lá sobrevive à mudança de outro campo', k => {
    const base = baseOS(k === 'deliveredAt' ? { status: 'AGUARDANDO_PAGAMENTO' } : {});
    const change = { [k]: NEW[k] } as Partial<WorkOrder>;
    const other: Partial<WorkOrder> = { publicNotes: 'outra' };
    for (const r of [merge(base, change, other), merge(base, other, change)]) {
      expect(r.value[k]).toEqual(NEW[k]);
      expect(r.value.publicNotes).toBe('outra');
      expect(r.conflicts).toEqual([]);
    }
  });

  it('textos diferentes nos dois lados: vence o local e avisa', () => {
    const r = merge(os(), { complaint: 'A', deliveredAt: '', quoteSentAt: null },
      { complaint: 'B', deliveredAt: '2026-11-03T15:00:00.000Z', quoteSentAt: '2026-11-03T15:00:00.000Z' });
    expect(r.value).toMatchObject({ complaint: 'A', deliveredAt: '', quoteSentAt: null });
    expect(r.conflicts).toEqual(expect.arrayContaining(['queixa', 'entrega', 'envio do orçamento']));
  });

  it('laudo por subcampo; carimbos não geram conflito', () => {
    const base = os();
    const r = merge(base,
      { diagnosis: { ...base.diagnosis, cause: 'Pivô', by: 'Ana', at: '2026-11-03T15:00:00.000Z' } },
      { diagnosis: { ...base.diagnosis, needs: 'Trocar pivô', by: 'Bia', at: '2026-11-04T15:00:00.000Z' } });
    expect(r.value.diagnosis).toMatchObject({ cause: 'Pivô', needs: 'Trocar pivô', tests: 'Rodagem', by: 'Ana' });
    expect(r.conflicts).toEqual([]);
  });

  it('laudo apagado aqui não apaga o subcampo que outro aparelho escreveu', () => {
    const base = os();
    const r = merge(base, { diagnosis: null }, { diagnosis: { ...base.diagnosis, needs: 'Peça X' } });
    // Sobrou texto de outro aparelho: o carimbo atual fica.
    expect(r.value.diagnosis).toEqual({ needs: 'Peça X', by: base.diagnosis?.by, at: base.diagnosis?.at });
  });

  it('retorno: causa e observação da mesma OS de origem fundem', () => {
    const base = os();
    const r = merge(base, { returnOf: { ...base.returnOf!, cause: 'PECA' } }, { returnOf: { ...base.returnOf!, note: 'n2' } });
    expect(r.value.returnOf).toEqual({ osId: 'os0', osNumber: 3, note: 'n2', cause: 'PECA' });
    expect(r.conflicts).toEqual([]);
  });

  it('aprovações e recusados somam por id; remoção local é respeitada', () => {
    const base = os();
    const r = merge(base,
      { approvals: [approval('ap1'), approval('ap2')], declinedItems: [] },
      { approvals: [approval('ap1'), approval('ap3')], declinedItems: [declined('d1'), declined('d2')] });
    expect(r.value.approvals!.map(a => a.id)).toEqual(['ap1', 'ap3', 'ap2']);
    expect(r.value.declinedItems!.map(a => a.id)).toEqual(['d2']);
    expect(r.conflicts).toEqual([]);
  });

  it('etapa acompanha o status que ficou', () => {
    const base = os();
    const mine = { status: 'APROVADO' as const, stage: { status: 'APROVADO' as const, id: 'AGUARDANDO_PECA' as const, at: AT } };
    expect(merge(base, mine, { publicNotes: 'x' }).value).toMatchObject(mine);
    // outro aparelho mudou o status e a etapa; aqui só outro campo
    expect(merge(base, { complaint: 'c' }, mine).value).toMatchObject({ ...mine, complaint: 'c' });
    // status mudou aqui sem etapa nova: a etapa do status antigo sai
    expect(merge(base, { status: 'APROVADO' }, {}).value.stage).toBeNull();
    // etapa marcada lá para o status antigo não sobrevive à mudança de status daqui
    const late = { status: 'EM_SERVICO' as const, id: 'EM_CONFERENCIA' as const, at: AT };
    expect(merge(base, { status: 'APROVADO', stage: null }, { stage: late }).value.stage).toBeNull();
  });

  it('etapa: limpar a do status antigo não apaga a nova; duas etapas diferentes avisam', () => {
    const base = os();
    const theirs = { status: 'APROVADO' as const, stage: { status: 'APROVADO' as const, id: 'AGUARDANDO_PECA' as const, at: AT } };
    expect(merge(base, { stage: null }, theirs).value.stage).toEqual(theirs.stage);
    const a = { status: 'EM_SERVICO' as const, id: 'EM_EXECUCAO' as const, at: AT };
    const b = { status: 'EM_SERVICO' as const, id: 'EM_CONFERENCIA' as const, at: AT };
    const r = merge(base, { stage: a }, { stage: b });
    expect(r.value.stage).toEqual(a);
    expect(r.conflicts).toContain('etapa');
  });

  it('chave ausente na edição não apaga nada', () => {
    const current = os();
    const r = mergeOSEdit({ opened: current, edited: baseOS(), current, drafts: undefined });
    expect(r.ok && pick(r.base)).toEqual(NEW);
  });
});

describe('item recusado em um aparelho não volta pela lista do outro', () => {
  const base = baseOS();
  const refused: Partial<WorkOrder> = {
    services: [], total: 4000, declinedItems: [{ ...declined('os1-s0'), kind: 'service', price: 6000 }],
  };
  const edited: Partial<WorkOrder> = { services: [{ id: 'os1-s0', description: 'Troca completa', price: 7000 }], total: 11000 };
  it.each([['recusou aqui', refused, edited], ['recusou lá', edited, refused]] as const)('%s', (_n, mine, theirs) => {
    const r = mergeOSRecord(base, { ...base, ...mine }, { ...base, ...theirs })!;
    expect(r.value.services).toEqual([]);
    expect(r.value.parts).toHaveLength(1);
    expect(r.value.total).toBe(4000);
    expect(r.value.declinedItems!.map(d => d.id)).toEqual(['os1-s0']);
    expect(r.conflicts).toContain(DECLINED_REMOVED);
    expect(conflictsMessage(r.conflicts)).toContain(DECLINED_REMOVED_MESSAGE);
  });
  it('etapa descartada tem mensagem própria', () => {
    const r = mergeOSRecord(base, { ...base, stage: { status: 'EM_SERVICO', id: 'EM_CONFERENCIA', at: AT } }, base)!;
    expect(r.conflicts).toEqual([]);
    const late = mergeOSEdit({
      opened: base, edited: { ...base, stage: { status: 'EM_SERVICO', id: 'EM_CONFERENCIA', at: AT } },
      current: { ...base, status: 'APROVADO' }, drafts: undefined,
    });
    expect(late.ok && late.conflicts).toEqual([STAGE_DROPPED]);
    expect(conflictsMessage([STAGE_DROPPED])).toBe(STAGE_DROPPED_MESSAGE);
  });
});

describe('split/join: main vence', () => {
  it('cópia velha em fin.extra (PC antigo) não sobrepõe a de main', () => {
    const s = splitWorkOrder(os({ complaint: 'nova' }));
    s.fin!.extra = { ...s.fin!.extra, complaint: 'velha', stage: null };
    const back = joinWorkOrder(s.main, s.fin, s.cost)!;
    expect(back.complaint).toBe('nova');
    expect(back.stage).toEqual(NEW.stage);
  });
});

describe('permissões (classify)', () => {
  const before = os();
  it('mecânico grava etapa, queixa e laudo; não grava retorno, entrega nem aprovação', () => {
    for (const after of [{ ...before, stage: null }, { ...before, complaint: 'x' }, { ...before, diagnosis: { cause: 'y' } }]) {
      expect(classify('mecanico', 'workOrders', before, after)).toBe('ok');
    }
    for (const after of [{ ...before, returnOf: null }, { ...before, deliveredAt: '' }, { ...before, approvals: [] }, { ...before, quoteSentAt: null }]) {
      expect(classify('mecanico', 'workOrders', before, after)).toBe('denied');
      expect(classify('recepcao', 'workOrders', before, after)).toBe('ok');
    }
  });
});

describe('visão de campo (applyFieldSave)', () => {
  const current = os();
  const opened = { complaint: current.complaint, diagnosis: current.diagnosis };
  it('não mexeu: mantém o que outro aparelho gravou depois de a janela abrir', () => {
    const later = os({ complaint: 'nova', diagnosis: { cause: 'nova' } });
    expect(pick(applyFieldSave(later, { opened: { ...opened, mileage: later.mileage }, mileage: later.mileage, texts: opened }).os)).toEqual(pick(later));
    expect(pick(applyFieldSave(later, { opened: later, mileage: 1 }).os)).toEqual(pick(later));
  });
  it('avisa o que outro aparelho também mudou', () => {
    const r = applyFieldSave(os({ complaint: 'deles' }), { mileage: 1, opened: { ...opened, mileage: 1 }, texts: { ...opened, complaint: 'minha' } });
    expect(r.os.complaint).toBe('minha');
    expect(r.conflicts).toEqual(['queixa']);
  });
  it('limite de tamanho: aceita no limite, recusa acima sem cortar', () => {
    const save = (edited: Partial<WorkOrder>) => applyFieldSave(current, { mileage: 1, opened: { ...opened, mileage: 1 }, texts: { ...opened, ...edited } });
    expect(save({ complaint: 'ç'.repeat(COMPLAINT_MAX_CHARS) }).error).toBeUndefined();
    const over = save({ complaint: 'ç'.repeat(COMPLAINT_MAX_CHARS + 1) });
    expect(over.error).toContain('queixa');
    expect(over.os).toBe(current);
    // {"cause": "..."} como o Postgres mede: 13 bytes além do texto
    expect(jsonbBytes({ cause: '' })).toBe(13);
    expect(jsonbBytes({ a: '', b: null })).toBe('{"a": "", "b": null}'.length);
    const only = (cause: string) => applyFieldSave(baseOS(), { mileage: 1, opened: { mileage: 1 }, texts: { diagnosis: { cause } } });
    expect(only('x'.repeat(DIAGNOSIS_MAX_BYTES - 13)).error).toBeUndefined();
    expect(only('x'.repeat(DIAGNOSIS_MAX_BYTES - 12)).error).toContain('laudo');
    const stage = (id: string) => fieldLimitError(baseOS(), baseOS({ stage: { ...NEW.stage, id: id as 'EM_EXECUCAO' } }));
    const base = jsonbBytes({ ...NEW.stage, id: '' });
    expect(stage('x'.repeat(STAGE_MAX_BYTES - base))).toBeNull();
    expect(stage('x'.repeat(STAGE_MAX_BYTES - base + 1))).not.toBeNull();
  });
  it('mexeu: grava só queixa e laudo', () => {
    const out = applyFieldSave(current, { mileage: 1, opened: { ...opened, mileage: 1 }, texts: { complaint: '', diagnosis: { ...current.diagnosis, needs: 'n' } } }).os;
    expect(out.complaint).toBe('');
    expect(out.diagnosis).toMatchObject({ cause: 'Bucha', needs: 'n' });
    expect(out.approvals).toBe(current.approvals);
  });
});

describe('salvar, finalizar, parcelar e reabrir locais não descartam os campos', () => {
  it('janela da OS (updateWorkOrderData + merge + prepareOSSave)', () => {
    const cur = os();
    const edited = updateWorkOrderData(cur, 7, 'Gol', 'Ana', '1', 2000, cur.parts, cur.services);
    const m = mergeOSEdit({ opened: cur, edited, current: cur, drafts: [] });
    if (!m.ok) throw new Error('excluída');
    const saved = prepareOSSave({ base: m.base, previous: cur, drafts: m.drafts, ledger: [], machine: 'PC' });
    expect(saved.ok && pick(saved.os)).toEqual(NEW);
  });
  it('finalizar, parcelar e reabrir', () => {
    const config = { totalAmount: 10000, installments: 2, installmentAmount: 5000, lastInstallmentAmount: 5000, firstPaymentDate: '2026-12-01', groupId: 'g', description: 'p' };
    for (const out of [finalizeOSSingle(os()).os, applyInstallmentToOS(os(), config, 'e1'), reopenOS(os(), 'APROVADO')]) {
      expect(pick(out)).toEqual({ ...NEW, stage: null, ...(out.status === 'APROVADO' ? { deliveredAt: null } : {}) });
    }
    expect(pick(reopenOS(os()))).toEqual({ ...NEW, deliveredAt: null }); // mesmo status da etapa: ela fica; entrega sai
  });
  it('toda mudança de status limpa a etapa antiga, sem inventar a chave', () => {
    const moved = statusChangeEffects(os(), 'APROVADO');
    expect(moved).toMatchObject({ kind: 'update', updates: { status: 'APROVADO', stage: null } });
    expect(statusChangeEffects(baseOS(), 'APROVADO')).toEqual({ kind: 'update', updates: { status: 'APROVADO' } });
    expect('stage' in finalizeOSSingle(baseOS()).os).toBe(false);
  });
});

describe('money no servidor', () => {
  const run = async (kind: string, payload: Record<string, unknown> = {}, who = RECEP, over: Partial<WorkOrder> = {}) => {
    const m = makeMoney();
    m.store.seedOS(os(over));
    const r = await handleMoneyOp(m.deps, {
      authorization: auth(who), body: { opId: OP(1), kind, today: '2026-11-12', osId: 'os1', payload, known: { 'work_orders:os1': 1 } },
    });
    const row = (t: 'work_orders' | 'work_order_finance') => m.store.get(t, 'os1')?.data as Record<string, unknown>;
    return { status: r.status, back: joinWorkOrder(row('work_orders') as never, row('work_order_finance') as never)! };
  };

  it('finalizar, parcelar e mudar status preservam os campos', async () => {
    const cases: [string, Record<string, unknown>][] = [
      ['os.finalizeSingle', {}],
      ['os.installment', { config: { installments: 2, firstPaymentDate: '2026-12-01' } }],
      ['os.status', { newStatus: 'APROVADO' }],
    ];
    for (const [kind, payload] of cases) {
      const r = await run(kind, payload);
      expect(r.status, kind).toBe(200);
      expect(pick(r.back), kind).toEqual({ ...NEW, stage: null, ...(kind === 'os.status' ? { deliveredAt: null } : {}) });
    }
  });

  it('reabrir (os.status) e restaurar do arquivo (os.restore) não ressuscitam a etapa', async () => {
    const stale = { status: 'EM_SERVICO' as const, id: 'AGUARDANDO_PECA' as const, at: AT };
    const ready = { status: 'AGUARDANDO_PAGAMENTO' as const, id: 'PRONTO_ENTREGA' as const, at: AT };
    const cases: [string, Record<string, unknown>, Partial<WorkOrder>][] = [
      ['reabrir finalizada', { target: 'EM_SERVICO' }, { status: 'FINALIZADO', financialId: 'f1', stage: ready }],
      ['restaurar do arquivo', { target: 'APROVADO' }, { status: 'ARQUIVADO', financialId: 'f1', stage: stale }],
    ];
    for (const [name, payload, over] of cases) {
      const r = await run('os.restore', payload, RECEP, over);
      expect(r.status, name).toBe(200);
      expect(r.back.stage, name).toBeNull();
    }
  });

  it('os.save de um app que não edita os campos preserva; editar grava', async () => {
    const opened = os();
    const same = await run('os.save', { opened, base: { ...opened, publicNotes: 'x' } }, OWNER);
    expect(same.status).toBe(200);
    expect(pick(same.back)).toEqual(NEW);
    const edit = await run('os.save', { opened, base: { ...opened, complaint: '', approvals: [approval('ap1'), approval('ap2')] } }, OWNER);
    expect(edit.back.complaint).toBe('');
    expect(edit.back.approvals).toHaveLength(2);
  });

  it('forma inválida é recusada; o que o SQL aceita passa', async () => {
    const opened = os();
    for (const bad of [
      { complaint: 3 }, { diagnosis: { cause: 1 } }, { approvals: 'x' }, { declinedItems: [{ ...declined('d'), cost: 1 }] },
      { declinedItems: [{ ...declined('d'), price: 1.5 }] }, { approvals: [{ ...approval('a'), total: 2 ** 60 }] },
      { approvals: [{ ...approval('a'), items: [{ id: 'i', description: 'x', price: 1, cost: 1 }] }] },
      { approvals: [{ ...approval('a'), items: [{ id: 'i', description: 'x', price: '1' }] }] },
      { returnOf: { osId: 'os0', osNumber: 1.5 } },
    ]) {
      expect((await run('os.save', { opened, base: { ...opened, ...bad } })).status).toBe(400);
    }
    expect((await run('os.save', { opened, base: { ...opened, stage: '', diagnosis: { cause: null } } })).status).toBe(200);
    // `opened` (só comparação) não passa pela conferência de valores.
    const odd = { ...opened, returnOf: { osId: 'os0', osNumber: 1.5 } };
    expect((await run('os.save', { opened: odd, base: opened })).status).toBe(200);
  });
});

describe('cópias antigas (v5)', () => {
  it('abrem e migram para a v6 sem mudar os dados', () => {
    const v5 = fixture(5);
    const r = migrate(v5);
    expect(r.from).toBe(5);
    expect(r.db.meta?.schemaVersion).toBe(6);
    expect(r.db.workOrders).toEqual(v5.workOrders);
  });
});

describe('entrega e volta para a oficina (fusão)', () => {
  const open: WorkOrder = { ...baseOS(), status: 'AGUARDANDO_PAGAMENTO' };
  const delivered: WorkOrder = { ...open, deliveredAt: AT };

  it('outro aparelho marcou a entrega e o status que fica é de oficina: entrega sai', () => {
    const r = mergeOSEdit({ drafts: undefined, opened: open, edited: { ...open, status: 'EM_SERVICO' }, current: delivered, finalStatus: 'EM_SERVICO' });
    expect(r.ok && r.base.deliveredAt).toBeNull();
  });
  it('marquei a entrega e o servidor já voltou para a oficina: entrega não entra', () => {
    const r = mergeOSEdit({ drafts: undefined, opened: open, edited: delivered, current: { ...open, status: 'EM_SERVICO' } });
    expect(r.ok && r.base.deliveredAt).toBeFalsy();
  });
  it('status de cobrança mantém a entrega; sem a chave, não inventa', () => {
    const kept = mergeOSEdit({ drafts: undefined, opened: open, edited: delivered, current: open });
    expect(kept.ok && kept.base.deliveredAt).toBe(AT);
    const none = mergeOSEdit({ drafts: undefined, opened: open, edited: open, current: { ...open, status: 'EM_SERVICO' } });
    expect(none.ok && 'deliveredAt' in none.base).toBe(false);
  });
});
