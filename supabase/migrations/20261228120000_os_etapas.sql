-- 1ª onda, rodada R1 (docs/PLANO-ONDA1.md): histórico de etapas da OS e proteção dos campos novos.
-- Compatível com o app 0.3.0, que não conhece `stage`, `complaint`, `diagnosis`, `returnOf` nem `deliveredAt`.
-- Idempotente: pode ser aplicada de novo sem erro.

-- ============================================================================
-- 1. Histórico (somente acréscimo; fora do motor de sync, do Realtime e da cópia diária)
-- ============================================================================
create table if not exists public.os_stage_events (
  id bigint generated always as identity primary key,
  workshop_id uuid not null references public.workshops (id) on delete cascade,
  os_id text not null,
  at timestamptz not null default clock_timestamp(),   -- hora do servidor
  user_id uuid,
  device_id uuid,                                      -- só a função `money` informa o aparelho
  from_status text,
  from_stage text,
  to_status text,
  to_stage text,
  client_at text                                       -- `stage.at` gravado pelo aparelho, quando a etapa veio junto
);
create index if not exists os_stage_events_os_idx on public.os_stage_events (workshop_id, os_id, at);

alter table public.os_stage_events enable row level security;
drop policy if exists os_stage_events_sel on public.os_stage_events;
create policy os_stage_events_sel on public.os_stage_events for select to authenticated
  using (app.role_in(workshop_id) is not null);

-- Ninguém grava direto: só o gatilho (security definer).
revoke all on public.os_stage_events from public, anon, authenticated, service_role;
revoke all on sequence public.os_stage_events_id_seq from public, anon, authenticated, service_role;
grant select on public.os_stage_events to authenticated, service_role;

create or replace function app.log_os_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fs text;
  fg text;
  ts text := new.data ->> 'status';
  tg text;
  cat text;
begin
  if current_setting('app.importing', true) = 'on' then
    return null;
  end if;
  -- A etapa só vale se `stage.status` é o status da OS: etapa velha de outro status não entra no histórico.
  if new.data -> 'stage' ->> 'status' = ts then
    tg := new.data -> 'stage' ->> 'id';
  end if;
  if tg_op = 'UPDATE' then
    fs := old.data ->> 'status';
    if old.data -> 'stage' ->> 'status' = fs then
      fg := old.data -> 'stage' ->> 'id';
    end if;
    if fs is not distinct from ts and fg is not distinct from tg then
      return null;
    end if;
  end if;
  -- Hora do aparelho só quando a etapa vale para o status e veio nesta gravação.
  if tg is not null and (tg_op = 'INSERT' or old.data -> 'stage' is distinct from new.data -> 'stage') then
    cat := new.data -> 'stage' ->> 'at';
  end if;
  insert into public.os_stage_events
    (workshop_id, os_id, user_id, device_id, from_status, from_stage, to_status, to_stage, client_at)
  values (
    new.workshop_id, new.id,
    coalesce(auth.uid(), nullif(current_setting('app.acting_user', true), '')::uuid),
    nullif(current_setting('app.acting_device', true), '')::uuid,
    fs, fg, ts, tg, cat);
  return null;
end $$;
revoke all on function app.log_os_stage() from public, anon, authenticated, service_role;

drop trigger if exists z_stage_events on public.work_orders;
create trigger z_stage_events after insert or update on public.work_orders
  for each row execute function app.log_os_stage();

-- ============================================================================
-- 2. a0_keep: quem não conhece os campos novos não os apaga (vale também para a função `money`)
-- ============================================================================
-- Limpar um campo é gravar '' ou null: a chave continua presente e o valor novo vale.
-- Exceção: se o status mudou, a etapa antiga não é copiada (grava null). Senão ela voltaria a valer quando a OS
-- retornasse ao status em que foi marcada.
create or replace function app.keep_os_fields() returns trigger
language plpgsql set search_path = '' as $$
declare k text;
begin
  if current_setting('app.importing', true) = 'on' then
    return new;
  end if;
  foreach k in array array['stage', 'complaint', 'diagnosis', 'returnOf', 'deliveredAt'] loop
    if old.data ? k and not (new.data ? k) then
      new.data := new.data || jsonb_build_object(k,
        case when k = 'stage' and old.data ->> 'status' is distinct from new.data ->> 'status'
             then 'null'::jsonb else old.data -> k end);
    end if;
  end loop;
  return new;
end $$;
revoke all on function app.keep_os_fields() from public, anon, authenticated, service_role;

-- O nome ordena antes de a_guard (gatilhos BEFORE rodam em ordem alfabética).
drop trigger if exists a0_keep on public.work_orders;
create trigger a0_keep before update on public.work_orders
  for each row execute function app.keep_os_fields();

-- ============================================================================
-- 3. Guarda da OS: Mecânico também grava stage, complaint e diagnosis
-- ============================================================================
-- Aceita null, '' ou objeto só de textos, até `max_bytes`.
create or replace function app.text_object_ok(v jsonb, max_bytes int) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when v is null or v in ('null'::jsonb, '""'::jsonb) then true
    when jsonb_typeof(v) = 'object' then
      octet_length(v::text) <= max_bytes
      and not exists (select 1 from jsonb_each(v) e where jsonb_typeof(e.value) not in ('string', 'null'))
    else false
  end
$$;
revoke all on function app.text_object_ok(jsonb, int) from public, anon;
grant execute on function app.text_object_ok(jsonb, int) to authenticated, service_role;

-- Corpo igual ao de 20261111120000_nuvem_inicial.sql, com as três chaves novas do Mecânico.
create or replace function app.guard_work_orders() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text;
  os_ text;
  ns text;
  mec constant text[] := array['status', 'checklist', 'photos', 'mileage', 'stage', 'complaint', 'diagnosis'];
begin
  if app.bypass() then return new; end if;
  if tg_op = 'INSERT' then
    if new.deleted_at is not null then
      raise exception 'money_op_required' using errcode = '42501';
    end if;
    -- OS nasce em ORCAMENTO, APROVADO, EM_SERVICO ou AGUARDANDO_PAGAMENTO; FINALIZADO/ARQUIVADO só pelo servidor.
    ns := new.data ->> 'status';
    if ns in ('FINALIZADO', 'ARQUIVADO') then
      raise exception 'money_op_required' using errcode = '42501';
    end if;
    if ns is null or ns not in ('ORCAMENTO', 'APROVADO', 'EM_SERVICO', 'AGUARDANDO_PAGAMENTO') then
      raise exception 'status_invalido' using errcode = '22023';
    end if;
    return new;
  end if;
  r := app.role_in(old.workshop_id);
  if new.deleted_at is distinct from old.deleted_at then
    raise exception 'money_op_required' using errcode = '42501';
  end if;
  if r = 'mecanico' and (old.data - mec) is distinct from (new.data - mec) then
    raise exception 'mecanico_campo_proibido' using errcode = '42501';
  end if;
  if r = 'mecanico' then
    -- tipos das chaves liberadas ao Mecânico
    if new.data ->> 'status' is null
       or new.data ->> 'status' not in ('ORCAMENTO', 'APROVADO', 'EM_SERVICO', 'AGUARDANDO_PAGAMENTO', 'FINALIZADO', 'ARQUIVADO')
       or coalesce(jsonb_typeof(new.data -> 'mileage'), 'null') not in ('number', 'null')
       or coalesce(jsonb_typeof(new.data -> 'photos'), 'null') not in ('array', 'null')
       or coalesce(jsonb_typeof(new.data -> 'checklist'), 'null') not in ('object', 'null') then -- ChecklistSchema (src/types.ts) é objeto
      raise exception 'mecanico_campo_invalido' using errcode = '22023';
    end if;
    -- Só confere o que mudou: texto longo gravado pelo Dono não pode travar o Mecânico de mover a OS.
    if (old.data -> 'stage' is distinct from new.data -> 'stage'
          and not app.text_object_ok(new.data -> 'stage', 300))
       or (old.data -> 'diagnosis' is distinct from new.data -> 'diagnosis'
          and not app.text_object_ok(new.data -> 'diagnosis', 16000))
       or (old.data -> 'complaint' is distinct from new.data -> 'complaint'
          and (coalesce(jsonb_typeof(new.data -> 'complaint'), 'null') not in ('string', 'null')
               or coalesce(char_length(new.data ->> 'complaint'), 0) > 4000)) then
      raise exception 'mecanico_campo_invalido' using errcode = '22023';
    end if;
  end if;
  os_ := old.data ->> 'status';
  ns := new.data ->> 'status';
  if os_ is distinct from ns then
    -- Espelho de statusChangeEffects: dinheiro só pela função do servidor.
    if ns = 'FINALIZADO' or (os_ = 'FINALIZADO' and ns is distinct from 'ARQUIVADO') then
      raise exception 'money_op_required' using errcode = '42501';
    end if;
    if os_ = 'ARQUIVADO' then
      raise exception 'money_op_required' using errcode = '42501';
    end if;
    if os_ = 'AGUARDANDO_PAGAMENTO' and app.os_has_receipt(old.workshop_id, old.id) then
      raise exception 'money_op_required' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
