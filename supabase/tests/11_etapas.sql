select no_plan();

-- Acesso ao histórico: `ev` conta como quem chama (RLS vale).
create function pg_temp.ev(os text) returns bigint language sql as $f$
  select count(*) from public.os_stage_events where workshop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and os_id = os
$f$;
create function pg_temp.d(os text) returns jsonb language sql as $f$
  select data from public.work_orders where workshop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and id = os
$f$;
grant execute on function pg_temp.ev(text), pg_temp.d(text) to public;

select is(pg_temp.ev('os1'), 1::bigint, 'criação da OS gera um evento');

-- ===== Mecânico: só o permitido =====
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select lives_ok($$update public.work_orders set data = data || '{"stage":{"status":"APROVADO","id":"AGUARDANDO_PECA","at":"2026-12-28T10:00:00Z"},"complaint":"barulho na frente","diagnosis":{"cause":"bucha","tests":"rodagem","needs":"bucha nova","by":"Zé","at":"2026-12-28"}}' where id = 'os1'$$,
  'mecânico grava stage, complaint e diagnosis');
select is(pg_temp.d('os1') -> 'stage' ->> 'id', 'AGUARDANDO_PECA', 'etapa gravada');
select is(pg_temp.ev('os1'), 2::bigint, 'mudança só de etapa gera evento');
select is((select array[from_status, from_stage, to_status, to_stage, client_at, user_id::text] from public.os_stage_events where os_id = 'os1' order by id desc limit 1),
  array['APROVADO', null, 'APROVADO', 'AGUARDANDO_PECA', '2026-12-28T10:00:00Z', '00000000-0000-0000-0000-0000000000f1'],
  'evento com de/para, hora do aparelho e usuário');
select lives_ok($$update public.work_orders set data = data || '{"mileage":120}' where id = 'os1'$$, 'mecânico grava km');
select is(pg_temp.ev('os1'), 2::bigint, 'mudança sem status nem etapa não gera evento');
select throws_ok($$update public.work_orders set data = data || '{"returnOf":{"osId":"os2","osNumber":2}}' where id = 'os1'$$,
  '42501', 'mecanico_campo_proibido', 'mecânico não grava returnOf');
select throws_ok($$update public.work_orders set data = data || '{"deliveredAt":"2026-12-28"}' where id = 'os1'$$,
  '42501', 'mecanico_campo_proibido', 'mecânico não grava deliveredAt');
select throws_ok($$update public.work_orders set data = data || '{"stage":"x"}' where id = 'os1'$$,
  '22023', 'mecanico_campo_invalido', 'stage precisa ser objeto');
select throws_ok($$update public.work_orders set data = data || '{"stage":{"status":"APROVADO","id":1}}' where id = 'os1'$$,
  '22023', 'mecanico_campo_invalido', 'stage só com textos');
select throws_ok(format($$update public.work_orders set data = data || %L::jsonb where id = 'os1'$$,
  jsonb_build_object('stage', jsonb_build_object('id', repeat('a', 300)))),
  '22023', 'mecanico_campo_invalido', 'stage grande demais');
select throws_ok($$update public.work_orders set data = data || '{"complaint":5}' where id = 'os1'$$,
  '22023', 'mecanico_campo_invalido', 'complaint precisa ser texto');
select throws_ok(format($$update public.work_orders set data = data || %L::jsonb where id = 'os1'$$,
  jsonb_build_object('complaint', repeat('a', 4001))),
  '22023', 'mecanico_campo_invalido', 'complaint grande demais');
select throws_ok($$update public.work_orders set data = data || '{"diagnosis":["a"]}' where id = 'os1'$$,
  '22023', 'mecanico_campo_invalido', 'diagnosis precisa ser objeto');
select throws_ok(format($$update public.work_orders set data = data || %L::jsonb where id = 'os1'$$,
  jsonb_build_object('diagnosis', jsonb_build_object('cause', repeat('a', 16000)))),
  '22023', 'mecanico_campo_invalido', 'diagnosis grande demais');

-- ===== Gravação sem as chaves as preserva (PC 0.3.0) =====
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select lives_ok($$update public.work_orders set data = data || '{"returnOf":{"osId":"os2","osNumber":2},"deliveredAt":"2026-12-28"}' where id = 'os1'$$,
  'recepção grava returnOf e deliveredAt');
select lives_ok($$update public.work_orders set data = '{"status":"EM_SERVICO","clientName":"Joao","parts":[{"d":"filtro"}],"mileage":120,"checklist":{"categories":[],"notes":""},"photos":[]}' where id = 'os1'$$,
  'recepção regrava a OS sem as chaves novas');
select ok(pg_temp.d('os1') ?& array['stage', 'complaint', 'diagnosis', 'returnOf', 'deliveredAt'], 'as cinco chaves foram preservadas');
select is(pg_temp.d('os1') ->> 'complaint', 'barulho na frente', 'valor preservado');
select is((select array[from_status, from_stage, to_status, to_stage, client_at] from public.os_stage_events where os_id = 'os1' order by id desc limit 1),
  array['APROVADO', 'AGUARDANDO_PECA', 'EM_SERVICO', null, null],
  'mudança de status gera evento; etapa velha e hora antiga não passam para o status novo');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select lives_ok($$update public.work_orders set data = data - '{stage,complaint,diagnosis,returnOf,deliveredAt}'::text[] || '{"mileage":130}' where id = 'os1'$$,
  'mecânico sem as chaves: preservadas antes do guarda');
select ok(pg_temp.d('os1') ?& array['stage', 'complaint', 'diagnosis', 'returnOf', 'deliveredAt'], 'continuam lá');

-- ===== Limpar com '' ou null =====
select lives_ok($$update public.work_orders set data = data || '{"stage":null,"complaint":"","diagnosis":null}' where id = 'os1'$$,
  'mecânico limpa com null e texto vazio');
select is(pg_temp.d('os1') -> 'stage', 'null'::jsonb, 'stage limpo');
select is(pg_temp.d('os1') ->> 'complaint', '', 'complaint limpo');
select is(pg_temp.d('os1') -> 'diagnosis', 'null'::jsonb, 'diagnosis limpo');
select lives_ok($$update public.work_orders set data = data || '{"stage":"","diagnosis":""}' where id = 'os1'$$,
  'limpar com texto vazio também vale para os objetos');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select lives_ok($$update public.work_orders set data = data || '{"returnOf":null,"deliveredAt":""}' where id = 'os1'$$,
  'recepção limpa returnOf e deliveredAt');
select is(array[pg_temp.d('os1') ->> 'returnOf', pg_temp.d('os1') ->> 'deliveredAt'], array[null, ''], 'limpos');

-- Texto longo do Dono não trava o Mecânico em outros campos.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select lives_ok(format($$update public.work_orders set data = data || %L::jsonb where id = 'os1'$$,
  jsonb_build_object('complaint', repeat('a', 5000))), 'dono grava queixa longa');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select lives_ok($$update public.work_orders set data = data || '{"mileage":140}' where id = 'os1'$$,
  'mecânico segue gravando km com queixa longa intacta');

-- ===== Função money (service role): preserva e registra quem agiu =====
select pg_temp.as_service();
select set_config('app.acting_user', '00000000-0000-0000-0000-0000000000e1', true);
select set_config('app.acting_device', '00000000-0000-0000-0000-00000000de11', true);
select lives_ok($$update public.work_orders set data = '{"status":"FINALIZADO","clientName":"Joao"}' where id = 'os1'$$,
  'service regrava sem as chaves');
select ok(pg_temp.d('os1') ?& array['stage', 'complaint', 'diagnosis', 'returnOf', 'deliveredAt'], 'service também preserva');
select is((select array[to_status, user_id::text, device_id::text] from public.os_stage_events where os_id = 'os1' order by id desc limit 1),
  array['FINALIZADO', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000de11'],
  'evento usa app.acting_user e app.acting_device');

-- ===== Importação: não preserva nem registra =====
select pg_temp.as_admin();
select set_config('app.importing', 'on', true);
select lives_ok($$update public.work_orders set data = '{"status":"APROVADO"}' where id = 'os1'$$, 'importação regrava');
select lives_ok($$insert into public.work_orders (workshop_id, id, data) values ('aaaaaaaa-0000-0000-0000-000000000001', 'osI', '{"status":"ORCAMENTO"}')$$,
  'importação insere');
select set_config('app.importing', 'off', true);
select is(pg_temp.d('os1'), '{"status":"APROVADO"}'::jsonb, 'importação não copia as chaves antigas');
select is((select to_status from public.os_stage_events where os_id = 'os1' order by id desc limit 1), 'FINALIZADO', 'importação não gera evento');
select is(pg_temp.ev('osI'), 0::bigint, 'OS importada sem evento');

-- ===== Leitura =====
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select ok(pg_temp.ev('os1') > 0, 'mecânico ativo lê o histórico');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select ok(pg_temp.ev('os1') > 0, 'recepção lê o histórico');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
select is(pg_temp.ev('os1'), 0::bigint, 'outra oficina não lê');
select ok(exists (select 1 from public.os_stage_events where os_id = 'osB'), 'a outra oficina lê o próprio');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is(pg_temp.ev('os1'), 0::bigint, 'membro desativado não lê');
select pg_temp.as_anon();
select throws_ok($$select 1 from public.os_stage_events$$, '42501', null, 'anon não lê');

-- ===== Ninguém grava direto =====
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$insert into public.os_stage_events (workshop_id, os_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'os1')$$,
  '42501', null, 'dono não insere');
select throws_ok($$update public.os_stage_events set to_status = 'X'$$, '42501', null, 'dono não altera');
select throws_ok($$delete from public.os_stage_events$$, '42501', null, 'dono não apaga');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select throws_ok($$insert into public.os_stage_events (workshop_id, os_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'os1')$$,
  '42501', null, 'mecânico não insere');
select pg_temp.as_service();
select throws_ok($$insert into public.os_stage_events (workshop_id, os_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'os1')$$,
  '42501', null, 'service role não insere');

-- ===== Ida e volta de status sem as chaves: a etapa antiga não revive =====
select pg_temp.as_admin();
insert into public.work_orders (workshop_id, id, data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'osV', '{"status":"APROVADO","stage":{"status":"APROVADO","id":"AGUARDANDO_PECA","at":"t1"},"complaint":"q"}');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
update public.work_orders set data = '{"status":"EM_SERVICO"}' where id = 'osV';
select is(pg_temp.d('osV') -> 'stage', 'null'::jsonb, 'status mudou sem a chave: stage vira null');
select is(pg_temp.d('osV') ->> 'complaint', 'q', 'os demais campos seguem preservados');
update public.work_orders set data = '{"status":"APROVADO"}' where id = 'osV';
select is(pg_temp.d('osV') -> 'stage', 'null'::jsonb, 'de volta ao status antigo: continua null');
select is((select array[from_stage, to_stage, client_at] from public.os_stage_events where os_id = 'osV' order by id desc limit 1),
  array[null, null, null]::text[], 'evento da volta sem etapa nem hora');
-- stage enviada para outro status: não vale, então sem client_at
update public.work_orders set data = '{"status":"EM_SERVICO","stage":{"status":"APROVADO","id":"AGUARDANDO_PECA","at":"t2"}}' where id = 'osV';
select is((select client_at from public.os_stage_events where os_id = 'osV' order by id desc limit 1), null,
  'client_at só quando a etapa vale para o status');

-- ===== sync_push (PC 0.3.0, sem as chaves novas) =====
select pg_temp.as_admin();
insert into public.work_orders (workshop_id, id, data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'osS', '{"status":"APROVADO","stage":{"status":"APROVADO","id":"AGUARDANDO_PECA","at":"t1"},"complaint":"q","diagnosis":{"cause":"c"},"returnOf":{"osId":"os2"},"deliveredAt":"2026-12-28"}');
create function pg_temp.push(os text, payload jsonb) returns text language sql as $f$
  select public.sync_push('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object('key', 'k', 'rows',
    jsonb_build_array(jsonb_build_object('table', 'work_orders', 'id', os, 'data', payload, 'version',
      (select version from public.work_orders where workshop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and id = os)))))) #>> '{0,status}'
$f$;
grant execute on function pg_temp.push(text, jsonb) to public;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select is(pg_temp.push('osS', '{"status":"APROVADO","clientName":"Novo"}'), 'ok', 'push da recepção');
select is(pg_temp.d('osS') - '{status,clientName}'::text[],
  '{"stage":{"status":"APROVADO","id":"AGUARDANDO_PECA","at":"t1"},"complaint":"q","diagnosis":{"cause":"c"},"returnOf":{"osId":"os2"},"deliveredAt":"2026-12-28"}'::jsonb,
  'push da recepção preserva os cinco campos');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.push('osS', '{"status":"EM_SERVICO","clientName":"Novo","mileage":5}'), 'ok', 'push do mecânico com mudança de status');
select is(pg_temp.d('osS') - '{status,clientName,mileage}'::text[],
  '{"stage":null,"complaint":"q","diagnosis":{"cause":"c"},"returnOf":{"osId":"os2"},"deliveredAt":"2026-12-28"}'::jsonb,
  'push do mecânico preserva os campos e zera a etapa');
select is((select array[from_status, to_status, user_id::text] from public.os_stage_events where os_id = 'osS' order by id desc limit 1),
  array['APROVADO', 'EM_SERVICO', '00000000-0000-0000-0000-0000000000f1'], 'push gera evento com o usuário');

-- ===== apply_money_op: finalizar e excluir =====
create function pg_temp.money(os text, kind text, payload jsonb, del boolean) returns text language sql as $f$
  select public.apply_money_op(gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', null, kind,
    jsonb_build_array(jsonb_build_object('table', 'work_orders', 'id', os, 'version',
      (select version from public.work_orders where workshop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and id = os))),
    jsonb_build_array(jsonb_build_object('table', 'work_orders', 'id', os, 'data', payload, 'deleted', del))) ->> 'status'
$f$;
grant execute on function pg_temp.money(text, text, jsonb, boolean) to public;
select pg_temp.as_admin();
update public.work_orders set data = data || '{"stage":{"status":"EM_SERVICO","id":"EM_CONFERENCIA","at":"t3"}}' where id = 'osS';
select pg_temp.as_service();
select is(pg_temp.money('osS', 'os.finalize', '{"status":"FINALIZADO"}', false), 'ok', 'money finaliza');
select is(pg_temp.d('osS'),
  '{"status":"FINALIZADO","stage":null,"complaint":"q","diagnosis":{"cause":"c"},"returnOf":{"osId":"os2"},"deliveredAt":"2026-12-28"}'::jsonb,
  'finalizar preserva os campos e zera a etapa');
select is((select array[from_status, from_stage, to_status, to_stage, user_id::text] from public.os_stage_events where os_id = 'osS' order by id desc limit 1),
  array['EM_SERVICO', 'EM_CONFERENCIA', 'FINALIZADO', null, '00000000-0000-0000-0000-0000000000e1'], 'evento da finalização');
select pg_temp.as_admin();
create temp table antes on commit drop as select pg_temp.ev('osV') as n, pg_temp.d('osV') as d;
grant select on antes to public;
select pg_temp.as_service();
select is(pg_temp.money('osV', 'os.delete', '{"status":"EM_SERVICO"}', true), 'ok', 'money exclui');
select ok((select deleted_at is not null from public.work_orders where id = 'osV'), 'OS excluída');
select is(pg_temp.d('osV'), (select d from antes), 'exclusão preserva os campos');
select is(pg_temp.ev('osV'), (select n from antes), 'exclusão não gera evento');

-- ===== Apagar a oficina leva o histórico =====
select pg_temp.as_admin();
insert into public.workshops (id, name) values ('dddddddd-0000-0000-0000-000000000004', 'Oficina D');
insert into public.work_orders (workshop_id, id, data) values ('dddddddd-0000-0000-0000-000000000004', 'osD', '{"status":"ORCAMENTO"}');
delete from public.work_orders where workshop_id = 'dddddddd-0000-0000-0000-000000000004';
delete from public.audit_events where workshop_id = 'dddddddd-0000-0000-0000-000000000004';
select lives_ok($$delete from public.workshops where id = 'dddddddd-0000-0000-0000-000000000004'$$, 'oficina com histórico pode ser apagada');
select is((select count(*) from public.os_stage_events where workshop_id = 'dddddddd-0000-0000-0000-000000000004'), 0::bigint, 'histórico saiu em cascata');

select * from finish();
