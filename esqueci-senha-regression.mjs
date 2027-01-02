import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');

// Funções do bloco "ESQUECI SENHA" são fechadas por "}" no início da linha.
function functionSource(name) {
  const m = html.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}`, 'm'));
  assert.ok(m, `função ${name} deve existir`);
  return m[0];
}

// ── leitura do link ──
const ler = vm.runInNewContext(`${functionSource('_linkSenhaLer')};_linkSenhaLer`, { URLSearchParams });
const ok = ler('?reset=1', '#access_token=A&refresh_token=R&type=recovery');
assert.equal(ok.tipo, 'recuperar');
assert.equal(ok.access_token, 'A');
assert.equal(ok.refresh_token, 'R');
assert.equal(ler('', '#access_token=A&refresh_token=R&type=recovery').tipo, 'recuperar', 'vale mesmo sem ?reset=1');
assert.equal(ler('', '#error=access_denied&error_code=otp_expired').tipo, 'vencido');
assert.equal(ler('?reset=1', '#error=server_error&error_code=unexpected').tipo, 'vencido');
assert.equal(ler('', ''), null);
assert.equal(ler('?reset=1', ''), null);
assert.equal(ler('', '#access_token=A&refresh_token=R&type=magiclink'), null, 'outro tipo de link não troca senha');
assert.equal(ler('', '#access_token=A&type=recovery'), null, 'link incompleto não abre sessão');

// ── início do sistema ──
const init = functionSource('sbInit');
assert.match(init, /_linkSenhaLer\(/, 'sbInit lê o link de senha');
assert.ok(init.indexOf('_linkSenhaLer(') < init.indexOf("localStorage.getItem('fm_session')"), 'o link vem antes da sessão salva');
assert.match(init, /if\(!_recuperando\) await _sb\.auth\.signOut\(\)/, 'o início não encerra a sessão do link');

// ── gravação ──
function cenario({ authErro = null, rpc = { data: true, error: null } } = {}) {
  const el = { nova_senha1: { value: 'nova-senha' }, nova_senha2: { value: 'nova-senha' }, nova_senha_erro: { style: {}, textContent: '' }, btnNovaSenha: {}, ovNovaSenha: { remove() { log.push('fecha'); } } };
  const log = [];
  const ctx = vm.createContext({
    _sbTenant: 'oficinafni', document: { getElementById: id => el[id] }, showToastLogin: m => log.push('aviso:' + m),
    _sb: {
      auth: {
        async updateUser({ password }) { log.push('auth:' + password); return { data: { user: { id: 'uid-1' } }, error: authErro }; },
        async signOut() { log.push('sair'); }
      },
      from: t => ({ update: v => { const f = []; const q = { eq(c, x) { f.push(c + '=' + x); return q; }, then(r) { log.push(`${t}:${JSON.stringify(v)}:${f.join('&')}`); r({ error: null }); } }; return q; } }),
      async rpc(n, p) { log.push(`${n}:${p.p_tenant}:${p.p_senha_atual}:${p.p_nova_senha}`); return rpc; }
    }
  });
  vm.runInContext(['_erroNovaSenha', '_guardarSenhaCadastro', '_salvarNovaSenha'].map(functionSource).join('\n'), ctx);
  return { ctx, el, log };
}

let c = cenario();
await c.ctx._salvarNovaSenha();
assert.deepEqual(c.log.slice(0, 5), [
  'auth:nova-senha',
  'usuarios:{"password":"nova-senha"}:tenant=oficinafni&auth_user_id=uid-1',
  'fm_alterar_minha_senha:oficinafni:nova-senha:nova-senha', // troca o texto pela versão protegida
  'sair', 'fecha'
]);

c = cenario({ rpc: { data: false, error: null } });
await c.ctx._salvarNovaSenha();
assert.ok(c.log.includes('usuarios:{"password":""}:tenant=oficinafni&auth_user_id=uid-1'), 'sem proteção, a senha em texto é apagada');

c = cenario({ authErro: { message: 'New password should be different from the old password.' } });
await c.ctx._salvarNovaSenha();
assert.deepEqual(c.log, ['auth:nova-senha'], 'se o login seguro recusa, nada mais é gravado');
assert.match(c.el.nova_senha_erro.textContent, /diferente da antiga/);
assert.equal(c.el.btnNovaSenha.disabled, false);

c = cenario(); c.el.nova_senha2.value = 'outra';
await c.ctx._salvarNovaSenha();
assert.deepEqual(c.log, [], 'senhas diferentes não gravam');
c = cenario(); c.el.nova_senha1.value = c.el.nova_senha2.value = '123';
await c.ctx._salvarNovaSenha();
assert.deepEqual(c.log, [], 'senha curta não grava');

console.log('esqueci-senha: OK');
