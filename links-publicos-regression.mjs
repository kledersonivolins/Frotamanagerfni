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
const auto = html.slice(html.indexOf('(function sbAutoInit(){'), html.indexOf('(function sbAutoInit(){') + 1800);
assert.ok(auto.indexOf("get('tvos')") > 0 && auto.indexOf('_fmLinkPublicoSolicitado') < auto.indexOf("get('tvos')"), 'bloqueio antes do modo TV');
assert.ok(auto.indexOf("get('tvfrota')") > 0 && auto.indexOf('_fmLinkPublicoSolicitado') < auto.indexOf("get('tvfrota')"), 'bloqueio antes da TV da frota');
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

// painel da TV: só OS (preventivas e abastecimento saíram, a pedido), com o logo da Ferro Norte
assert.doesNotMatch(tvb, /_tvLadoHTML|_poaPreventivas|_poaAbastecimento|id="tvSide"/);
assert.match(tvb, /_tvTabelaOS\(os\)/); assert.match(tvb, /_tvKpisHTML\(os\)/);
// sem coluna de previsão; linha clicável abre os detalhes da OS (fecha sozinha)
assert.doesNotMatch(extrair('_tvTabelaOS'), /Previsão/);
assert.match(extrair('_tvTabelaOS'), /class="tvh-linha" data-os=/);
assert.match(tvb, /_tvAbrirOS\(tr\.dataset\.os\)/);
assert.match(extrair('_tvAbrirOS'), /campo\('Previsão', prev\)/);
assert.match(extrair('_tvAbrirOS'), /setTimeout\(_tvFecharOS, TV_DET_MS\)/);
assert.match(extrair('_tvFecharOS'), /clearTimeout\(window\._tvDetTimer\)/);
assert.match(tvb, /<img class="tvh-logo" src="assets\/logo-fni\.webp"/);
assert.doesNotMatch(tvb, /\.from\(['"`]/, 'TV continua sem acesso direto a tabelas');
// lista de OS da TV: filtro de status, empresa e atraso
const tvLista = new Function('_poaDiasEntre', `const TV_ST_LBL = { pre_os:'Pré-OS', aberta:'Aberta', em_andamento:'Em andamento', oficina_externa:'Oficina externa', concluida:'Concluída' };\n${extrair('_tvListaOS')}\nreturn _tvListaOS;`)(
  (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000));
const eqM = { 1: { id: 1, empresa_id: 10, placa: 'AAA1A11' }, 2: { id: 2, empresa_id: 20, placa: 'BBB2B22' } };
const osT = [
  { id: 1, numero: '0001', equipamento_id: 1, status: 'aberta', data_abertura: '2026-11-30' },
  { id: 2, numero: '0002', equipamento_id: 2, status: 'em_andamento', data_abertura: '2026-11-20', data_previsao: '2026-11-25' },
  { id: 3, numero: '0003', equipamento_id: 1, status: 'pre_os', data_abertura: '2026-12-01' },
  { id: 4, numero: '0004', equipamento_id: 1, status: 'concluida', data_abertura: '2026-11-01' },
  { id: 5, numero: '0005', equipamento_id: 1, status: 'aberta', excluido: true }];
const todos = () => true;
let lt = tvLista(osT, eqM, ['aberta', 'pre_os'], todos, '2026-12-01');
assert.deepEqual(lt.map(r => r.o.numero), ['0002', '0001', '0003'], 'atrasada primeiro, sem concluída/excluída');
assert.equal(lt[0].atraso, 6); assert.equal(lt[0].st, 'em_andamento'); assert.equal(lt[0].dias, 11);
lt = tvLista(osT, eqM, ['aberta', 'pre_os'], (eq) => String(eq && eq.empresa_id) === '10', '2026-12-01');
assert.deepEqual(lt.map(r => r.o.numero), ['0001', '0003'], 'filtro de empresa');
assert.match(extrair('_tvAjustarLinhas'), /setInterval\(/, 'páginas trocam sozinhas');
assert.match(extrair('_tvAjustarLinhas'), /host\.classList\.add\('tvh-denso'\)/, 'modo compacto antes de paginar');
assert.match(extrair('_tvAjustarLinhas'), /host\.classList\.add\('tvh-ultra'\)/);
assert.match(html, /#tvHost\.tvh-denso \.tvh-kpi\{/);
assert.match(html, /function _tvRelayout\(\)/); assert.match(html, /document\.fonts\.ready\.then\(\(\)=>_relayoutDepois\(50\)\)/, 'refaz o encaixe quando a fonte carrega');
assert.match(html, /new ResizeObserver\(/, 'refaz o encaixe quando a tela muda');
assert.match(extrair('_tvAjustarLinhas'), /if\(reduzir === true && host\)/, 'tabelas laterais não desfazem o modo compacto');
assert.match(extrair('_tvAjustarLinhas'), /clearInterval\(window\._tvPagTimer\[tabId\]\)/, 'não acumula timers a cada atualização');
console.log('links-publicos OK');
