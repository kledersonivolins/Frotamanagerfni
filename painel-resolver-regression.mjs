import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
function extrair(nome) {
  const ini = html.search(new RegExp(`(^|\\n)(async )?function ${nome}\\(`));
  assert.ok(ini >= 0, `função ${nome} não encontrada`);
  const abre = html.indexOf('{', html.indexOf('){', ini));
  let n = 0;
  for (let i = abre; i < html.length; i++) { if (html[i] === '{') n++; else if (html[i] === '}' && --n === 0) return html.slice(ini, i + 1).trim(); }
}
const constante = (nome) => html.match(new RegExp(`const ${nome} = [^;]*;`))[0];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const T = new Function('esc', `
  ${constante('RESOLVER_POR_AREA')} ${constante('RESOLVER_PREOS_DIAS')} ${constante('PNEU_SULCO_MIN_MM')}
  ${['_poaDiasEntre', '_isPreOS', 'pneusSulcoBaixo', 'painelResolver', '_painelResolverHTML'].map(extrair).join('\n')}
  return { pneusSulcoBaixo, painelResolver, _painelResolverHTML };`)(esc);

const hoje = '2027-01-02';
const eqs = [{ id: 1, placa: 'ABC1D23' }, { id: 2, placa: 'DEF4G56' }, { id: 3, placa: 'GHI7J89' }];
const base = { hoje, eqs };
const area = (r, a) => r.find((x) => x.area === a);

// nada atrasado, e áreas sem permissão (não informadas) não aparecem
assert.deepEqual(T.painelResolver(base), []);
assert.match(T._painelResolverHTML([]), /Nada atrasado/);

// empréstimos: só em uso com devolução vencida
{
  const r = T.painelResolver({ ...base, emprestimos: [
    { id: 10, status: 'em_uso', veiculo_id: '1', data_prevista_retorno: '2027-01-01' },
    { id: 11, status: 'em_uso', veiculo_id: 2, data_prevista_retorno: '2026-12-29' },
    { id: 12, status: 'em_uso', veiculo_id: 3, data_prevista_retorno: '2027-01-02' },
    { id: 13, status: 'finalizado', veiculo_id: 3, data_prevista_retorno: '2026-12-01' },
    { id: 14, status: 'em_uso', veiculo_id: 3, data_prevista_retorno: null },
    { id: 15, status: 'solicitado', veiculo_id: 3, data_saida: '2027-01-05' },
  ] });
  const e = area(r, 'emprestimos');
  assert.deepEqual(e.itens.map((i) => [i.id, i.placa, i.prazo]), [[11, 'DEF4G56', '4 dias atrasado'], [10, 'ABC1D23', '1 dia atrasado']], 'mais atrasado primeiro; quem vence hoje fica fora');
  assert.equal(r.length, 1, 'pedido ainda não aprovado não entra');
}

// OS: previsão vencida entre as abertas; Pré-OS só depois de 7 dias
{
  const r = T.painelResolver({ ...base, os: [
    { id: 20, numero: '0901', status: 'aberta', equipamento_id: 1, data_abertura: '2026-12-20', data_previsao: '2026-12-31' },
    { id: 21, numero: '0902', status: 'oficina_externa', equipamento_id: 2, data_abertura: '2026-12-01', data_previsao: '2026-12-10' },
    { id: 22, numero: '0903', status: 'concluida', equipamento_id: 2, data_previsao: '2026-12-10' },
    { id: 23, numero: '0904', status: 'em_andamento', equipamento_id: 2, data_abertura: '2026-12-01' },
    { id: 24, numero: '0905', status: 'pre_os', equipamento_id: 3, data_abertura: '2026-12-25', data_previsao: '2026-12-26' },
    { id: 25, numero: '0906', status: 'pre_os', equipamento_id: 3, data_abertura: '2026-12-26' },
  ] });
  assert.deepEqual(area(r, 'os').itens.map((i) => i.id), [21, 20]);
  assert.match(area(r, 'os').itens[1].texto, /OS 0901/);
  assert.equal(area(r, 'os').itens[1].prazo, '2 dias atrasada');
  assert.deepEqual(area(r, 'pre_os').itens.map((i) => [i.id, i.prazo]), [[24, 'há 8 dias']]);
}

// preventivas: as vencidas, na ordem que já vem da tela de Preventivas
{
  const l = (id, estado, texto) => ({ eq: eqs[id - 1], estado, item: { p: { descricao: 'Óleo do motor' }, s: { texto } } });
  const p = area(T.painelResolver({ ...base, preventivas: [l(1, 'vencida', 'vencido há 1.900 km'), l(2, 'proxima', 'faltam 10 km'), l(3, 'conferir', 'vencido há 9 km')] }), 'preventivas');
  assert.deepEqual(p.itens.map((i) => [i.placa, i.prazo]), [['ABC1D23', 'vencida há 1.900 km']]);
}

// pneus: última medição abaixo de 3 mm, só instalados em veículo que a pessoa vê; id em texto ou número
{
  const pneus = [
    { id: '30', numero: 'P1', status: 'instalado', equipamento_id: 1, posicao: 'FE' },
    { id: 31, numero: 'P2', status: 'instalado', equipamento_id: 2, posicao: 'FD' },
    { id: 32, numero: 'P3', status: 'estoque', equipamento_id: null },
    { id: 33, numero: 'P4', status: 'instalado', equipamento_id: 99 },
    { id: 34, numero: 'P5', status: 'instalado', equipamento_id: 3, excluido: true },
    { id: 35, numero: 'P6', status: 'instalado', equipamento_id: 3 },
  ];
  const sulcos = [
    { pneu_id: 30, data: '2026-10-01', sulco_mm: 8 }, { pneu_id: 30, data: '2026-12-20', sulco_mm: 2.5 },
    { pneu_id: 31, data: '2026-10-01', sulco_mm: 2 }, { pneu_id: 31, data: '2026-12-20', sulco_mm: 3 },
    { pneu_id: 32, data: '2026-12-20', sulco_mm: 1 }, { pneu_id: 33, data: '2026-12-20', sulco_mm: 1 },
    { pneu_id: 34, data: '2026-12-20', sulco_mm: 1 }, { pneu_id: 35, data: '2026-12-20', sulco_mm: null },
  ];
  const baixos = T.pneusSulcoBaixo(pneus, sulcos, eqs);
  assert.deepEqual(baixos.map((x) => [x.pneu.id, x.sulco]), [['30', 2.5]]);
  const r = area(T.painelResolver({ ...base, pneus: baixos }), 'pneus');
  assert.equal(r.itens[0].placa, 'ABC1D23');
  assert.match(r.itens[0].texto, /2,5 mm/);
}

// muitos itens: mostra 3 por área e um atalho para o resto; texto do banco é escapado
{
  const os = Array.from({ length: 7 }, (_, i) => ({ id: 40 + i, numero: i ? String(900 + i) : '<img src=x>', status: 'aberta', equipamento_id: 1, data_previsao: '2026-12-0' + (i + 1) }));
  const r = T.painelResolver({ ...base, os });
  assert.equal(area(r, 'os').itens.length, 7);
  const h = T._painelResolverHTML(r);
  assert.equal((h.match(/poaVerOS\(/g) || []).length, 3);
  assert.match(h, /Mais 4 OS atrasadas/);
  assert.ok(!h.includes('<img src=x>') && h.includes('&lt;img'));
}

// Painel montado de verdade para cada combinação de acesso
{
  const nomes = ['_eqsDaEmpresa', '_pfrLinhas', '_pfrContar', '_osVisiveis', '_empRegistrosAtivos', '_filtrarPorAcesso', '_osDaEmpresa', '_moduloSoLeitura', 'nivel', '_pfrModelo', 'fmt'];
  const stubs = { _eqsDaEmpresa: () => eqs, _pfrLinhas: () => [], _pfrContar: () => ({ vencida: 0, conferir: 0 }), _osVisiveis: () => [],
    _empRegistrosAtivos: () => [{ id: 1, status: 'em_uso', veiculo_id: 1, data_prevista_retorno: '2020-01-01' }],
    _filtrarPorAcesso: (l) => l, _osDaEmpresa: () => [], _moduloSoLeitura: () => false, nivel: () => true, _pfrModelo: () => '', fmt: String };
  const db = { equipamentos: eqs, movimentos_combustivel: [], pneus: [{ id: 1, numero: 'P1', status: 'instalado', equipamento_id: 2 }], pneus_sulcos: [{ pneu_id: 1, data: '2026-12-20', sulco_mm: 2 }] };
  const montar = (...modulos) => new Function('esc', 'db', '_moduloLiberado', ...nomes, `
    ${constante('RESOLVER_POR_AREA')} ${constante('RESOLVER_PREOS_DIAS')} ${constante('PNEU_SULCO_MIN_MM')}
    ${['_pcmIso', '_poaDiasEntre', '_isPreOS', 'pneusSulcoBaixo', 'painelResolver', '_painelResolverHTML', 'renderPainelInicio'].map(extrair).join('\n')}
    return renderPainelInicio();`)(esc, db, (m) => modulos.includes(m), ...nomes.map((n) => stubs[n]));

  const todos = montar('planos', 'os', 'emprestimos_lista', 'pneus');
  for (const t of [/Resolver hoje/, /veículo emprestado</, /pneu com sulco baixo</, /Empréstimo, devolução prevista/, /Pneu P1/]) assert.match(todos, t);
  const soOS = montar('os');
  assert.match(soOS, /Nada atrasado/);
  assert.doesNotMatch(soOS, /emprestado|sulco/, 'sem o módulo, a área não aparece');
  assert.doesNotMatch(montar('emprestimos_lista'), /sulco/);
  assert.doesNotMatch(montar('pneus'), /emprestado|Empréstimo/);
  assert.doesNotMatch(montar(), /Resolver hoje/, 'sem acesso a nenhuma área, o bloco não aparece');
}
const mapa = extrair('_realtimeAtualizarTela');
for (const t of ['emprestimos_veiculos', 'pneus', 'pneus_sulcos']) assert.match(mapa, new RegExp(`\\b${t}: \\[[^\\]]*'painel'`), `${t} atualiza o Painel`);
console.log('painel-resolver OK');
