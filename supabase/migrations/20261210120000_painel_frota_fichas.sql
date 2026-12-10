-- Painel da frota alimentado pelas fichas (planilhas do OneDrive "FICHAS FEITAS").
-- O sistema lê as planilhas no navegador e grava aqui um retrato (JSON) já resumido.
-- A tabela não é acessível direto pela API: só pelas funções abaixo.

create table if not exists public.painel_frota_fichas (
  id          bigint primary key,
  tenant      text not null,
  gerado_em   timestamptz not null default now(),
  dados       jsonb not null,
  origem      text,
  criado_por  text,
  excluido    boolean not null default false
);
create index if not exists painel_frota_fichas_tenant_idx
  on public.painel_frota_fichas (tenant, gerado_em desc) where not excluido;

alter table public.painel_frota_fichas enable row level security;
revoke all on table public.painel_frota_fichas from public, anon, authenticated;

-- grava um retrato novo (usuário logado; tenant vem do usuário, nunca do cliente)
create or replace function public.painel_frota_salvar(p_dados jsonb, p_origem text default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t  text := fm_user_tenant();
  v_id bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_nome text;
begin
  if not fm_is_real_auth_user() or v_t is null then
    raise exception 'sem_permissao' using errcode = 'P0001';
  end if;
  if p_dados is null or jsonb_typeof(p_dados -> 'veiculos') <> 'array' then
    raise exception 'dados_invalidos' using errcode = 'P0001';
  end if;
  if length(p_dados::text) > 3000000 then
    raise exception 'dados_grandes_demais' using errcode = 'P0001';
  end if;
  select coalesce(u.nome, u.email) into v_nome from usuarios u where u.auth_user_id = auth.uid() limit 1;
  insert into painel_frota_fichas (id, tenant, gerado_em, dados, origem, criado_por)
  values (v_id, v_t, now(), p_dados, left(p_origem, 200), left(v_nome, 120));
  -- mantém só os 30 retratos mais recentes ativos (exclusão lógica)
  update painel_frota_fichas set excluido = true
   where tenant = v_t and not excluido
     and id not in (select id from painel_frota_fichas where tenant = v_t and not excluido
                     order by gerado_em desc limit 30);
  return v_id;
end;
$$;
revoke all on function public.painel_frota_salvar(jsonb, text) from public, anon;
grant execute on function public.painel_frota_salvar(jsonb, text) to authenticated;

-- retrato mais recente para quem está logado
create or replace function public.painel_frota_atual()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', p.id, 'gerado_em', p.gerado_em, 'origem', p.origem,
                            'criado_por', p.criado_por, 'dados', p.dados)
    from painel_frota_fichas p
   where p.tenant = fm_user_tenant() and fm_is_real_auth_user() and not p.excluido
   order by p.gerado_em desc
   limit 1
$$;
revoke all on function public.painel_frota_atual() from public, anon;
grant execute on function public.painel_frota_atual() to authenticated;

-- retrato mais recente para a TV (link com o mesmo código do painel de OS)
create or replace function public.pub_painel_frota(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_t text := fm_pub_token_tenant(p_token, array['tv_os']);
begin
  return (select jsonb_build_object('id', p.id, 'gerado_em', p.gerado_em, 'dados', p.dados)
            from painel_frota_fichas p
           where p.tenant = v_t and not p.excluido
           order by p.gerado_em desc
           limit 1);
end;
$$;
revoke all on function public.pub_painel_frota(text) from public;
grant execute on function public.pub_painel_frota(text) to anon, authenticated;

notify pgrst, 'reload schema';
