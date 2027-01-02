import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const extrair = (nome) => {
  const a = html.indexOf(`\nfunction ${nome}(`); assert.ok(a > 0, `falta a função ${nome}`);
  return html.slice(a, html.indexOf('\n}\n', a) + 2);
};

// ── login: tudo que o fluxo de entrada usa continua na tela, sem a cena 3D ──
for (const id of ['loginScreen', 'loginForm', 'loginUser', 'loginPass', 'lgpd_check', 'lgpd_box', 'lgpd_erro', 'loginSubmitBtn', 'loginSubmitLabel', 'loginSubmitIcon'])
  assert.equal(html.split(`id="${id}"`).length, 2, `login: #${id} deve existir uma vez`);
assert.ok(!/three\.min\.js|loginCena/.test(html), 'a cena 3D não deve voltar');
for (const id of ['btnSyncManual', 'btnZerarTudo', 'btnInstalarApp', 'userLabel', 'alertas-badge', 'sidebarNav', 'mobileNavBar', 'pageTitle', 'pageBody'])
  assert.equal(html.split(`id="${id}"`).length, 2, `moldura: #${id} deve existir uma vez`);

// ── menu: mesma permissão no topo, na barra do celular e na gaveta ──
const menu = (usuario, mods = null) => new Function('currentUser', '_getModulosLiberados', 'nivel', '_moduloLiberado', '_PAGINAS_SISTEMA', `
  ${html.slice(html.indexOf('const MENU = ['), html.indexOf('];', html.indexOf('const MENU = [')) + 2)}
  ${html.match(/const MENU_PRINCIPAIS = .*/)[0]}
  ${extrair('_menuPodeVer')}${extrair('_menuDividir')}${html.match(/\nfunction _menuItens\(\).*/)[0]}
  return n => { const r = _menuDividir(_menuItens(), n); return { faixa: r.faixa.map(i=>i.page), mais: r.mais.map(i=>i.page) }; };`)(
  usuario, () => mods, (n) => usuario.nivel === 'super' || (usuario.nivel === 'operador' ? n !== 'admin' : n === 'visualizador'),
  (p) => p === 'painel' ? (mods ? mods.includes('os') : usuario.nivel !== 'visualizador') : !mods || mods.includes(p), []);
assert.deepEqual(menu({ nivel: 'super' })(5), {
  faixa: ['painel', 'planos', 'os', 'combustivel', 'emprestimos_lista'],
  mais: ['lavagem', 'pneus', 'modelos_pneus', 'emprestimos_novo', 'emprestimos_agenda', 'emprestimos_historico'],
});
assert.deepEqual(menu({ nivel: 'super' })(3).faixa, ['painel', 'planos', 'os']);
assert.deepEqual(menu({ nivel: 'operador' }, ['os', 'lavagem'])(5), { faixa: ['painel', 'os'], mais: ['lavagem'] });
assert.deepEqual(menu({ nivel: 'operador' }, ['lavagem'])(5), { faixa: ['lavagem'], mais: [] });
assert.deepEqual(menu({ nivel: 'visualizador' })(5).faixa, ['emprestimos_historico']);
assert.match(extrair('_mobBuildDrawer'), /filter\(_menuPodeVer\)/);

// ── OS: as ações saíram da linha e estão na janela da OS, com as mesmas permissões ──
const acoes = (os, usuario = 'super', leitura = false) => {
  const ordem = { visualizador: 1, operador: 2, admin: 3, super: 4 };
  const nivel = (n) => ordem[usuario] >= ordem[n];
  return new Function('db', 'nivel', 'podeExcluirRegistros', '_moduloSoLeitura', '_isPreOS',
    `${extrair('_osStatusCanon')}${extrair('_osAcoes')}; return _osAcoes(0);`)(
    { ordens_servico: [os] }, nivel, () => nivel('admin'), () => leitura, (o) => o.status === 'pre_os' || o.tipo_abertura === 'Pre-OS').match(/>([^<]+)<\/button>/g).map((x) => x.slice(1, -9));
};
assert.deepEqual(acoes({ status: 'aberta' }), ['Excluir', 'Imprimir', 'Alterar situação', 'Editar']);
assert.deepEqual(acoes({ status: 'aberta' }, 'operador'), ['Imprimir', 'Alterar situação', 'Editar']);
assert.deepEqual(acoes({ status: 'pre_os' }, 'operador'), ['Imprimir', 'Editar', 'Aprovar Pré-OS']);
assert.deepEqual(acoes({ status: 'concluida' }, 'operador'), ['Imprimir', 'Reabrir', 'Gerar retorno', 'Alterar situação']);
assert.deepEqual(acoes({ status: 'concluida' }, 'admin'), ['Excluir', 'Imprimir', 'Reabrir', 'Gerar retorno', 'Alterar situação', 'Editar']);
assert.deepEqual(acoes({ status: 'aberta', tipo_manutencao: 'preventiva_troca_oleo' }, 'visualizador'), ['Imprimir', 'Ordem de troca de óleo']);
assert.deepEqual(acoes({ status: 'aberta' }, 'super', true), ['Imprimir']);
assert.match(html, /<div class="mf os-acoes">\s*\$\{_osAcoes\(i\)\}/);

// ── lista de OS: aba, busca, datas e reincidência ──
const lista = (win) => new Function('window', 'db', '_osVisiveis', '_sortLista', '_sortIcon', '_isPreOS', '_pfrModelo', '_osBadgeRetorno', '_osContagemAnoPorEquip', 'fmtDt', 'esc', '_empresaAtiva', 'OS_LIMITE_ANO', `
  ${html.match(/const OS_STATUS_ROTULO = .*/)[0]}
  ${['_osStatusCanon', '_osBadgeReincidencia', '_renderOSLinha', '_osDaAba'].map(extrair).join('')}${html.match(/\nfunction _osAbaAtual\(\).*/)[0]}${extrair('_osListaHtml')}; return _osListaHtml();`)(
  { _sortOS: { campo: 'data_abertura', dir: 'desc' }, _osContAnoCache: new Map([['1', 6], ['2', 5]]), ...win }, base, () => base.ordens_servico, (l) => l, () => '', (o) => o.status === 'pre_os',
  (e) => e?.modelo || '', () => '', () => new Map(), (d) => d, (v) => String(v ?? '').replaceAll('<', '&lt;').replaceAll('"', '&quot;'), { id: 9 }, 5);
const base = {
  empresas: [], equipamentos: [{ id: 1, placa: 'AAA1A11', modelo: 'VM 270' }, { id: 2, placa: 'BBB2B22', modelo: '<b>x' }],
  ordens_servico: [
    { id: 11, numero: '0001', equipamento_id: 1, status: 'aberta', tipo: 'Corretiva', data_abertura: '2026-12-01', descricao: 'troca de "mangueira"' },
    { id: 12, numero: '0002', equipamento_id: 2, status: 'pre_os', tipo: 'Preventiva', data_abertura: '2026-12-10T08:00:00' },
    { id: 13, numero: '0003', equipamento_id: 2, status: 'concluida', tipo: 'Corretiva', data_abertura: '2026-12-20' }],
};
const nums = (win) => [...lista(win).matchAll(/Abrir OS (\d+)/g)].map((m) => m[1]);
assert.deepEqual(nums({}), ['0001', '0002', '0003']);
assert.deepEqual(nums({ _osFilt: 'aberta' }), ['0001']);
assert.deepEqual(nums({ _osTipoFilt: 'pre_os' }), ['0002']);
assert.deepEqual(nums({ _osFiltDi: '2026-12-10', _osFiltDf: '2026-12-10' }), ['0002']);
assert.deepEqual(nums({ _osFiltQ: 'mangueira' }), ['0001']);
assert.deepEqual(nums({ _osFiltQ: 'bbb2' , _osFilt: 'concluida' }), ['0003']);
assert.deepEqual(nums({ _osEqAtivo: 2 }), ['0002', '0003']);
// abre nas OS abertas, e a busca avisa o que ficou nas outras abas
assert.match(html, /\nwindow\._osFilt\s*= window\._osFilt\s*\?\? 'aberta';/);
assert.match(lista({ _osFilt: 'aberta', _osFiltQ: 'bbb2' }), /<b>0<\/b> OS encontradas.*abrirListaOS\(''\)">Ver 2 em outras situações/);
assert.ok(!lista({ _osFilt: 'aberta' }).includes('em outra'), 'sem filtro não há aviso');
assert.ok(!lista({ _osFiltQ: 'bbb2' }).includes('em outra'), 'na aba Todas não há aviso');
assert.match(lista({ _osFiltQ: 'zzz' }), /Nenhuma ordem de serviço/);
assert.equal(lista({}).split('6 OS no ano').length, 2, 'selo só para quem passou de 5 OS no ano');
assert.ok(!lista({}).includes('5 OS no ano') && !lista({}).includes('<b>x'));
assert.match(extrair('renderOS'), /os-reincidencia/);

// ── Abastecimentos: totais, ordem, inconsistências e ações por permissão ──
const comb = ({ sort = { campo: 'data_abastecimento', dir: 'desc' }, usuario = 'super', movs = movimentos, f = {} } = {}) => {
  const ordem = { visualizador: 1, operador: 2, admin: 3, super: 4 };
  return new Function('window', 'db', 'currentUser', 'nivel', '_combGetFiltros', '_combMovimentosFiltrados', '_combDaEmpresa', '_pfrModelo', 'fmtDt', 'fmt', 'esc', 'eqTipoMedida', 'renderInconsistenciasPanel', '_usuarioVeiculosPermitidos', '_msgSemAcesso',
    `${extrair('renderCombustivel')}${html.match(/\nfunction _combReais\(.*/)[0]}; return renderCombustivel();`)(
    { _sortComb: sort }, base, { nivel: usuario }, (n) => ordem[usuario] >= ordem[n], () => ({ di: '', df: '', busca: '', ordem: 'desc', ...f }), () => movs.map((m, i) => ({ m, i })), () => movs,
    (e) => e?.modelo || '', (d) => d, (v) => Number(v).toLocaleString('pt-BR'), (v) => String(v ?? '').replaceAll('<', '&lt;').replaceAll('"', '&quot;'), (id) => (id === 1 ? 'km' : 'horas'), () => 'PAINEL', () => (usuario === 'super' ? null : [1]), () => 'SEM ACESSO');
};
const movimentos = [
  { id: 1, equipamento_id: 1, data: 'd1', litros: 100, valor: 612.5, hodometro: 5000, combustivel: 'Diesel S10' },
  { id: 2, equipamento_id: 2, data: 'd2', litros: 300, valor: 0, hodometro: 40, inconsistencia: 'pendente' },
  { id: 3, equipamento_id: 9, data: 'd3', litros: 20, valor: 130, inconsistencia: 'aprovado' }];
const abertos = (h) => [...h.matchAll(/viewComb\((\d)\)/g)].map((m) => +m[1]);
assert.deepEqual(abertos(comb()), [0, 1, 2]);
assert.deepEqual(abertos(comb({ sort: { campo: 'litros', dir: 'desc' } })), [1, 0, 2]);
assert.deepEqual(abertos(comb({ sort: { campo: 'valor', dir: 'asc' } })), [1, 2, 0]);
assert.match(comb(), /<b>420 L<\/b>/); assert.match(comb(), /R\$ 612,50/); assert.match(comb(), /5\.000 km/); assert.match(comb(), /40 h/); assert.match(comb(), /Sem veículo/);
assert.match(comb(), /conferir <span>1<\/span><\/h2>PAINEL/);
assert.ok(!comb({ movs: [movimentos[0]] }).includes('PAINEL'), 'sem pendência não há painel');
assert.match(comb({ movs: [] }), /Nenhum abastecimento/);
assert.ok(!/openModalComb|openModalImportAbastec|_combReVerificarTodos/.test(comb({ usuario: 'visualizador' })) && /_relAbastSISMA/.test(comb({ usuario: 'visualizador' })));
const janelaComb = extrair('viewComb');
assert.ok(!/esc\(campo\(/.test(janelaComb), 'a janela não pode mostrar código HTML');
assert.match(janelaComb, /nivel\('admin'\)\?`<button[^`]*delComb\(\$\{i\}\)/);

// ── nenhum ícone usado pode ficar sem desenho ──
const desenhados = new Set([...html.matchAll(/\.(fa-[a-z0-9-]+)::before\s*\{\s*--fa-content/g)].map((m) => m[1]));
for (const i of ['fa-chevron-left', 'fa-spinner', 'fa-xmark', 'fa-link', 'fa-list', 'fa-rotate']) assert.ok(desenhados.has(i), `ícone ${i} sem desenho`);

console.log('layout-simples OK');
