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
const db = { centros_custo: [
  { id: 1, codigo: '31201001', nome: 'CONTAS A PAGAR', tipo: 'analitica' },
  { id: 2, codigo: '31', nome: 'ADMINISTRAÇÃO', tipo: 'sintetica' },
  { id: 3, codigo: '312', nome: 'ADMINISTRAÇÃO/FINANCEIRO', tipo: 'sintetica' },
  { id: 4, codigo: '31201', nome: 'FINANCEIRO', tipo: 'sintetica' },
  { id: 5, codigo: '', nome: 'OFICINA' },
  { id: 6, codigo: '4', nome: 'COMERCIAL', tipo: 'sintetica' },
  { id: 7, codigo: '41', nome: 'DIRETORIA COMERCIAL', tipo: 'sintetica' },
  { id: 8, codigo: '99', nome: 'EXCLUÍDO', excluido: true },
] };
const f = new Function('db', `${extrair('_ccLancavel')}\n${extrair('_ccArvore')}\nreturn { _ccLancavel, _ccArvore };`)(db);
const arv = f._ccArvore();
assert.deepEqual(arv.map(r => r.c.codigo || r.c.nome), ['31', '312', '31201', '31201001', '4', '41', 'OFICINA'], 'ordem do plano, sem excluídos, antigos no fim');
assert.deepEqual(arv.map(r => r.nivel), [0, 1, 2, 3, 0, 1, 0]);
assert.deepEqual(arv.map(r => r.sint), [true, true, true, false, true, true, false]);
// grupos (sintéticos) não aparecem para lançamento; antigos sem tipo continuam
assert.equal(f._ccLancavel(db.centros_custo[1]), false);
assert.equal(f._ccLancavel(db.centros_custo[0]), true);
assert.equal(f._ccLancavel(db.centros_custo[4]), true);
// toda lista de seleção de centro de custo filtra os grupos
for (const m of html.matchAll(/centros_custo[^\n]{0,120}\.map\(c?c?x?=>`<option/g)) assert.match(m[0], /_ccLancavel/, m[0]);
assert.match(extrair('ccImprimir'), /<\\\/script>/);
assert.match(extrair('ccExportarExcel'), /'CENTRO DE CUSTO','SETOR','MÉTODO','DESCRIÇÃO','STATUS'/);
console.log('centros-custo-arvore OK');

// listas de seleção: "código — nome", em ordem de código, com busca por código
const g = new Function(`${extrair('_ccRotulo')}\n${extrair('_ccCmp')}\nreturn { _ccRotulo, _ccCmp };`)();
assert.equal(g._ccRotulo({ codigo: '31201001', nome: 'CONTAS A PAGAR' }), '31201001 — CONTAS A PAGAR');
assert.equal(g._ccRotulo({ codigo: '', nome: 'OFICINA' }), 'OFICINA');
assert.deepEqual([{ codigo: '', nome: 'OFICINA' }, { codigo: '61102018', nome: 'B' }, { codigo: '31201001', nome: 'A' }].sort(g._ccCmp).map(c => c.nome), ['A', 'B', 'OFICINA']);
assert.match(html, /const FM_CC_SELECTS = '#os_cc,#edt_cc,#ob_cc,#ce_cc,#mov_cc,#lav_cc,#desp_cc,select\[data-cc-busca\]';/);
for (const id of ['os_cc', 'edt_cc', 'ob_cc', 'ce_cc', 'mov_cc', 'lav_cc', 'desp_cc']) assert.ok(html.includes(`id="${id}"`), id);
assert.ok(!/centros_custo[^\n]{0,200}<option[^\n]{0,200}esc\((c|cc|x)\.nome/.test(html), 'todas as listas usam _ccRotulo');
console.log('busca por código OK');
