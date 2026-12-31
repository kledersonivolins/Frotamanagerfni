-- Views de relatório criadas pelo dono do banco ignoram o RLS das tabelas.
-- Tira o acesso sem login (anon). Para desfazer: grant select on ... to anon;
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
from anon;
