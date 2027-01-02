// Leitura de km/horas das preventivas: vem dos lançamentos com data, e número digitado errado não entra na conta.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
function extrair(nome) {
  const ini = html.search(new RegExp(`(^|\\n)(async )?function ${nome}\\(`));
  assert.ok(ini >= 0, `função ${nome} não encontrada no index.html`);
  let nivel = 0;
  for (let i = html.indexOf(') {', ini) >= 0 && html.indexOf(') {', ini) < html.indexOf('){', ini) ? html.indexOf(') {', ini) + 2 : html.indexOf('){', ini) + 1; i < html.length; i++) {
    if (html[i] === '{') nivel++;
    else if (html[i] === '}' && --nivel === 0) return html.slice(ini, i + 1).trim();
  }
  throw new Error(`chaves desbalanceadas em ${nome}`);
}
const constantes = ['LEITURA_MAXIMA', 'LEITURA_MAXIMA_H', 'LEITURA_MAX_DIA', 'TROCA_FOLGA'].map((n) => html.match(new RegExp(`const ${n}\\s*=.*`))[0]).join('\n');
const f = new Function(`${constantes}\n${['fmt', 'esc', '_eqTipoMedida', '_eqMedidas', '_isOSExcluida', '_osStatusCanon', '_osJsonArr', '_leituraUnidade', 'leiturasPorVeiculo',
  'leituraVeiculo', '_eqComLeitura', '_leituraAConferir', 'trocaSemRegistro'].map(extrair).join('\n')}; return { leiturasPorVeiculo, leituraVeiculo, _eqComLeitura, _leituraAConferir, trocaSemRegistro };`)();

const HOJE = '2027-01-02';
const km = (v) => ({ id: 1, placa: 'AAA1A11', tipo_medida: 'km', parametros: { km: v } });
const horas = (v) => ({ id: 1, placa: 'S3', tipo_medida: 'horas', parametros: { horas: v } });
const ler = (eq, l) => f.leituraVeiculo(eq, f.leiturasPorVeiculo([eq], l, HOJE).get('1'), HOJE);
const ab = (data, hodometro, extra) => ({ id: data + hodometro, equipamento_id: 1, data, hodometro, ...extra });
const os = (ini, v, fim, vf, extra) => ({ id: ini, numero: '0001', equipamento_id: 1, status: 'concluida', data_abertura: ini, hodometro: v, data_conclusao: fim, km_fechamento: vf, horimetro_fechamento: vf, ...extra });

// ── cada tipo de lançamento alimenta a leitura ──
assert.equal(ler(km(122579), { movs: [ab('2026-11-25', 171272), ab('2026-12-01', 171807)] }).valor, 171807, 'abastecimento');
assert.equal(ler(km(100), { os: [os('2026-12-02', 645129, '2026-12-03', 645933)] }).valor, 645933, 'OS fechada');
assert.equal(ler(km(100), { os: [os('2026-12-02', 645129, null, null, { status: 'aberta' })] }).valor, 645129, 'OS aberta');
assert.equal(ler(km(100), { emprestimos: [{ id: 1, veiculo_id: 1, data_saida: '2026-12-01', km_saida: 500, data_retorno: '2026-12-02', km_retorno: 740 }] }).valor, 740, 'empréstimo');
assert.equal(ler(km(100), { pneusMov: [{ id: 1, equipamento_id: 1, data: '2026-12-01', km: 900 }] }).valor, 900, 'pneu');
assert.equal(ler(horas(1), { os: [os('2026-12-02', 0, '2026-12-03', null, { horimetro_abertura: 3190, horimetro_fechamento: 3198 })] }).valor, 3198, 'horímetro');
const r1 = ler(km(100), { movs: [ab('2026-12-01', 200)] });
assert.deepEqual([r1.origem, r1.d, r1.un], ['abastecimento', '2026-12-01', 'km']);

// ── o que não conta ──
assert.equal(ler(km(100), { movs: [ab('2026-12-01', 200), ab('2026-12-02', 300, { excluido: true }), ab('2026-12-03', 400, { inconsistencia: 'pendente' }), ab('2029-10-09', 500)] }).valor, 200);
assert.equal(ler(km(100), { os: [os('2026-12-02', 200, null, null, { status: 'cancelada' })] }).valor, 100);
assert.deepEqual(ler(km(100), {}), { valor: 100, un: 'km', d: '', origem: 'cadastro', fora: [], duvida: null });

// ── número digitado errado não trava a preventiva (casos reais) ──
const s3 = ler(horas(31088), { os: [os('2026-11-25', 3160, '2026-11-25', 3160), { ...os('2026-11-26', 3171, '2026-11-27', 31088), id: 'erro' }, os('2026-12-02', 3190, '2026-12-03', 3190), os('2026-12-09', 3198, null, null)] });
assert.equal(s3.valor, 3198);
assert.deepEqual(s3.fora.map((x) => [x.id, x.v]), [['erro', 31088]]);
assert.equal(s3.duvida, null);
assert.equal(ler(km(1126074), { movs: [ab('2026-10-20', 1128450)], os: [os('2026-11-27', 1128450, null, null), os('2026-12-11', 112447, '2026-12-15', 112447)] }).valor, 1128450, 'faltou um dígito');
const pse = ler(km(2862140), { movs: [ab('2026-10-14', 138909)], os: [os('2026-10-30', 139236, '2026-11-02', 139236), os('2026-11-30', 2862140, '2026-11-30', 2862140)] });
assert.equal(pse.valor, 139236);
// valor desmentido por leituras menores continua fora quando é repetido depois
const qrw = ler(km(384654), { os: [os('2026-09-08', 394385, '2026-11-04', 394385), os('2026-12-23', 394385, null, null), os('2026-12-30', 394385, null, null)],
  movs: [ab('2026-09-20', 381000), ab('2026-10-01', 382629), ab('2026-10-09', 384027)] });
assert.equal(qrw.valor, 384654);
assert.match(f._leituraAConferir(qrw, []), /OS 0001\) marca 394\.385 km, fora do padrão/);
// leitura antiga repetida na OS não derruba o abastecimento
assert.equal(ler(horas(3188), { movs: [ab('2026-10-21', 3188)], os: [os('2026-07-20', 3145, '2026-07-24', 3145), os('2026-11-04', 3145, null, null)] }).valor, 3188);
// quando só há leitura impossível, pede conferência
assert.match(f._leituraAConferir(ler(km(3736020), { movs: [ab('2026-04-15', 1), ab('2026-08-19', 3736020)], os: [os('2026-11-26', 3736020, '2026-11-27', 3736020)] }), []), /alta demais/);
assert.match(f._leituraAConferir(ler(horas(1), {}), [{ ultimo_horas: 256 }]), /Última troca foi com 256 h/);
// cadastro corrigido à mão, pouco acima do último lançamento, vale
assert.deepEqual([ler(km(1500), { movs: [ab('2026-12-01', 1000)] }).valor, ler(km(1500), { movs: [ab('2026-12-01', 1000)] }).origem], [1500, 'cadastro']);

// ── a leitura não altera o cadastro ──
const eq = km(100), copia = f._eqComLeitura(eq, { un: 'km', valor: 999 });
assert.equal(copia.parametros.km, 999);
assert.equal(eq.parametros.km, 100);

// ── troca feita na OS e não registrada na preventiva ──
const leitura = { un: 'km', valor: 458603, fora: [] }, planos = [{ ultimo_km: 406700 }, { ultimo_km: 0 }];
const troca = (o) => f.trocaSemRegistro(planos, [os('2026-11-14', 456027, '2026-11-14', 456027, o)], leitura)?.v;
assert.equal(troca({ itens: [{ descricao: 'TROCA GERAL DO ÓLEO LUBRIFICANTE', status_exec: 'executado' }] }), 456027);
assert.equal(troca({ descricao: 'PINTURA / TROCA DE FILTRO' }), 456027, 'sem itens, vale a descrição');
assert.equal(troca({ itens: [{ descricao: 'TROCA DE OLEO', status_exec: 'nao_executado' }] }), undefined);
assert.equal(troca({ descricao: 'COMPLETAR OLEO / VERIFICAR TROCA DE OLEO / TROCA DO FILTRO DE CABINE' }), undefined);
assert.equal(troca({ descricao: 'TROCA DE OLEO', status: 'aberta' }), undefined);
assert.equal(troca({ descricao: 'TROCA DE OLEO', km_fechamento: 406900 }), undefined, 'já registrada');

// ── telas ligadas à leitura calculada ──
for (const nome of ['renderPlanos', 'gerarOSPreventivas', 'openModalExecPlano', 'openModalRegistrarPlano']) assert.match(extrair(nome), /_eqAtual\(|_leituraDoVeiculo\(/, nome);
assert.match(extrair('_pfrTrocaTxt'), /nivel\('operador'\)/, 'só operador registra');
assert.match(extrair('_pfrOsLink'), /_moduloLiberado\('os'\)/);

console.log('preventivas-leitura OK');
