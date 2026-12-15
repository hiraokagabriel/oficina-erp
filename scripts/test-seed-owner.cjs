// Projeto Supabase de TESTE: cria a oficina "Oficina Teste" e uma conta de Dono (e-mail confirmado, senha temporária impressa).
// Uso: node scripts/test-db.mjs migrate && node scripts/test-seed-owner.cjs <email> [--vazio]. Recusa o projeto real. Se a conta já tem oficina, só troca a senha.
// Sem e-mail: o projeto de teste não tem SMTP próprio, então convite e recuperação de senha não servem para entrar.
const { createRequire } = require('module')
const repo = process.cwd()
const postgres = createRequire(repo + '/package.json')('postgres')
const fs = require('fs'); const { execFileSync } = require('child_process'); const { randomBytes, randomUUID } = require('crypto')
const env = {}
for (const l of fs.readFileSync(repo + '/.env.test.local', 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '') }
const DB = env.TEST_DB_URL, URL_ = env.TEST_SUPABASE_URL.replace(/\/+$/, '')
if (!DB.includes('xtnnayaxufhmyrqcwwnr') || DB.includes('stblagzkkffbjuzltfrt') || !URL_.includes('xtnnayaxufhmyrqcwwnr')) throw new Error('nao e teste')
const KEYS = JSON.parse(execFileSync('npx', ['supabase', 'projects', 'api-keys', '--project-ref', 'xtnnayaxufhmyrqcwwnr', '-o', 'json'], { encoding: 'utf8', shell: true, cwd: repo }))
// A CLI nova devolve a chave como name "default" + type "secret"; a antiga, name "service_role".
const SERVICE = (KEYS.find(x => x.name === 'service_role') || KEYS.find(x => x.type === 'secret')).api_key
const email = process.argv.slice(2).find(a => !a.startsWith('--'))
// --vazio: oficina nova com import_state 'vazio' (para testar a importação); padrão 'concluido'.
const importState = process.argv.includes('--vazio') ? 'vazio' : 'concluido'
;(async () => {
  const sql = postgres(DB, { max: 1, onnotice: () => {} })
  const admin = (m, p, b) => fetch(URL_ + '/auth/v1' + p, { method: m, headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined })
  const password = 'Teste-' + randomBytes(5).toString('hex')
  // O reset do banco não apaga contas do Auth: conta existente ganha senha temporária nova.
  const [old] = await sql`select id from auth.users where lower(email) = lower(${email})`
  const r = old
    ? await admin('PUT', '/admin/users/' + old.id, { password, email_confirm: true })
    : await admin('POST', '/admin/users', { email, password, email_confirm: true })
  const j = await r.json()
  if (!r.ok) throw new Error('auth ' + r.status + ' ' + JSON.stringify(j))
  // Já tem oficina (sem reset no meio): só troca a senha, sem criar uma segunda "Oficina Teste".
  const [member] = await sql`select workshop_id from public.memberships where user_id = ${j.id} limit 1`
  if (member) {
    console.log('ok senha nova; oficina existente', member.workshop_id, 'user', j.id)
  } else {
    const ws = randomUUID()
    await sql`insert into public.workshops (id,name,import_state) values (${ws}, ${'Oficina Teste'}, ${importState})`
    await sql`insert into public.memberships (workshop_id,user_id,role,display_name) values (${ws}, ${j.id}, 'dono', 'Dono')`
    console.log('ok workshop', ws, 'user', j.id)
  }
  console.log('SENHA_TEMP', password)
  await sql.end()
})().catch(e => { console.error(String(e.message).replace(DB, '<db>')); process.exit(1) })
