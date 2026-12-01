import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
function extrair(nome) {
  const ini = html.search(new RegExp(`(^|\\n)(async )?function ${nome}\\(`));
  assert.ok(ini >= 0, `função ${nome} não encontrada`);
  const abre = html.indexOf('{', html.indexOf(')', ini));
  let n = 0;
  for (let i = abre; i < html.length; i++) { if (html[i] === '{') n++; else if (html[i] === '}' && --n === 0) return html.slice(ini, i + 1).trim(); }
}

const lista = html.match(/const FM_LINKS_PUBLICOS = (\[[\s\S]*?\]);/);
assert.ok(lista, 'lista de links públicos');
const reat = html.match(/const FM_LINKS_REATIVADOS = (\{[^}]*\});/);
assert.ok(reat, 'lista de links reativados');
const solicitado = new Function(`const FM_LINKS_PUBLICOS = ${lista[1]};\nconst FM_LINKS_REATIVADOS = ${reat[1]};\n${extrair('_fmLinkPublicoSolicitado')}\nreturn _fmLinkPublicoSolicitado;`)();

// links antigos (sem código secreto) continuam desativados
for (const q of ['?tvos=1&t=oficinafni', '?tv=1', '?motorista=1', '?frentista=1&tenant=x', '?painel_geral=1', '?rastreio=1',
  '?agendamento=1', '?ck=5&token=a', '?checklist_emp=1&placa=X', '?painel=1&token=a', '?os_mecanico=1&token=a',
  '?portaria=1', '?os=1', '?chamado=TOKEN']) {
  assert.ok(solicitado(q), `deveria bloquear ${q}`);
}
// reativados só com o código do link (tv OS, motorista, frentista, agendamento, OS do mecânico, chamado do mecânico)
const K = 'a1b2c3d4e5f6a7b8c9d0e1f2';
for (const q of [`?tvos=1&k=${K}`, `?motorista=1&k=${K}`, `?frentista=1&tanque=5&k=${K}`, `?agendamento=1&k=${K}`,
  `?os_mecanico=1&token=${K}`, `?chamado=${K}&tenant=oficinafni`]) {
  assert.equal(solicitado(q), null, `deveria liberar ${q}`);
}
// os demais continuam fechados mesmo com código
for (const q of [`?tv=1&k=${K}`, `?painel_geral=1&k=${K}`, `?rastreio=1&k=${K}`, `?ck=x&token=${K}`, `?painel=1&token=${K}`,
  `?portaria=1&k=${K}`, `?os=1&k=${K}`, `?checklist_emp=1&k=${K}`, `?tvos=1&k=curto`]) {
  assert.ok(solicitado(q), `deveria continuar bloqueando ${q}`);
}
// fluxos públicos não acessam tabelas direto: só funções pub_* que validam o código
for (const fn of ['tvPainelIniciar', '_enviarChamadoMotorista', '_renderLinkFrentista', '_enviarAbastecimentoFrentista',
  '_renderOSLinkComToken', '_renderOSLink', '_oslEnviar', '_chamadoCarregarOnline', 'chamadoEnviar', '_chamadoEnviarPendentes']) {
  assert.doesNotMatch(extrair(fn), /\.from\(['"`]/, `${fn} não pode ler/gravar tabela direto`);
}
assert.match(extrair('tvPainelIniciar'), /rpc\('pub_tv_os'/);
assert.match(extrair('_enviarAbastecimentoFrentista'), /rpc\('pub_abastecimento_frentista'/);
assert.match(extrair('_enviarChamadoMotorista'), /rpc\('pub_chamado_criar'/);
assert.match(extrair('_oslEnviar'), /rpc\('pub_chamado_criar'/);
assert.match(extrair('_renderOSLinkComToken'), /rpc\('pub_os_mecanico_acesso'/);
assert.match(extrair('chamadoEnviar'), /rpc\('pub_chamado_mecanico'/);
const ag = html.slice(html.indexOf('async function _renderAgendamentoExterno('), html.indexOf("// ── Agendamento externo sem login ──"));
assert.doesNotMatch(ag, /rpc\('agendamento_/, 'agendamento usa só as funções pub_agendamento_*');
assert.doesNotMatch(ag, /\.from\(['"`]/);
// fila offline também passa pelas funções seguras
assert.match(extrair('_offlineSincronizar'), /sb\.rpc\(item\.tabela\.slice\(4\)/);
// gerador de token usa números aleatórios fortes e a tela usa o login (nada de chave anon fixa)
assert.match(extrair('_fmTokenNovo'), /getRandomValues/);
for (const fn of ['renderTokensAcesso', '_tokenToggle', '_tokenSalvar', '_tokenRegenerar']) assert.doesNotMatch(extrair(fn), /rest\/v1|apikey/);

// SQL dos links com token
const sqlTk = fs.readFileSync(new URL('./supabase/migrations/20261201190000_links_publicos_com_token.sql', import.meta.url), 'utf8');
assert.match(sqlTk, /revoke all on function public\.fm_pub_token_tenant\(text, text\[\]\) from public, anon, authenticated;/);
assert.match(sqlTk, /p\.proname like 'pub\\_%'/);
for (const f of ['pub_tv_os', 'pub_equipamentos', 'pub_chamado_criar', 'pub_os_mecanico_acesso', 'pub_abastecimento_frentista',
  'pub_mecanico_contexto', 'pub_chamado_mecanico', 'pub_agendamento_solicitar']) {
  assert.match(sqlTk, new RegExp(`function public\\.${f}\\(`), f);
}
assert.doesNotMatch(sqlTk, /p_tenant text/, 'tenant sai do token, nunca da URL');

// o sistema normal continua
for (const q of ['', '?reset=1', '?empresa=1775904419008']) assert.equal(solicitado(q), null, `não pode bloquear ${JSON.stringify(q)}`);

// o bloqueio vem antes de qualquer conexão do modo TV / login, e o roteador de links respeita
const auto = html.slice(html.indexOf('(function sbAutoInit(){'), html.indexOf('(function sbAutoInit(){') + 600);
assert.ok(auto.indexOf('_fmLinkPublicoSolicitado') < auto.indexOf("get('tvos')"), 'bloqueio antes do modo TV');
assert.match(extrair('chamadoInicializar'), /^async function chamadoInicializar\(\)\{\s*if\(window\._fmLinkBloqueado\) return;/);

// SQL que fecha o acesso anon
const sql = fs.readFileSync(new URL('./supabase/migrations/20261125160000_fechar_acesso_anon.sql', import.meta.url), 'utf8');
assert.match(sql, /roles && array\['anon','public'\]::name\[\]/);
assert.match(sql, /r\.policyname = 'fm_usuarios_app_insert' then\s+continue;/, 'cadastro "Solicitar acesso" continua');
assert.match(sql, /revoke execute on function %s from public, anon/);

// TV pelo link também mostra preventivas e abastecimento (só campos técnicos)
const sqlTv = fs.readFileSync(new URL('./supabase/migrations/20261201210000_tv_os_preventiva_abastecimento.sql', import.meta.url), 'utf8');
assert.match(sqlTv, /'planos_manutencao', coalesce/); assert.match(sqlTv, /'movimentos_combustivel', coalesce/);
assert.match(sqlTv, /current_date - 180/, 'abastecimentos limitados a 180 dias');
assert.match(sqlTv, /'parametros', jsonb_build_object\('km', fm_pub_json\(e\.parametros\) -> 'km',/, 'de parametros só km/horas');
assert.match(sqlTv, /revoke all on function public\.fm_pub_json\(text\) from public, anon, authenticated;/);
assert.match(sqlTv, /grant execute on function public\.pub_tv_os\(text\) to anon, authenticated;/);
const tvb = extrair('tvPainelIniciar');
assert.match(tvb, /db\.planos_manutencao = \(_tvRes\.data && _tvRes\.data\.planos_manutencao\) \|\| \[\];/);
assert.match(tvb, /_tvExtrasHTML\(empFiltro, eqFiltro\)/);
assert.match(extrair('_tvExtrasHTML'), /_poaPreventivas\(\{\}\)/); assert.match(extrair('_tvExtrasHTML'), /_poaAbastecimento\(\{ eqOk: okEq \}\)/);
console.log('links-publicos OK');
