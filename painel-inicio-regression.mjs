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

const CONST = ['PAINEL_LINHAS', 'PAINEL_OS', 'PAINEL_PREOS_DIAS', 'PNEU_SULCO_MIN_MM'].map(constante).join(' ');
const FUNCOES = ['_poaDiasEntre', '_isPreOS', '_pfrModelo', 'pneusSulcoBaixo', 'painelListas', '_painelFrase', '_painelServico', '_painelPlaca', '_painelDias', '_painelLinha',
  '_painelAtalho', '_painelBloco', '_painelFaixaOS'];
const T = new Function('esc', `${CONST} ${FUNCOES.map(extrair).join('\n')}
  return { pneusSulcoBaixo, painelListas, _painelFaixaOS, _painelPlaca, _painelFrase, _painelServico };`)(esc);

const hoje = '2027-01-02';
const eqs = [{ id: 1, placa: 'ABC1D23', modelo: 'VM 270' }, { id: 2, placa: 'DEF4G56' }, { id: 3, placa: 'GHI7J89' }];
const base = { hoje, eqs };

// áreas sem permissão (não informadas) ficam vazias
assert.deepEqual(T.painelListas(base), { abertas: [], preOS: [], vencidas: [], devolucoes: [], pneus: [] });

// empréstimos: só em uso com devolução vencida
{
  const r = T.painelListas({ ...base, emprestimos: [
    { id: 10, status: 'em_uso', veiculo_id: '1', data_prevista_retorno: '2027-01-01' },
    { id: 11, status: 'em_uso', veiculo_id: 2, data_prevista_retorno: '2026-12-29' },
    { id: 12, status: 'em_uso', veiculo_id: 3, data_prevista_retorno: '2027-01-02' },
    { id: 13, status: 'finalizado', veiculo_id: 3, data_prevista_retorno: '2026-12-01' },
    { id: 14, status: 'em_uso', veiculo_id: 3, data_prevista_retorno: null },
    { id: 15, status: 'solicitado', veiculo_id: 3, data_saida: '2027-01-05' },
  ] });
  assert.deepEqual(r.devolucoes.map((i) => [i.id, i.placa, i.dias]), [[11, 'DEF4G56', 4], [10, 'ABC1D23', 1]], 'mais atrasado primeiro; quem vence hoje fica fora');
}

// OS abertas da mais antiga para a mais nova, com a previsão vencida marcada; Pré-OS em lista própria
{
  const r = T.painelListas({ ...base, os: [
    { id: 20, numero: '0901', status: 'aberta', equipamento_id: 1, data_abertura: '2026-12-20', data_previsao: '2026-12-31', descricao: 'SERVIÇO ELETRICO / FREIO' },
    { id: 21, numero: '0902', status: 'oficina_externa', equipamento_id: 2, data_abertura: '2026-12-01', data_previsao: '2027-01-02' },
    { id: 22, numero: '0903', status: 'concluida', equipamento_id: 2, data_previsao: '2026-12-10' },
    { id: 23, numero: '0904', status: 'em_andamento', equipamento_id: 2, data_abertura: '2027-01-05' },
    { id: 24, numero: '0905', status: 'pre_os', equipamento_id: 3, data_abertura: '2026-12-30' },
    { id: 25, numero: '0906', status: 'pre_os', equipamento_id: 3, data_abertura: '2026-12-25' },
  ] });
  assert.deepEqual(r.abertas.map((o) => [o.id, o.dias, o.atrasada]), [[21, 32, false], [20, 13, true], [23, 0, false]], 'vence hoje não é atraso; data futura não fica negativa');
  assert.equal(r.abertas[1].texto, 'Serviço eletrico', 'mostra o primeiro serviço');
  assert.deepEqual(r.preOS.map((o) => [o.id, o.dias]), [[25, 8], [24, 3]]);
}

// preventivas: as vencidas, na ordem que já vem da tela de Preventivas
{
  const l = (id, estado, faltam) => ({ eq: eqs[id - 1], estado, faltam, item: { p: { descricao: 'DONALD P551100' } } });
  const { vencidas } = T.painelListas({ ...base, preventivas: [l(1, 'vencida', '−1.900 km'), l(2, 'proxima', '10 km'), l(3, 'conferir', '—')] });
  assert.deepEqual(vencidas.map((i) => [i.placa, i.modelo, i.texto, i.atraso]), [['ABC1D23', 'VM 270', 'Donald P551100', '1.900 km']]);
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
  assert.deepEqual(T.painelListas({ ...base, pneus: baixos }).pneus, [{ id: '30', placa: 'ABC1D23', texto: 'Pneu P1 (FE)', sulco: '2,5 mm' }]);
}

// placa: maiúscula e sem hífen; nome de máquina fica inteiro; texto do banco é escapado
assert.match(T._painelPlaca('mzh-9830'), />MZH9830</);
assert.match(T._painelPlaca('RE - 01 RETROESCAVADEIRA'), />RE - 01 RETROESCAVADEIRA</);
assert.match(T._painelPlaca(null), />SEM PLACA</);
assert.ok(!T._painelPlaca('<img src=x>').includes('<IMG') && !T._painelPlaca('"x').includes('title=""'));
assert.equal(T._painelServico({ descricao: ' / TROCA DE 2 PNEUS 275' }), 'Troca de 2 pneus 275');
assert.equal(T._painelServico({}), 'Sem descrição');

// faixa da oficina: texto conforme a situação, 7 placas e atalho para o resto
{
  const o = (id, dias, atrasada) => ({ id, placa: 'ABC1D23', texto: '<b>x</b>', dias, atrasada });
  const muitas = T._painelFaixaOS(Array.from({ length: 9 }, (_, i) => o(i, 9 - i, i < 3)), true);
  assert.match(muitas, /9 OS abertas/); assert.match(muitas, /3 com a previsão vencida/);
  assert.equal((muitas.match(/poaVerOS\(/g) || []).length, 7);
  assert.match(muitas, /abrirListaOS\('aberta'\)/); assert.match(muitas, /openModalOS\(\)/);
  assert.ok(!muitas.includes('<b>x</b>'));
  const uma = T._painelFaixaOS([o(1, 0, false)], false);
  assert.match(uma, /1 OS aberta</); assert.match(uma, /Aberta hoje/); assert.match(uma, /Nenhuma com a previsão vencida/);
  assert.doesNotMatch(uma, /openModalOS|abrirListaOS/);
  assert.match(T._painelFaixaOS([o(1, 2, true), o(2, 1, true)], false), /Todas com a previsão vencida/);
  assert.match(T._painelFaixaOS([], true), /Nenhuma OS aberta/);
}

// Painel montado de verdade para cada combinação de acesso
{
  const ontem = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10);
  const stubs = { _eqsDaEmpresa: () => eqs, _pfrLinhas: () => Array.from({ length: 8 }, () => ({ eq: eqs[0], estado: 'vencida', faltam: '−5 dias', item: { p: { descricao: 'OLEO' } } })),
    _pfrContar: (l) => ({ conferir: l.length ? 2 : 0 }), _osVisiveis: () => [{ id: 7, status: 'pre_os', equipamento_id: 1, data_abertura: ontem }],
    _empRegistrosAtivos: () => [{ id: 1, status: 'em_uso', veiculo_id: 1, data_prevista_retorno: '2020-01-01', motorista_nome: 'JOAO' }],
    _moduloSoLeitura: () => false, nivel: () => true, fmt: String, fmtDt: String, today: () => hoje, _combDaEmpresa: () => [],
    painelCombustivel: () => ({ meses: [{ rot: 'jan', valor: 10 }], conferir: [{ equipamento_id: 2, data: '2026-08-12', valor: 99 }] }) };
  const db = { equipamentos: eqs, pneus: [{ id: 1, numero: 'P1', status: 'instalado', equipamento_id: 2 }], pneus_sulcos: [{ pneu_id: 1, data: '2026-12-20', sulco_mm: 2 }] };
  const montar = (modulos, troca = {}) => { const s = { ...stubs, ...troca }; return new Function('esc', 'db', '_moduloLiberado', ...Object.keys(s), `
    ${CONST} ${[...FUNCOES, '_pcmIso', '_painelGraficoMeses', 'renderPainelInicio'].map(extrair).join('\n')}
    return renderPainelInicio();`)(esc, db, (m) => modulos.includes(m), ...Object.values(s)); };

  const todos = montar(['planos', 'os', 'emprestimos_lista', 'pneus', 'combustivel']);
  for (const t of [/Nenhuma OS aberta/, /8 preventivas vencidas/, /1 Pré-OS para abrir/, /class="fn-prazo">\d+ dias/, /Devolução atrasada/, /Com Joao/, /Pneu P1/, /2 leituras de km ou horas/, /Combustível por mês/, /Fora da soma/]) assert.match(todos, t);
  assert.equal((todos.match(/abrirPlanoVeiculo\(/g) || []).length, 6, 'seis linhas; o resto fica em Ver todas');
  const soOS = montar(['os']);
  assert.doesNotMatch(soOS, /preventiva|Conferir|Combustível|Pneu/, 'sem o módulo, a área não aparece');
  assert.match(soOS, /openModalOS/);
  assert.doesNotMatch(montar(['os'], { nivel: () => false }), /openModalOS/, 'quem só consulta não abre OS');
  assert.doesNotMatch(montar(['os'], { _moduloSoLeitura: () => true }), /openModalOS/);
  assert.doesNotMatch(montar(['planos']), /fn-faixa|Pré-OS|Devolução|Pneu P1/);
  assert.doesNotMatch(montar(['emprestimos_lista']), /Pneu P1|leituras/);
  assert.doesNotMatch(montar(['pneus']), /Devolução/);
  assert.match(montar(['emprestimos_lista'], { _empRegistrosAtivos: () => [] }), /Nada para conferir/);
}
const mapa = extrair('_realtimeAtualizarTela');
for (const t of ['emprestimos_veiculos', 'pneus', 'pneus_sulcos']) assert.match(mapa, new RegExp(`\\b${t}: \\[[^\\]]*'painel'`), `${t} atualiza o Painel`);
console.log('painel-inicio OK');
