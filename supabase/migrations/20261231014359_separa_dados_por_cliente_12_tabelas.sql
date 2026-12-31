-- Separa os dados por cliente (tenant) nas 12 tabelas que ainda tinham regra "libera tudo",
-- com as mesmas regras fm_tenant_* das demais tabelas.
do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'planos_manutencao','ocorrencias','checklists_modelos','checklists_respostas','documentos',
    'estoque_movimentos','estoque_pecas','multas','veiculo_planos','troca_oleo_config',
    'troca_oleo_veiculo','tanque_movimentos'
  ] loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy fm_tenant_select on public.%I for select to authenticated using (fm_is_real_auth_user() and tenant = fm_user_tenant())', t);
    execute format('create policy fm_tenant_insert on public.%I for insert to authenticated with check (tenant = fm_user_tenant() and fm_can_write_table(%L))', t, t);
    execute format('create policy fm_tenant_update on public.%I for update to authenticated using (tenant = fm_user_tenant() and fm_can_write_table(%L)) with check (tenant = fm_user_tenant() and fm_can_write_table(%L))', t, t, t);
    execute format('create policy fm_tenant_delete on public.%I for delete to authenticated using (tenant = fm_user_tenant() and fm_can_delete_table(%L))', t, t);
  end loop;
end $$;

-- Função que apaga fisicamente os dados de um cliente: só o servidor pode executar.
revoke execute on function public.zerar_dados_tenant(text) from public, anon, authenticated;

-- Ninguém troca o próprio cliente (nem admin): o tenant do usuário fica fixo.
create or replace function public.fm_usuarios_protege_campos()
returns trigger language plpgsql set search_path to 'public' as $function$
declare
  v_admin boolean;
  v_super boolean;
begin
  -- edge functions (service role) e o próprio banco não passam por aqui
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;
  new.tenant := old.tenant;
  v_super := coalesce(fm_is_super(), false);
  v_admin := v_super or coalesce(fm_is_admin(), false);
  if not v_admin then
    new.nivel              := old.nivel;
    new.ativo              := old.ativo;
    new.pendente_aprovacao := old.pendente_aprovacao;
    new.excluido           := old.excluido;
    new.modulos_liberados  := old.modulos_liberados;
    new.empresas           := old.empresas;
    new.mobile_permissions := old.mobile_permissions;
    new.auth_user_id       := old.auth_user_id;
  elsif not v_super and new.nivel = 'super' and old.nivel is distinct from 'super' then
    new.nivel := old.nivel;
  end if;
  return new;
end; $function$;
