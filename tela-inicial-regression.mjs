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
const constante = (nome) => html.match(new RegExp(`const ${nome} = [^;]*;`))[0];

// depois do login abre a primeira página que a pessoa pode ver (Painel, se tiver), nunca uma fixa
const fim = extrair('_finalizarLogin');
assert.match(fim, /loadPage\(_fmEnxutoInicial\(\)\)/);
assert.doesNotMatch(fim, /loadPage\('os'\)/, 'login não abre OS para quem não tem OS');

const inicial = (currentUser) => new Function('currentUser', `
  ${constante('NIVEIS')}
  const FM_PORTARIA_OCULTA = true;
  const _empPaginaPermitida = () => true;
  ${['nivel', '_getModulosLiberados', '_fmPaginaOculta', '_moduloLiberado', '_fmEnxutoInicial'].map(extrair).join('\n')}
  const pg = _fmEnxutoInicial();
  return { pg, pode: _moduloLiberado(pg) };`)(currentUser);

assert.equal(inicial({ nivel: 'super' }).pg, 'painel');
assert.equal(inicial({ nivel: 'admin' }).pg, 'painel');
assert.equal(inicial({ nivel: 'operador' }).pg, 'painel');
assert.equal(inicial({ nivel: 'operador', modulos_liberados: { os: 'editar' } }).pg, 'painel');

// quem tem um módulo só cai nele, e sempre numa página que consegue abrir
for (const pg of ['emprestimos_lista', 'emprestimos_novo', 'emprestimos_agenda', 'emprestimos_historico', 'lavagem', 'pneus', 'modelos_pneus']) {
  for (const mods of [{ [pg]: 'editar' }, [pg]]) {
    const r = inicial({ nivel: 'operador', modulos_liberados: mods });
    assert.deepEqual(r, { pg, pode: true }, `só ${pg} (${Array.isArray(mods) ? 'lista' : 'objeto'})`);
  }
}
console.log('tela-inicial OK');
