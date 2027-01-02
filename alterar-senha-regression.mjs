import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');

function functionSource(name) {
  const functionStart = html.indexOf(`function ${name}(`);
  assert.notEqual(functionStart, -1, `função ${name} deve existir`);
  const start = html.slice(Math.max(0, functionStart - 6), functionStart) === 'async '
    ? functionStart - 6 : functionStart;
  const brace = html.indexOf('{', start);
  let depth = 0, quote = null, escaped = false, templateDepth = 0;
  for (let i = brace; i < html.length; i += 1) {
    const ch = html[i], next = html[i + 1];
    if (escaped) { escaped = false; continue; }
    if (quote) {
      if (ch === '\\') { escaped = true; continue; }
      if (quote === '`' && ch === '$' && next === '{') { templateDepth += 1; i += 1; continue; }
      if (quote === '`' && templateDepth > 0) {
        if (ch === '{') templateDepth += 1;
        if (ch === '}') templateDepth -= 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '/' && next === '/') { i = html.indexOf('\n', i); continue; }
    if (ch === '/' && next === '*') { i = html.indexOf('*/', i + 2) + 1; continue; }
    if (ch === '{') depth += 1;
    if (ch === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`fim da função ${name} não encontrado`);
}

const state = { authPassword: 'senha-antiga', cadastro: '', log: [], erroLogin: null, erroTroca: null };
const context = vm.createContext({
  console,
  currentUser: { id: 10, username: 'usuario', email: 'usuario@empresa.com', auth_user_id: 'auth-10' },
  _sbTenant: 'oficinafni',
  _sbMode: 'supabase',
  _sb: {
    auth: {
      async signInWithPassword({ email, password }) {
        if (state.erroLogin) return { data: null, error: state.erroLogin };
        return email === 'usuario@empresa.com' && password === state.authPassword
          ? { data: { user: { id: 'auth-10' } }, error: null }
          : { data: null, error: { message: 'Invalid login credentials', status: 400 } };
      },
      async updateUser({ password }) {
        if (state.erroTroca) return { data: null, error: state.erroTroca };
        state.authPassword = password;
        return { data: { user: { id: 'auth-10' } }, error: null };
      }
    },
    from: tabela => ({ update: v => {
      const f = [];
      const q = { eq(c, x) { f.push(`${c}=${x}`); return q; }, then(ok) { state.log.push(`${tabela}:${f.join('&')}`); state.cadastro = v.password; ok({ error: null }); } };
      return q;
    } }),
    // igual ao banco: cadastro sem senha responde false; quando confere, guarda protegida
    async rpc(name, params) {
      assert.equal(name, 'fm_alterar_minha_senha');
      const guardada = state.cadastro.replace(/^\$2/, '');
      if (!guardada || params.p_senha_atual !== guardada) return { data: false, error: null };
      state.cadastro = '$2' + params.p_nova_senha;
      return { data: true, error: null };
    }
  }
});

for (const name of ['_validarTrocaSenha', '_erroNovaSenha', '_erroSenhaAtual', '_guardarSenhaCadastro', '_trocarSenhaLogado']) {
  vm.runInContext(functionSource(name), context);
}

assert.equal(context._validarTrocaSenha('', 'abcdef', 'abcdef'), 'Informe sua senha atual.');
assert.equal(context._validarTrocaSenha('antiga', '12345', '12345'), 'A nova senha deve ter no mínimo 6 caracteres.');
assert.equal(context._validarTrocaSenha('antiga', 'abcdef', 'abcdeg'), 'A confirmação da nova senha não confere.');
assert.equal(context._validarTrocaSenha('abcdef', 'abcdef', 'abcdef'), 'A nova senha deve ser diferente da senha atual.');
assert.equal(context._validarTrocaSenha('antiga', 'abcdef', 'abcdef'), '');

let result = await context._trocarSenhaLogado('senha-errada', 'senha-nova');
assert.deepEqual({ ...result }, { ok: false, mensagem: 'Senha atual incorreta.' }, 'senha atual incorreta deve impedir a alteração');
assert.equal(state.authPassword, 'senha-antiga');
assert.deepEqual(state.log, [], 'nada é gravado com a senha atual errada');

state.erroLogin = { message: 'Failed to fetch' };
result = await context._trocarSenhaLogado('senha-antiga', 'senha-nova');
assert.match(result.mensagem, /internet/, 'falha de conexão não é senha errada');
state.erroLogin = { message: 'Request rate limit reached', status: 429 };
assert.match((await context._trocarSenhaLogado('senha-antiga', 'senha-nova')).mensagem, /Muitas tentativas/);
state.erroLogin = null;

state.erroTroca = { message: 'Password should contain at least one character' };
result = await context._trocarSenhaLogado('senha-antiga', 'senha-nova');
assert.equal(result.ok, false);
assert.match(result.mensagem, /Senha fraca/);
assert.deepEqual(state.log, [], 'se o acesso seguro recusa a senha nova, o cadastro não muda');
state.erroTroca = null;

// cadastro sem cópia da senha (a maioria das contas): antes respondia "Senha atual incorreta"
result = await context._trocarSenhaLogado('senha-antiga', 'senha-nova');
assert.equal(result.ok, true, 'conta sem cópia da senha no cadastro também troca');
assert.equal(state.authPassword, 'senha-nova', 'senha do Supabase Auth deve ser alterada');
assert.equal(state.cadastro, '$2senha-nova', 'a cópia fica protegida, nunca em texto');
assert.ok(state.log.every(l => l === 'usuarios:tenant=oficinafni&auth_user_id=auth-10'), 'só o próprio usuário');

state.cadastro = 'outra-antiga';
assert.equal((await context._trocarSenhaLogado('senha-nova', 'senha-3')).ok, true, 'cópia desatualizada não impede a troca');
assert.equal(state.cadastro, '$2senha-3');

context.currentUser = { id: 20, username: 'legado', email: null, auth_user_id: null };
state.cadastro = 'legado-antiga';
assert.equal((await context._trocarSenhaLogado('errada', 'legado-nova')).ok, false);
result = await context._trocarSenhaLogado('legado-antiga', 'legado-nova');
assert.equal(result.ok, true, 'usuário legado logado também deve trocar a própria senha');
assert.equal(state.cadastro, '$2legado-nova');

console.log('PASS: usuário logado altera somente a própria senha com validação e sincronização.');
