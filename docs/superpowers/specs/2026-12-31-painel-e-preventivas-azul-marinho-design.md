# Painel da frota, Preventivas por veículo e tema azul-marinho — design

Aprovado pelo usuário em 31/12/2026, a partir de uma prévia em imagem (opção A).

## Por quê
O usuário quer telas mais limpas, no estilo da planilha do Kit PCM Frota, com os dados que
já estão no Supabase e sem o dourado/amarelo.

## O que muda
1. **Painel** (`painel`), nova tela inicial: preventiva vencida / próxima / conferir leitura
   (em veículos), OS abertas, Pré-OS, combustível do mês; combustível por mês (6 meses) e os
   5 veículos com maior gasto.
2. **Preventivas**: abre com uma linha por veículo (item mais urgente, leitura, faltam,
   vencidos, situação), filtros por situação e busca. Clicar na placa abre a tela por
   equipamento que já existia, com "Frota toda" para voltar.
3. **Tema azul-marinho** em todo o site: menu, botões, login, celular. Vermelho, âmbar e
   verde ficam só para situação.

## Regras
- Situação do veículo, nesta ordem: conferir leitura > vencida > próxima (>= 90 % do
  intervalo) > em dia (tem algum item em dia) > sem registro. Sem plano fica fora do total.
- **Conferir leitura**: leitura acima de 2.000.000 (km ou h), última troca maior que a
  leitura atual, ou último abastecimento com menos da metade da leitura atual.
- **Abastecimento a conferir**: mais de R$ 30/litro e mais de R$ 1.000. Fica fora das somas
  do Painel e é listado no rodapé. Nada é alterado no banco.
- Permissão do Painel: quem tem Preventivas, OS ou Abastecimentos; cada bloco só aparece
  para quem tem o módulo correspondente.

## Fora do escopo
Disponibilidade e custo de manutenção (sem dado lançado), visual novo de OS e
Abastecimentos, app Android, correção das leituras no banco, segurança das views.

## Abordagens
- Página nova + lista na frente da tela atual (**escolhida**): preserva edição e registro.
- Reescrever a tela de Preventivas: mais risco sem ganho.
- Religar o Painel PCM antigo: denso, foi retirado do menu na versão Essencial.
