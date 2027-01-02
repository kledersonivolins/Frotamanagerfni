import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
function extrair(nome) {
  const ini = html.search(new RegExp(`(^|\\n)(async )?function ${nome}\\(`));
  assert.ok(ini >= 0, `função ${nome} não encontrada no index.html`);
  let nivel = 0;
  for (let i = html.indexOf('{', html.indexOf(')', ini)); i < html.length; i++) {
    if (html[i] === '{') nivel++;
    else if (html[i] === '}' && --nivel === 0) return html.slice(ini, i + 1).trim();
  }
  throw new Error(`chaves desbalanceadas em ${nome}`);
}
const constante = (n) => { const m = html.match(new RegExp(`const ${n}\\s*=\\s*(\\d+)`)); assert.ok(m, n); return `const ${n}=${m[1]};`; };
const codigo = ['PLANO_LIM_ATENCAO', 'PLANO_LIM_VENCENDO', 'LEITURA_MAXIMA', 'LEITURA_MAXIMA_H', 'COMB_PRECO_MAX_LITRO', 'COMB_VALOR_MIN_CONFERIR'].map(constante).join('') + ['LEITURA_MAX_DIA', 'TROCA_FOLGA'].map((n) => html.match(new RegExp(`const ${n} = .*`))[0]).join('\n') + '\n'
  + ['fmt', 'esc', '_eqTipoMedida', '_eqMedidas', 'calcPlanoStatus', '_planoSemRegistro', 'planoSituacao',
    '_isOSExcluida', '_osStatusCanon', '_isPreOS', '_osJsonArr', '_leituraUnidade', 'leiturasPorVeiculo', 'leituraVeiculo', '_eqComLeitura', 'trocaSemRegistro', '_leituraAConferir', 'planosFrota', '_combAConferir', 'painelCombustivel'].map(extrair).join('\n');
const f = new Function(`${codigo}; return { planosFrota, _combAConferir, painelCombustivel };`)();

// ── situação do veículo ──
const eq = (id, km, extra) => ({ id, placa: `P${id}`, tipo_medida: 'km', parametros: { km }, ...extra });
const plano = (equipamento_id, ultimo_km, intervalo_km = 10000, extra) => ({ id: `${equipamento_id}-${ultimo_km}-${intervalo_km}`, equipamento_id, ultimo_km, intervalo_km, ...extra });
const eqs = [
  eq(1, 458603), eq(2, 158583), eq(3, 2862140), eq(4, 100000), eq(5, 289526), eq(6, 50000),
  { id: 7, placa: 'S3', tipo_medida: 'horas', parametros: { horas: 31088 } },
  { id: 8, placa: 'GROOVE', tipo_medida: 'horas', parametros: { horas: 1 } },
  { id: 9, placa: 'RE-01', tipo_medida: 'horas', parametros: { horas: 4790 } },
  { id: 10, placa: 'VAZIO' },
];
const planos = [
  plano(1, 406700), plano(1, 455000), plano(1, 440000),
  plano(2, 148661), plano(3, 138167), plano(4, 95000), plano(4, 0), plano(5, 0),
  { id: 'a', equipamento_id: 7, ultimo_horas: 2471, intervalo_horas: 750 },
  { id: 'b', equipamento_id: 8, ultimo_horas: 256, intervalo_horas: 500 },
  { id: 'c', equipamento_id: 9, ultimo_horas: 4089, intervalo_horas: 500 },
  plano(6, 1000, 10000, { excluido: true }), plano(6, 1000, 10000, { ativo: false }),
];
const movs = [
  { id: 1, equipamento_id: 7, data: '2026-10-29', hodometro: 3080 },
  { id: 2, equipamento_id: 7, data: '2026-08-04', hodometro: 19809000 },      // antigo e maior: não vale
  { id: 3, equipamento_id: 9, data: '2026-07-21', hodometro: 1261470000 },    // erro é do abastecimento
  { id: 4, equipamento_id: 4, data: '2026-07-21', hodometro: 99000 },
  { id: 5, equipamento_id: 4, data: '2026-07-22', hodometro: 10, excluido: true },
];
const r = Object.fromEntries(f.planosFrota(eqs, planos, { movs }, '2026-12-31').map((x) => [x.eq.id, x]));
assert.equal(r[1].estado, 'vencida');
assert.equal(r[1].vencidos, 2);
assert.equal(r[1].item.p.ultimo_km, 406700, 'item mais atrasado primeiro');
assert.equal(r[1].faltam, '−41.903 km');
assert.equal(r[2].estado, 'proxima');
assert.equal(r[2].faltam, '78 km');
assert.equal(r[3].estado, 'conferir');
assert.equal(r[4].estado, 'em_dia');
assert.equal(r[4].semRegistro, 1);
assert.equal(r[5].estado, 'sem_registro');
assert.equal(r[6].estado, 'sem_plano', 'plano excluído ou inativo não conta');
assert.equal(r[7].leitura, 3080, 'cadastro digitado errado (31.088) perde para o abastecimento');
assert.equal(r[7].origem, 'abastecimento');
assert.equal(r[7].estado, 'em_dia');
assert.equal(r[8].estado, 'conferir');
assert.equal(r[9].estado, 'vencida', 'abastecimento digitado errado não derruba a leitura do veículo');
assert.equal(r[10].estado, 'sem_plano');
assert.deepEqual(f.planosFrota(eqs, planos, { movs }, '2026-12-31').slice(0, 2).map((x) => x.eq.id), [1, 9], 'mais atrasado no topo');
assert.deepEqual(f.planosFrota([], [], {}, '2026-12-31'), []);

// ── combustível ──
assert.equal(f._combAConferir({ litros: 115, valor: 124596.75 }), true);
assert.equal(f._combAConferir({ litros: 3, valor: 357 }), false);
assert.equal(f._combAConferir({ litros: 5000, valor: 27960 }), false);
const c = f.painelCombustivel([
  { equipamento_id: 1, data: '2026-08-12', litros: 115, valor: 124596.75 },
  { equipamento_id: 1, data: '2026-08-13', litros: 100, valor: '700' },
  { equipamento_id: 2, data: '2026-12-03', litros: 100, valor: 900 },
  { equipamento_id: 2, data: '2026-12-02', litros: 10, valor: 100, excluido: true },
  { equipamento_id: 2, data: '2026-06-30', litros: 10, valor: 100 },
], '2026-12-31');
assert.deepEqual(c.meses.map((m) => [m.ym, m.valor]), [['2026-07', 0], ['2026-08', 700], ['2026-09', 0], ['2026-10', 0], ['2026-11', 0], ['2026-12', 900]]);
assert.deepEqual(c.top, [{ id: '2', valor: 900 }, { id: '1', valor: 700 }]);
assert.equal(c.conferir.length, 1);
assert.equal(c.ultimaData, '2026-12-03');
assert.deepEqual(f.painelCombustivel([], '2027-01-01').meses.map((m) => m.ym), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);

// ── permissão: o Painel vale para quem já tem um dos módulos que ele resume ──
const lib = (usuario) => new Function('currentUser', 'nivel', '_empPaginaPermitida', `${extrair('_getModulosLiberados')};${extrair('_moduloLiberado')}; return _moduloLiberado('painel');`)(
  usuario, () => usuario.nivel !== 'visualizador', () => true);
assert.equal(lib({ nivel: 'operador' }), true);
assert.equal(lib({ nivel: 'visualizador' }), false);
assert.equal(lib({ nivel: 'operador', modulos_liberados: ['os'] }), true);
assert.equal(lib({ nivel: 'operador', modulos_liberados: { combustivel: 'visualizar' } }), true);
assert.equal(lib({ nivel: 'operador', modulos_liberados: ['emprestimos_lista'] }), false);

// ── ligações da tela ──
assert.match(html, /painel: renderPainelInicio/);
assert.match(html, /\{ page:'painel',/);
assert.match(extrair('renderPlanos'), /if\(!window\._filtPlanoEq\) return renderPlanosFrota\(\);/);
const tema = html.slice(html.indexOf('<style id="theme-obra-3d">'));
assert.ok(!/#f0a500|#ffbe2e|#b97c00|240,\s*165,\s*0/i.test(tema), 'amarelo antigo ainda no tema');

console.log('painel-preventivas OK');
