import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');

function extrair(nome) {
  const ini = html.search(new RegExp(`(^|\\n)(async )?function ${nome}\\(`));
  assert.ok(ini >= 0, `função ${nome} não encontrada no index.html`);
  const abre = html.indexOf('{', html.indexOf(')', ini));
  let nivel = 0;
  for (let i = abre; i < html.length; i++) {
    const c = html[i];
    if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) return html.slice(ini, i + 1).trim();
  }
  throw new Error(`chaves desbalanceadas em ${nome}`);
}
function constante(nome) {
  const ini = html.indexOf(`const ${nome} =`);
  assert.ok(ini >= 0, `const ${nome} não encontrada`);
  return html.slice(ini, html.indexOf(';\n', ini) + 1);
}

// ── registro da página ──
assert.match(html, /\{ page:'painel_os_abertas', icon:'fa-display', label:'Painel da Oficina', min:'visualizador' \}/, 'menu');
assert.match(html, /painel_os_abertas: renderPainelOSAbertas,/, 'rota');
assert.match(html, /\["painel_os_abertas",\s+"Painel da Oficina"\]/, 'lista de permissões');
assert.match(html, /paginas: \['os','manutencao','planos','painel_pcm','painel_os_abertas',/, 'grupo Manutenção / OS');
assert.match(html, /ordens_servico: \['os','dashboard','painel_os_abertas'\]/, 'atualiza quando OS muda');
assert.match(extrair('_moduloLiberado'), /page==='painel_os_abertas'(?: \|\| page==='painel_frota'\))? \? 'os'/, 'quem tem OS liberado vê o painel');

// ── lógica ──
const nomes = ['esc', 'fmtDt', '_poaStatus', '_poaDiasEntre', '_poaMecanico', '_poaNivel', '_poaLista', '_poaCardHTML', '_poaGradeHTML', '_poaLegendaHTML'];
const fontes = nomes.filter(n => n !== 'esc' && n !== 'fmtDt').map(extrair).join('\n');
const ctx = new Function('db', `
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtDt = d => d ? String(d).slice(8,10)+'/'+String(d).slice(5,7)+'/'+String(d).slice(0,4) : '';
  const today = () => '2026-12-01';
  ${constante('POA_STATUS')}
  ${fontes}
  return { _poaStatus, _poaDiasEntre, _poaMecanico, _poaNivel, _poaLista, _poaCardHTML, _poaGradeHTML };
`);
const db = {
  empresas: [{ id: 1, nome: 'FERRO NORTE INDUSTRIAL' }, { id: 2, nome: 'TELA NORTE' }],
  equipamentos: [{ id: 11, placa: 'QRP4785', modelo: 'FH 540', empresa_id: 1 }, { id: 13, placa: 'PRT1A23', modelo: '320', empresa_id: 2 }],
  apontamentos: [{ os_id: 3, mecanico_nome: 'ADRIANO' }, { os_id: 3, mecanico_nome: 'KAIKE' }, { os_id: 3, mecanico_nome: 'ADRIANO' }],
  ordens_servico: []
};
const t = ctx(db);
assert.equal(t._poaDiasEntre('2026-11-30', '2026-12-01'), 1);
assert.equal(t._poaDiasEntre('2026-02-27', '2026-03-01'), 2);
assert.equal(t._poaDiasEntre('', '2026-12-01'), 0);
assert.equal(t._poaStatus({ status: 'Pre-OS' }), 'pre_os');
assert.equal(t._poaMecanico({ id: 3 }), 'ADRIANO, KAIKE');
assert.equal(t._poaMecanico({ id: 3, mecanico_os: 'SAMUEL' }), 'SAMUEL');

const os = [
  { id: 1, numero: '0319', status: 'aberta', equipamento_id: 11, data_abertura: '2026-11-30', data_previsao: '2026-12-03' },
  { id: 2, numero: '0318', status: 'pre_os', equipamento_id: 13, data_abertura: '2026-12-01' },
  { id: 3, numero: '0315', status: 'em_andamento', equipamento_id: 11, data_abertura: '2026-11-26', data_previsao: '2026-11-29' },
  { id: 4, numero: '0290', status: 'oficina_externa', equipamento_id: 13, data_abertura: '2026-11-11' },
  { id: 5, numero: '0200', status: 'concluida', equipamento_id: 13, data_abertura: '2026-10-01' },
  { id: 6, numero: '0100', status: 'cancelada', equipamento_id: 13, data_abertura: '2026-10-01' },
  { id: 7, numero: '0250', status: 'aberta', equipamento_id: 11, data_abertura: '2026-11-27' }
];
let l = t._poaLista(os, {}, '2026-12-01');
assert.deepEqual(l.map(r => r.numero), ['0290', '0315', '0250', '0319', '0318'], 'só abertas, mais antigas primeiro');
const por = Object.fromEntries(l.map(r => [r.numero, r]));
assert.equal(por['0290'].dias, 20); assert.equal(por['0290'].nivel, 'critico');
assert.equal(por['0315'].atraso, 2); assert.equal(por['0315'].nivel, 'critico', 'previsão vencida é crítico mesmo com 5 dias');
assert.equal(por['0250'].nivel, 'alerta');
assert.equal(por['0319'].nivel, 'ok'); assert.equal(por['0319'].atraso, 0);
assert.equal(por['0318'].empresa, 'TELA NORTE');
assert.equal(t._poaLista(os, { empresa: '2' }, '2026-12-01').length, 2, 'filtro por empresa (via equipamento)');
assert.equal(t._poaLista(os, { status: ['pre_os'] }, '2026-12-01').length, 1, 'filtro por status');

const card = t._poaCardHTML(por['0315'], false);
assert.match(card, /OS #0315/); assert.match(card, /Atrasada 2 dias/); assert.match(card, /ADRIANO, KAIKE/);
assert.match(card, /poaVerOS\('3'\)/, 'clique abre a OS');
assert.doesNotMatch(t._poaCardHTML(por['0315'], true), /poaVerOS/, 'no modo TV não tem clique');
assert.match(t._poaGradeHTML([], false), /Nenhuma OS aberta/);

// modo TV: atualiza sozinho e limpa ao sair
assert.match(extrair('poaModoTV'), /setInterval\(\(\)=>_poaTVAtualizar\(true\), POA_ATUALIZA_MS\)/);
assert.match(extrair('_poaTVAtualizar'), /\['ordens_servico','movimentos_combustivel'\]/);
assert.match(extrair('_poaTVAtualizar'), /'planos_manutencao','equipamentos'/);
assert.match(extrair('poaSairTV'), /clearInterval\(window\._poaTVTimer\)/);


// ── preventivas e abastecimento no mesmo painel ──
assert.match(html, /movimentos_combustivel: \['combustivel','dashboard','painel_os_abertas'\]/);
assert.match(html, /planos_manutencao: \['planos','painel_os_abertas'\]/);
for (const fn of ['renderPainelOSAbertas', '_poaTVConteudo']) {
  const b = extrair(fn);
  assert.match(b, /_poaPreventivas\(f\)/, fn + ' usa preventivas');
  assert.match(b, /_poaAbastecimento\(f\)/, fn + ' usa abastecimento');
  assert.match(b, /_poaPrevHTML\(prev,/); assert.match(b, /_poaAbastHTML\(ab,/); assert.match(b, /_poaResumoHTML\(lista, prev, ab,/);
}
assert.match(extrair('_poaPreventivas'), /_pcmAnalisar\(/, 'mesma análise do Painel PCM');
const ctx2 = new Function('db', '_pcmAnalisar', '_pcmRotulo', '_pcmSaldoTxt', '_combAnomaliasConsumo', `
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtDt = d => d ? String(d).slice(8,10)+'/'+String(d).slice(5,7)+'/'+String(d).slice(0,4) : '';
  ${constante('POA_PREV_NIVEIS')}
  ${['_poaEqDaEmpresa','_poaPreventivas','_poaAbastecimento','_poaFmtL','_poaPrevHTML','_poaAbastHTML'].map(extrair).join('\n')}
  return { _poaPreventivas, _poaAbastecimento, _poaPrevHTML, _poaAbastHTML };
`);
const db2 = {
  equipamentos: [{ id: 11, placa: 'QRP4785', modelo: 'FH 540', empresa_id: 1 }, { id: 13, placa: 'PRT1A23', modelo: '320', empresa_id: 2 }],
  movimentos_combustivel: [
    { id: 1, equipamento_id: 11, data: '2026-12-01', hora: '08:00', litros: 400 },
    { id: 2, equipamento_id: 11, data: '2026-11-28', litros: 150.4 },
    { id: 3, equipamento_id: 13, data: '2026-12-01', litros: 80, inconsistencia: 'pendente' },
    { id: 4, equipamento_id: 13, data: '2026-11-20', litros: 999 },
    { id: 5, equipamento_id: 11, data: '2026-12-01', litros: 50, excluido: true },
    { id: 6, equipamento_id: 11, data: '2026-12-01', litros: 70, inconsistencia: 'rejeitado' }
  ]
};
const pcm = () => ({ rows: [
  { eq: db2.equipamentos[0], nivel: 'vencida', pior: { p: { descricao: 'Troca de óleo do motor' }, s: {}, proj: { dias: 0, data: '2026-12-01' } }, itens: [{ nivel: 'vencida' }, { nivel: 'vencendo' }], osAbertas: [] },
  { eq: db2.equipamentos[1], nivel: 'em_dia', pior: { p: {}, s: {} }, itens: [{ nivel: 'em_dia' }], osAbertas: [] }
] });
const t2 = ctx2(db2, pcm, n => n.toUpperCase(), () => '−500 km', () => []);
const hoje = new Date('2026-12-01T15:00:00');
const ab = t2._poaAbastecimento({}, hoje);
assert.equal(ab.hojeLitros, 480, 'hoje soma 400 + 80 (sem excluído/rejeitado)');
assert.equal(ab.hojeQtd, 2);
assert.equal(ab.semanaLitros, 630, '7 dias: 400 + 150,4 + 80 (20/11 fica fora)');
assert.equal(ab.pendentes, 1);
assert.equal(ab.ultimos[0].eq.placa, 'QRP4785');
assert.equal(ab.top[0].eq.placa, 'QRP4785');
assert.equal(t2._poaAbastecimento({ empresa: '2' }, hoje).hojeLitros, 80, 'filtro por empresa');
const pv = t2._poaPreventivas({}, hoje);
assert.equal(pv.lista.length, 1, 'só vencidas/vencendo/atenção');
assert.equal(pv.resumo.vencida, 1); assert.equal(pv.resumo.em_dia, 1);
assert.equal(pv.lista[0].itensCriticos, 2);
assert.equal(t2._poaPreventivas({ empresa: '2' }, hoje).lista.length, 0);
const ph = t2._poaPrevHTML(pv, false);
assert.match(ph, /QRP4785/); assert.match(ph, /Troca de óleo do motor/); assert.match(ph, /\+1 item/); assert.match(ph, /Sem OS aberta/); assert.match(ph, /já vencida/);
assert.match(t2._poaAbastHTML(ab, true), /480 L/);
assert.match(t2._poaPrevHTML({ lista: [], resumo: {} }, false), /Nenhuma preventiva vencida/);

console.log('painel de OS abertas OK');
