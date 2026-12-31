-- Nenhuma tela, app ou função usa estas views, e elas ignoram o RLS das tabelas.
-- Tira também o acesso dos usuários logados. Para desfazer: grant select on ... to authenticated;
revoke all on
  public.vw_os_completa,
  public.vw_combustivel_completa,
  public.vw_planos_completa,
  public.vw_custos_frota,
  public.vw_checklist_completa,
  public.vw_despesas_notas_resumo,
  public.vw_despesas_descontos,
  public.vw_custos_ativos_master,
  public.vw_despesas_itens_relatorio
from authenticated;
