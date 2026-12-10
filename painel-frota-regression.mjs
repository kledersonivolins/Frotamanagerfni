import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const sql = fs.readFileSync(new URL('./supabase/migrations/20261210120000_painel_frota_fichas.sql', import.meta.url), 'utf8');

// ── registro da página e do link da TV ──
assert.match(html, /\{ page:'painel_frota', icon:'fa-chart-column', label:'Painel da Frota \(fichas\)', min:'visualizador' \}/, 'menu');
assert.match(html, /painel_frota: renderPainelFrota,/, 'rota');
assert.match(html, /\["painel_frota",\s+"Painel da Frota \(fichas\)"\]/, 'lista de permissões');
assert.match(html, /\(page==='painel_os_abertas' \|\| page==='painel_frota'\) \? 'os'/, 'quem tem OS liberado vê o painel');
assert.match(html, /const FM_LINKS_PUBLICOS = \['tvos','tvfrota',/, 'link público conhecido');
assert.match(html, /const FM_LINKS_REATIVADOS = \{ tvos:'k', tvfrota:'k',/, 'link da TV só com código');
assert.match(html, /_tvParams\.get\('tvfrota'\) === '1'[\s\S]{0,700}pfTVIniciar\(_tvParams\)/, 'boot do modo TV da frota');
assert.match(html, /_sb\.rpc\('pub_painel_frota', \{p_token:k\}\)/, 'TV lê só pela função com código');
assert.match(html, /_sb\.rpc\('painel_frota_salvar'/, 'grava pela função');
assert.doesNotMatch(html, /from\('painel_frota_fichas'\)/, 'sem acesso direto à tabela');

// ── banco: tabela fechada, funções com tenant do usuário/código ──
assert.match(sql, /enable row level security/);
assert.match(sql, /revoke all on table public\.painel_frota_fichas from public, anon, authenticated/);
assert.match(sql, /v_t  text := fm_user_tenant\(\)/, 'salvar usa o tenant do usuário logado');
assert.match(sql, /fm_pub_token_tenant\(p_token, array\['tv_os'\]\)/, 'TV valida o código do painel');
assert.match(sql, /grant execute on function public\.pub_painel_frota\(text\) to anon, authenticated/);
assert.match(sql, /revoke all on function public\.painel_frota_salvar\(jsonb, text\) from public, anon/);
assert.match(sql, /set excluido = true/, 'exclusão lógica dos retratos antigos');
assert.doesNotMatch(sql, /\bdelete\s+from\b/i, 'nunca apaga linhas');

// ── lógica (leitor das fichas + painel) ──
const ini = html.indexOf('// ═════════ PAINEL DA FROTA');
const fim = html.indexOf('const _TV_STATUS_OPCOES = [');
assert.ok(ini > 0 && fim > ini, 'bloco do painel da frota');
const bloco = html.slice(ini, fim);
const P = new Function(`const window = {};
${bloco}
  return { pfDetalheHTML, pfLerFicha, pfMontarRetrato, _pfMesAno, _pfPlaca, _pfGrupo, _pfPreventivas, _pfCompras, _pfAbastecimento, _pfCustos, pfPainelHTML, _pfNomeItem, _pfComVivo, _pfPlacaAntiga };`)();

assert.deepEqual(P._pfMesAno('DEZEMBRO 26 F'), { ano: 2026, mes: 12 });
assert.deepEqual(P._pfMesAno('MAIO F 2026'), { ano: 2026, mes: 5 });
assert.deepEqual(P._pfMesAno('DEZEMBRO26 F'), { ano: 2026, mes: 12 });
assert.deepEqual(P._pfMesAno('MARÇO 25 V'), { ano: 2025, mes: 3 });
assert.equal(P._pfMesAno('HISTORICO'), null);
assert.equal(P._pfPlaca('OVW 3E65 volvo VM 270'), 'OVW3E65');
assert.equal(P._pfPlaca('PIA1131 FICHA volvo VM 330'), 'PIA1131');
assert.equal(P._pfPlaca('EMPILHADEIRA STMA FD400'), '');
assert.equal(P._pfGrupo('EMPILHADEIRA socma 70 - S3'), 'Empilhadeira');
assert.equal(P._pfGrupo('GUINDASTE XCMG QY70 EMPILHADEIRA'), 'Máquinas');
assert.equal(P._pfGrupo('QRZ 9H19 FICHA MB 2644'), 'Mercedes');
assert.equal(P._pfGrupo('CB-005 VW 26 260'), 'Caçambas', 'caçamba antes de VW');
assert.equal(P._pfGrupo('VW 24.280 CAÇAMBAS'), 'Caçambas', 'pela pasta');
assert.equal(P._pfGrupo('GERADOR STEMAC RUAN'), 'Gerador');
assert.equal(P._pfGrupo('VW 13 190 TOCO'), 'VW');
// "Somar outra pasta" mantém as fichas que já estão no painel
assert.match(html, /onclick="pfEscolherPasta\(true\)"/, 'botão somar outra pasta');
assert.match(html, /antigo\.veiculos\.filter\(v=>!ids\.has\(v\.id\)\)/, 'soma sem duplicar placas');

// planilha falsa no formato SheetJS
const col = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
function folha(cells) { const ws = {}; for (const [c, r, v] of cells) ws[col(c) + (r + 1)] = { v, t: typeof v === 'number' ? 'n' : 's' }; return ws; }
function folhaF(mesTxt, leituras, diesel, itens, obs) {
  const c = [[7, 0, 'CUSTEIO DE OPERAÇÃO E MANUTENÇÃO'], [20, 1, mesTxt], [28, 1, 'CAMINHÃO'], [38, 1, 'NIL 7311'], [31, 3, 'FORD CARGO 2422'],
    [4, 7, 'HORAS OU KMs TRABALHADOS'], [4, 9, 'HORAS OU KMs LEITURAS DIRETA'], [0, 20, 'PERÍODO TROCA OU VER.'], [3, 21, 'DIESEL']];
  if (obs) c.push([0, 0, obs]);
  for (const [d, v, t] of leituras) { c.push([6 + d, 9, v]); if (t) c.push([6 + d, 7, t]); }
  for (const [d, l] of diesel) c.push([6 + d, 21, l]);
  itens.forEach((it, i) => { const r = 22 + i; c.push([0, r, it[0]], [2, r, it[2]], [3, r, it[3]], [6, r, it[5]]); if (it[1] != null) c.push([1, r, it[1]]); if (it[4]) c.push([5, r, it[4]]); if (it[6]) c.push([40, r, it[6]]); });
  return folha(c);
}
const fNov = folhaF('NOVEMBRO 2026', [[3, 160000, 300], [20, 165000, 500]], [[3, 200], [20, 150]],
  [[10000, 156000, 166000, '15W40 CI-4', 'CUMMINS ISBe', 19.5, 500], [10000, 156000, 166000, 'WEGA FCD 2093', '', 1, 0]], '');
const fDez = folhaF('NOVEMBRO 2026' /* célula desatualizada: vale o nome da aba */, [[2, 165600, 600]], [[2, 180]],
  [[10000, 156000, 166000, '15W40 CI-4', 'CUMMINS ISBe', 19.5], [10000, 156000, 166000, 'WEGA FCD 2093', '', 1],
   [50000, null, 210000, '', 'ARREFECIMENTO', 28], [40000, null, 40000, '', 'ARREFECIMENTO', 28]],
  'REALIZADO SERVIÇO DE TROCA DE ÓLEO DO MUNCK E REPARO DO CILINDRO');
const vNov = folha([[0, 0, 'SERVIÇO(S) EXECUTADO'], [6, 0, 'PEÇAS APLICADAS'], [0, 23, 'TOTAL SERVIÇOS'], [4, 23, 814], [6, 23, 'TOTAL PEÇAS'], [14, 23, 1225],
  [6, 25, 'OBSERVAÇÃO:'], [8, 25, 'Trocado retentor do diferencial LD e diafragma.']]);
const wb = { SheetNames: ['NOVEMBRO 26 F', 'NOVEMBRO 26 V', 'DEZEMBRO26 F'], Sheets: { 'NOVEMBRO 26 F': fNov, 'NOVEMBRO 26 V': vNov, 'DEZEMBRO26 F': fDez } };
const v = P.pfLerFicha(wb, 'NIL 7311 FICHA FORD cargo 2422E.xlsx', '');
assert.equal(v.id, 'NIL7311'); assert.equal(v.grupo, 'Ford'); assert.equal(v.medida, 'km'); assert.equal(v.unidade, 'Indústria');
assert.equal(v.atual, 165600, 'última leitura'); assert.equal(v.ultData, '2026-12-02', 'data do último lançamento (mês da aba)');
assert.deepEqual(Object.keys(v.mensal).sort(), ['2026-11', '2026-12']);
assert.equal(v.mensal['2026-11'].diesel, 350); assert.equal(v.mensal['2026-11'].abast, 2); assert.equal(v.mensal['2026-11'].ud, 20);
assert.equal(v.mensal['2026-11'].km, 800); assert.equal(v.mensal['2026-11'].pecas, 1225); assert.equal(v.mensal['2026-11'].serv, 814);
assert.equal(v.mensal['2026-11'].outros, 500, 'óleo/filtros com valor na ficha');
assert.equal(v.itens.length, 3, 'arrefecimento sem próxima real (= período) fica de fora');
assert.ok(v.obs.some(o => /CILINDRO/.test(o.t)) && v.obs.some(o => /retentor/.test(o.t)));
assert.equal(P.pfLerFicha({ SheetNames: ['X'], Sheets: { X: folha([[0, 0, 'qualquer coisa']]) } }, 'x.xlsx'), null, 'planilha que não é ficha');
const loja = P.pfLerFicha(wb, 'OEI 3476 volvo VM 270.xlsx', 'FICHAS CARROS LOJAS');
assert.equal(loja.unidade, 'Lojas');

// preventivas: vencida / próxima / ok
const prev = P._pfPreventivas([v]);
assert.equal(prev[0].g.st, 'proxima'); assert.equal(prev[0].g.falta, 400); assert.equal(prev[0].g.nome, 'Óleo motor +1');
const venc = P._pfPreventivas([{ ...v, atual: 167000 }])[0];
assert.equal(venc.g.st, 'vencida'); assert.equal(venc.g.falta, -1000);
assert.equal(P._pfPreventivas([{ ...v, atual: 150000 }])[0].g.st, 'ok');
const comp = P._pfCompras([venc]);
assert.deepEqual(comp.map(c => [c.ref, c.qtd, c.oleo]), [['15W40 CI-4', 19.5, true], ['WEGA FCD 2093', 1, false]]);

const ab = P._pfAbastecimento([v], 2026);
assert.equal(ab.total, 530); assert.equal(ab.porMes[10], 350); assert.equal(ab.linhas[0].ult, '2026-12-02');
const cs = P._pfCustos([v], 2026, ''); assert.equal(cs.tot.total, 1225 + 814 + 500);
assert.equal(P._pfCustos([v], 2026, '12').linhas.length, 0, 'filtro de mês');

const retrato = P.pfMontarRetrato([v, { ...v, ultData: '2026-01-01' }], { fonte: 't' });
assert.equal(retrato.veiculos.length, 1, 'uma ficha por placa (a mais recente)');
const tela = P.pfPainelHTML(retrato, {}, 'tv');
for (const t of ['Painel da frota FNI', 'Preventivas', 'Abastecimentos', 'OS abertas', 'Custos por placa', 'Ocorrências nas fichas', 'Lacunas'])
  assert.ok(tela.includes(t), 'seção ' + t);
assert.ok(!tela.includes('Compra de óleos e filtros'), 'quadro de compra removido');
{
  const loja = { ...v, placa: 'ABC1234', rotulo: 'LOJA 01', unidade: 'Lojas', atual: 999999 };
  const ger = { ...v, placa: 'GER0001', rotulo: 'GERADOR X', grupo: 'Gerador', atual: 999999 };
  const cb = { ...v, placa: '', id: 'CB-005', rotulo: 'CB 005 VW 26 260', grupo: 'Caçambas', pasta: 'CAÇAMBAS', atual: 999999 };
  const r2 = P.pfMontarRetrato([v, loja, ger, cb], { fonte: 't' });
  const t2 = P.pfPainelHTML(r2, {}, 'tv');
  const prevBox = t2.slice(t2.indexOf('>Preventivas</h3>'), t2.indexOf('>Abastecimentos</h3>'));
  assert.match(prevBox, /NIL 7311/, 'fichas feitas entram nas preventivas');
  assert.ok(!prevBox.includes('LOJA 01') && !prevBox.includes('GERADOR X') && !prevBox.includes('CB 005'), 'lojas/geradores/caçambas fora das preventivas');
}
assert.ok(!tela.includes('Comprar óleo') && !tela.includes('Comprar filtros'), 'indicadores de compra removidos');
assert.match(tela, /NIL 7311/); assert.match(tela, /PRÓXIMA/);
assert.match(tela, /pfTVFiltro\('grupo'/, 'filtro de grupo na TV');
assert.match(P.pfPainelHTML(retrato, {}, 'app'), /pfFiltro\('grupo'/);
const xss = P.pfPainelHTML(P.pfMontarRetrato([{ ...v, rotulo: '<img src=x onerror=alert(1)>' }]), {}, 'tv');
assert.doesNotMatch(xss, /<img src=x/, 'escapa texto das fichas');
assert.match(P.pfPainelHTML(null, {}, 'tv'), /Ainda não há dados/);

console.log('painel-frota-regression OK');

// A TV da frota não pode iniciar antes das constantes do painel (PF_CSS etc.) existirem.
{
  const ini = html.indexOf("get('tvfrota') === '1'");
  const trecho = html.slice(ini, ini + 900);
  assert.ok(/DOMContentLoaded/.test(trecho) && /setTimeout\(_pfIni, 0\)/.test(trecho), 'TV da frota adiada até o script carregar');
  assert.ok(!/\n\s*pfTVIniciar\(_tvParams\);/.test(trecho), 'pfTVIniciar não é chamado direto no sbAutoInit');
}
console.log('painel-frota OK');

// ── dados ao vivo do sistema (OS, abastecimentos, KM) ──
{
  const vsql = fs.readFileSync(new URL('./supabase/migrations/20261210150000_painel_frota_vivo.sql', import.meta.url), 'utf8');
  assert.match(vsql, /revoke all on function public\.painel_frota_vivo\(text\) from public, anon, authenticated/, 'função interna fechada');
  assert.match(vsql, /'vivo', painel_frota_vivo\(p\.tenant\)/, 'painel e TV recebem os dados ao vivo');
  assert.doesNotMatch(vsql, /\bdelete\s+from\b|\bupdate\s+public\./i, 'só leitura');
  assert.equal(P._pfPlacaAntiga('OVW3E65'), 'OVW3465', 'placa Mercosul ↔ antiga');
  const base = P.pfMontarRetrato([v], { fonte: 't' });
  const vv = P._pfComVivo(base, [{ pl: 'NIL7311', med: (v.atual||0) + 500, dt: '2026-12-09', fonte: 'OS 0330', os: [{ n: '0330', st: 'aberta' }] }]);
  assert.equal(vv.veiculos[0].atual, (v.atual||0) + 500, 'KM mais recente do sistema');
  assert.equal(vv.veiculos[0].fonteMed, 'OS 0330');
  assert.equal(base.veiculos[0].atual, v.atual, 'não altera o retrato das fichas');
  const absurdo = P._pfComVivo(base, [{ pl: 'NIL7311', med: (v.atual||1) * 10 + 900000, dt: '2026-12-09' }]);
  assert.equal(absurdo.veiculos[0].atual, v.atual, 'ignora leitura absurda');
  const tv = P.pfPainelHTML(vv, {}, 'tv');
  assert.match(tv, /Na oficina/); assert.match(tv, /sistema ao vivo/);
  assert.equal(vv.osLista.length, 1, 'lista de OS abertas');
  assert.match(tv, /OS abertas/); assert.match(tv, /<td class="n">0330<\/td>/);
  const soSis = P._pfComVivo(base, [{ pl: 'ABC1D23', mod: 'X', os: [{ n: '0400', st: 'pre_os', dt: '2026-12-01', ds: 'TESTE' }] }]);
  assert.equal(soSis.osLista[0].v, null, 'OS de equipamento sem ficha entra na lista');
  assert.match(P.pfPainelHTML(soSis, {}, 'tv'), /ABC 1D23[\s\S]*Pré-OS/);
  const osql = fs.readFileSync(new URL('./supabase/migrations/20261210170000_painel_frota_os_abertas.sql', import.meta.url), 'utf8');
  assert.match(osql, /revoke all on function public\.painel_frota_vivo\(text\) from public, anon, authenticated/);
  assert.match(html, /const antigo=window\._pfRetratoBruto;/, 'somar pasta usa o retrato sem dados ao vivo');
}
console.log('painel-frota vivo OK');

// ── clique para abrir detalhes; caçambas fora do painel ──
{
  const cb = { ...v, placa: '', id: 'CB-005', rotulo: 'CB 005 VW 26 260', grupo: 'Caçambas', pasta: 'CAÇAMBAS' };
  const r = P._pfComVivo(P.pfMontarRetrato([v, cb], { fonte: 't' }), [{ pl: 'NIL7311', os: [{ n: '0330', st: 'aberta', dt: '2026-12-09', ds: 'VERIFICAR FREIO', of: 'OFICINA CENTRAL' }] }]);
  const tela = P.pfPainelHTML(r, {}, 'app');
  assert.ok(!tela.includes('CB 005'), 'caçambas fora do painel inteiro');
  assert.ok(!/<option[^>]*>Caçambas</.test(tela), 'caçambas fora do filtro de grupo');
  assert.match(tela, /data-pfk="v:NIL7311"/, 'linha do veículo clicável');
  assert.match(tela, /data-pfk="os:0330"/, 'linha da OS clicável');
  assert.match(tela, /data-pfk="k:vencidas"/, 'indicador clicável');
  assert.match(tela, /data-pfk="q:prev"/, 'título abre a lista completa');
  const hoje = new Date('2026-12-10T12:00:00');
  const dv = P.pfDetalheHTML(r, 'v:NIL7311', {}, hoje);
  for (const t of ['NIL 7311', 'Preventivas', 'Mês a mês', 'Ocorrências', 'OS abertas', 'data-pfx']) assert.ok(dv.includes(t), 'detalhe do veículo: ' + t);
  const dos = P.pfDetalheHTML(r, 'os:0330', {}, hoje);
  assert.match(dos, /VERIFICAR FREIO/); assert.match(dos, /data-pfk="v:NIL7311"/, 'OS leva à ficha');
  assert.match(P.pfDetalheHTML(r, 'k:oficina', {}, hoje), /0330/);
  assert.ok(!P.pfDetalheHTML(r, 'q:custo', {}, hoje).includes('CB 005'), 'lista completa sem caçambas');
  assert.doesNotMatch(P.pfDetalheHTML(P.pfMontarRetrato([{ ...v, nome: '<img src=x onerror=alert(1)>' }]), 'v:NIL7311', {}, hoje), /<img src=x/, 'detalhe escapa texto');
}
console.log('painel-frota detalhes OK');
