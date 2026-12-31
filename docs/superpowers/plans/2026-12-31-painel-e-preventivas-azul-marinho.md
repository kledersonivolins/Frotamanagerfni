# Painel, Preventivas por veículo e tema azul-marinho — plano

**Spec:** `docs/superpowers/specs/2026-12-31-painel-e-preventivas-azul-marinho-design.md`
**Execução:** direta nesta sessão. Tudo em `index.html`; teste em `painel-preventivas-regression.mjs`.

## Restrições
- Só leitura do banco; filtrar sempre pelos helpers de empresa/usuário já existentes.
- Todos os `*-regression.mjs` que passavam continuam passando; sintaxe dos scripts sem erro.

## Pontos de atenção
- Leitura errada não pode virar "vencida"; abastecimento digitado errado não é erro de leitura do veículo.
- Usuário com `modulos_liberados` antigo não perde acesso nem ganha dado que não tinha.
- Mês sem abastecimento e banco vazio não quebram a tela.
- Placa/modelo com HTML são escapados.
- Celular (390 px) sem rolagem lateral da página.

## Tarefas
- [x] 1. Funções puras e testes: `_leituraAConferir(eq, planos, ultAbast)`,
      `planosFrota(eqs, planos, movs)`, `_combAConferir(m)`, `painelCombustivel(movs, hojeISO)`.
- [x] 2. `renderPlanosFrota()` na frente de `renderPlanos()`, com ida e volta.
- [x] 3. `renderPainelInicio()`, menu, página inicial, permissão e celular.
- [x] 4. Tema azul-marinho, login e cena 3D.
- [x] 5. Conferência em navegador com cópia dos dados reais, testes e PR.
