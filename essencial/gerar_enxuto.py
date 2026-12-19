import re,sys
# Gera o FrotaManager Essencial a partir do index.html de producao (build na Vercel)
src,dst=sys.argv[1],sys.argv[2]
h=open(src,encoding='utf8').read()
def sub1(old,new,s,count=1):
    n=s.count(old)
    assert n>=1, ('não achei',old[:80])
    return s.replace(old,new,count)

# 1) título
h=sub1('<title>FrotaManager Pro</title>','<title>FrotaManager Essencial</title>',h)

# 2) MENU só com os 4 módulos
i=h.index('const MENU = [')
j=h.index('// ── SISTEMA DE PERMISSÕES UNIFICADO ──',i)
novo_menu='''const MENU = [
  // FrotaManager Essencial: só Preventivas, Ordens de Serviço, Abastecimentos e Empréstimos
  { section:'Manutenção', items:[
    { page:'planos', icon:'fa-calendar-check', label:'Preventivas', min:'operador' },
    { page:'os', icon:'fa-clipboard-list', label:'Ordens de Serviço', min:'operador' },
  ]},
  { section:'Abastecimento', items:[
    { page:'combustivel', icon:'fa-gas-pump', label:'Abastecimentos', min:'operador' },
  ]},
  { section:'Empréstimos', items:[
    { page:'emprestimos_lista',      icon:'fa-car-side',       label:'Solicitações',       min:'operador' },
    { page:'emprestimos_novo',       icon:'fa-plus-circle',    label:'Nova Solicitação',   min:'operador' },
    { page:'emprestimos_agenda',     icon:'fa-calendar-alt',   label:'Agenda de Veículos', min:'operador' },
    { page:'emprestimos_historico',  icon:'fa-history',        label:'Histórico',          min:'visualizador' },
  ]},
  { section:'', items:[{ page:'logout', icon:'fa-sign-out-alt', label:'Sair', min:'visualizador' }] }
];

// Páginas que existem nesta versão enxuta; qualquer outra cai na primeira liberada
const FM_ENXUTO_PAGINAS = ['os','planos','combustivel','emprestimos_lista','emprestimos_novo',
  'emprestimos_agenda','emprestimos_historico','emprestimos_checklist'];
function _fmEnxutoInicial(){
  const ordem = ['os','planos','combustivel','emprestimos_lista','emprestimos_historico'];
  for(const p of ordem){ try{ if(!currentUser || _moduloLiberado(p)) return p; }catch(e){} }
  return 'os';
}

'''
h=h[:i]+novo_menu+h[j:]

# 3) guarda no roteador
h=sub1("function loadPage(pg){\n  window._currentPage = pg;",
       "function loadPage(pg){\n  if(pg !== 'logout' && !FM_ENXUTO_PAGINAS.includes(pg)) pg = _fmEnxutoInicial();\n  window._currentPage = pg;",h)

# 4) tabelas carregadas: só as que os 4 módulos e os cadastros de apoio usam
fora=['logs_auditoria','despesas','despesas_itens','despesas_rateios','portaria_qrcodes','portaria_movimentacoes',
      'portaria_veiculos','portaria_pessoas','rastreio_veiculos','solicitacoes_pagamento','checklist_historico',
      'checklist_diario','operacoes','receitas','chamados','fichas_diarias','pneus','pneus_movimentos','pneus_sulcos',
      'pneus_calibragens','modelos_pneus','documentos_veiculos','custos_equipe']
i=h.index('const SB_TABLES = [');j=h.index('];',i)
bloco=h[i:j]
nomes=re.findall(r"'([a-z_0-9]+)'",bloco)
mantidas=[]
for n in nomes:
    if n not in fora and n not in mantidas: mantidas.append(n)
novo='const SB_TABLES = [\n  // versão enxuta: só o que Preventivas, OS, Abastecimentos e Empréstimos usam\n  '+',\n  '.join("'%s'"%n for n in mantidas)+'\n'
h=h[:i]+novo+h[j:]
print('tabelas mantidas:',mantidas)

# 5) barra inferior do celular
i=h.index('<div class="mob-nav-inner">');j=h.index('</div>\n</div>',i)
barra='''<div class="mob-nav-inner">
    <button class="mob-nav-btn" id="mnav-planos" onclick="_mobNav('planos')">
      <i class="fas fa-calendar-check"></i>
      <span>Preventivas</span>
    </button>
    <button class="mob-nav-btn" id="mnav-os" onclick="_mobNav('os')">
      <i class="fas fa-tools"></i>
      <span>OS</span>
      <span class="mob-badge" id="mnav-os-badge" style="display:none">0</span>
    </button>
    <button class="mob-nav-btn mob-center" onclick="_mobDrawerOpen()">
      <i class="fas fa-grip-horizontal"></i>
    </button>
    <button class="mob-nav-btn" id="mnav-combustivel" onclick="_mobNav('combustivel')">
      <i class="fas fa-gas-pump"></i>
      <span>Abastec.</span>
    </button>
    <button class="mob-nav-btn" id="mnav-emprestimos" onclick="_mobNav('emprestimos_lista')">
      <i class="fas fa-car-side"></i>
      <span>Empréstimos</span>
    </button>
  '''
h=h[:i]+barra+h[j:]
h=sub1("    dashboard: 'mnav-dashboard',","    planos: 'mnav-planos',\n    emprestimos_lista: 'mnav-emprestimos',\n    emprestimos_novo: 'mnav-emprestimos',\n    emprestimos_agenda: 'mnav-emprestimos',\n    emprestimos_historico: 'mnav-emprestimos',",h)

# 6) FrotaBot fora: tira a chave exposta e esconde o botão/painel
h=re.sub(r"const FBOT_KEY = 'sk-[A-Za-z0-9]+';","const FBOT_KEY = ''; // removido na versão enxuta",h)
assert not re.search(r"FBOT_KEY = 'sk-",h)
h=sub1('<!-- FAB Button -->','<style>#fbot-fab,#fbot-panel{display:none!important}</style>\n<!-- FAB Button -->',h)

open(dst,'w',encoding='utf8').write(h)
print('ok',len(h))

# manifest do app
import json,os
d=os.path.dirname(dst) or '.'
if os.path.exists('manifest.webmanifest'):
    m=json.load(open('manifest.webmanifest',encoding='utf8'))
    m['name']='FrotaManager Essencial'
    m['description']='Preventivas, OS, abastecimentos e empréstimos — Ferro Norte'
    json.dump(m,open(os.path.join(d,'manifest.webmanifest'),'w',encoding='utf8'),ensure_ascii=False,indent=2)
