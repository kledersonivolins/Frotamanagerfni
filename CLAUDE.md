# FrotaManager FNI

Sistema de gestão de frota e oficina da Ferro Norte (FNI) — preventivas, ordens de serviço,
Pré-OS, abastecimento, empréstimos de veículos, lavagem e pneus.
Usuário/dono: Klederson (K Soluções). Responder sempre em português.

## Estrutura

- `index.html` — **o app web inteiro** (~40 mil linhas, HTML + CSS + JS inline, sem build,
  sem framework). Toda mudança de tela/regra é aqui. Localize funções com grep
  (`function salvarOS`, `function renderOS`, etc.) antes de editar.
- `apps/mobile/` — app Android (React 19 + Vite + Capacitor). CI em
  `.github/workflows/mobile-android.yml` gera o APK a cada push em `apps/mobile/**`.
- `apps/sistema-android/` — APK do sistema completo. CI em `.github/workflows/sistema-android.yml`.
- `supabase/migrations/` — migrations SQL (triggers de Pré-OS automática, fila de mecânicos,
  limite de vagas da oficina, diário de execução, documentos de fechamento).
- `supabase/functions/` — edge functions `fm-user-admin` e `mobile-sync`.
- `docs/superpowers/` — specs e planos (app móvel offline, bot de agendamento WhatsApp).
- `*-regression.mjs` (raiz) — testes de regressão que extraem funções do `index.html`.
- `.claude/agents/` — revisores do projeto: `revisor-dados`, `testador` e `revisor-banco`.
  Usar nas mudanças maiores (dados, permissões, migrations); em ajuste pequeno, não precisa.

## Versão Essencial (o que aparece no site)

- O menu (`MENU`) tem só Painel, Preventivas, OS, Lavagem, Pneus, Modelos de Pneus, Abastecimentos
  e Empréstimos. `FM_ENXUTO_PAGINAS` é a lista de páginas que abrem; as outras caem na página inicial.
- Agendar Manutenção, Painel PCM, Painel da Frota (fichas), Painel da Oficina e Portaria continuam no
  código, mas fora do menu **de propósito**. Não religar sem o usuário pedir.
- Ao tirar ou religar uma página, atualizar no mesmo commit: `MENU`, `FM_ENXUTO_PAGINAS`,
  `_fmEnxutoInicial` e os testes.

## Testes e validação

```bash
# todos os testes de regressão, 4 por vez (devem passar antes de qualquer push)
ls *-regression.mjs | xargs -P4 -I{} sh -c 'node {} >/dev/null 2>&1 && echo "OK {}" || echo "FALHA {}"' | sort

# checagem de sintaxe de todos os <script> inline do index.html
node -e "const h=require('fs').readFileSync('index.html','utf8');const re=/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g;let m,b=0;while((m=re.exec(h))){try{new Function(m[1])}catch(e){b++;console.log(e.message)}}console.log('erros',b)"

# app mobile
cd apps/mobile && npm test -- --run
```

As duas primeiras checagens também rodam em todo PR (`.github/workflows/regressao.yml`).

Dentro de template strings que geram HTML com `<script>`, escreva `<\/script>`.

## Deploy

- Push na `main` publica. Commits em português, prefixo `feat:` / `fix:` / `docs:`.
- Produção: **oficina.ktsolucoes.cloud** e **industriafni.netlify.app**, os dois no ar (site Netlify
  `industriafni`, publica a `main` deste repo; DNS do domínio na Hostinger). Endereço novo também precisa
  entrar em Authentication > URL Configuration no Supabase, senão o "esqueci a senha" não volta para ele. `frotamanager.netlify.app` é de outro repo (`frotamanager`).

## Banco (Supabase)

- Projeto: `gocdyfhzqezpqyebixid`. Todas as tabelas são multi-tenant pela coluna `tenant`;
  o tenant desta operação é **`oficinafni`**. Sempre filtrar por `tenant`.
- O banco também separa por cliente: RLS com as regras `fm_tenant_*` e a função `fm_user_tenant()`.
  Tabela ou view nova precisa da mesma proteção; `anon` só entra por função com código
  (`fm_pub_token_tenant`).
- Exclusão é lógica: `excluido = true` (nunca apagar linhas).
- IDs são `bigint` no formato timestamp em ms (`Date.now()` / `uid()` no front).
- **Escrever no banco é produção** — mostrar o que vai ser inserido/alterado e pedir
  confirmação antes. Nunca colocar chaves/tokens em arquivos ou commits.

### Empresas e centros de custo (tenant oficinafni)

| Empresa | id |
|---|---|
| FERRO NORTE INDUSTRIAL | 1775904419008 |
| FERRO LESTE | 1778591635572 |
| TELA NORTE | 1781272422295 |

| Centro de custo | id |
|---|---|
| OFICINA | 1776336009463 |
| LOJAS | 1779888773459 |
| TELA NORTE | 1782231758339 |

Mecânicos (tabela `mecanicos`): ADRIANO, ANDRESON, KAIKE, SAMUEL (mecânicos);
RAIMUNDO, FABRICIO (ajudantes); CASSIO (soldador).

## Ordens de serviço (`ordens_servico`)

- `numero`: texto com 4 dígitos, sequencial por tenant = `max(numero::int) + 1`.
- `status`: `pre_os`, `aberta`, `em_andamento`, `oficina_externa`, `concluida`, `cancelada`.
- `tipo`: `Preventiva` / `Corretiva`. `tipo_manutencao`: `preventiva_planejada`,
  `preventiva_revisao`, `corretiva_preventiva`, `corretiva_abrupta`, ...
- `tipo_abertura`: `OS`, `Pre-OS`, `Oficina Externa`. `origem`: `manual`, `automatica`,
  `agendamento_externo`, `agendamento_operador`.
- `itens`: JSON (texto) — array de `{descricao, referencia, quantidade, unidade, obs, futura,
  tipo (peca|filtro|oleo|servico|material), tipo_acao, fluido, categoria, custo_unitario,
  status_exec (pendente|executado|parcial|nao_executado)}`.
- Medição: equipamento tem `tipo_medida` `km` ou `horas`; a OS grava `hodometro` e também
  `km_abertura` **ou** `horimetro_abertura` conforme o tipo.
- `centro_custo_id` é obrigatório na criação; `empresa_id` vem do equipamento/empresa ativa.
- Trigger `trg_agendamento_operador_limite_vagas` bloqueia Pré-OS de agendamento quando a
  oficina está lotada (só para `origem` de agendamento + `status = 'pre_os'`).
- Placas são cadastradas sem hífen. Placas Mercosul podem aparecer convertidas
  (ex.: OVW3E65 = OVW3465). Ao importar planilhas, conferir placas que não batem exato.

### Comportamentos de tela já implementados (não regredir)

- Tela inicial: depois do login abre o Painel ou, para quem não tem acesso a ele, a primeira página
  liberada (`_fmEnxutoInicial`). Cada bloco do Painel só aparece para quem tem o módulo.
- Esqueci a senha: o link do e-mail é lido no começo de `sbInit` (`_linkSenhaLer`), antes da sessão salva, e abre
  "Criar senha nova"; link vencido abre o pedido de outro. Nesse caminho o início não pode chamar `signOut`.
- Painel (`renderPainelInicio`, `painelListas`): faixa azul com as OS abertas da mais antiga para a mais nova (ponto vermelho = previsão
  vencida). Embaixo, preventivas vencidas, Pré-OS (em destaque após 7 dias), Conferir (devoluções de empréstimo atrasadas, pneus instalados
  com sulco abaixo de 3 mm e leituras) e combustível por mês. Seis linhas por lista e "Ver todas". A placa usa `_painelPlaca`.
- Visual: tema azul-marinho, listas limpas (classes `fn-*`), faixa no topo e barra embaixo no celular.
  Vermelho, âmbar e verde só para situação. Mudança visual grande: mostrar prévia antes de programar.
- Ordens de serviço: a tela abre na aba Abertas; a busca vale para a aba e avisa quantas achou nas outras.
- Preventivas: uma linha por veículo; leitura impossível aparece como "Conferir leitura", não como vencida.
  A leitura vem dos lançamentos com data (`leiturasPorVeiculo`, `leituraVeiculo`): abastecimento, OS, empréstimo e pneu; número fora do
  padrão não entra na conta. OS que trocou óleo ou filtro sem registro na preventiva aparece com "Registrar troca" (`trocaSemRegistro`).
- Editar OS (`editarItensOS` / `salvarEdicaoOS`): edita todos os campos, inclusive
  equipamento, empresa, datas de abertura/conclusão, centro de custo, obra, sistema,
  agente; OS concluída/cancelada só Admin edita. Trocas de equipamento/empresa vão para
  `historico_edicoes`.
- Impressão (`imprimirOS`): folha 1 = OS + **assinaturas** (sempre na 1ª folha, com
  auto-escala se não couber na A4); folha 2 = resumo, última intervenção e histórico.
- Reincidência: veículo com **mais de 5 OS no ano corrente** (sem Pré-OS/canceladas/
  excluídas) recebe selo vermelho na lista e aparece no alerta do topo da tela de OS
  (`OS_LIMITE_ANO`, `_osContagemAnoPorEquip`).
