-- Reativa links sem login com segurança: cada link carrega um token (tabela access_tokens)
-- e o acesso anônimo só chega aos dados por funções SECURITY DEFINER que validam o token,
-- derivam o tenant do próprio token (nunca da URL) e devolvem/gravam só o necessário.
--
-- Tipos de token: tv_os, motorista, frentista, agendamento, os_mecanico.
-- O link de chamado do mecânico (?chamado=TOKEN) continua usando mecanicos.token.

-- ── validação do token ──────────────────────────────────────────────────────
create or replace function public.fm_pub_token_tenant(p_token text, p_tipos text[])
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t record;
begin
  if p_token is null or length(p_token) < 16 or length(p_token) > 200 then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  select tenant, expira_em, usos, max_usos into t
    from access_tokens
   where token = p_token
     and tipo = any(p_tipos)
     and coalesce(ativo, false)
     and not coalesce(excluido, false)
   limit 1;
  if not found then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  if t.expira_em is not null and t.expira_em < now() then
    raise exception 'link_expirado' using errcode = 'P0001';
  end if;
  if coalesce(t.max_usos, 0) > 0 and coalesce(t.usos, 0) >= t.max_usos then
    raise exception 'link_esgotado' using errcode = 'P0001';
  end if;
  return t.tenant;
end;
$$;
revoke all on function public.fm_pub_token_tenant(text, text[]) from public, anon, authenticated;

-- texto limpo e com tamanho máximo
create or replace function public.fm_pub_txt(p jsonb, k text, maxlen int default 500)
returns text language sql immutable set search_path = public as $$
  select nullif(left(btrim(coalesce(p ->> k, '')), maxlen), '')
$$;
revoke all on function public.fm_pub_txt(jsonb, text, int) from public, anon, authenticated;

create or replace function public.fm_pub_num(p jsonb, k text)
returns double precision language plpgsql immutable set search_path = public as $$
begin
  return nullif(p ->> k, '')::double precision;
exception when others then
  return null;
end;
$$;
revoke all on function public.fm_pub_num(jsonb, text) from public, anon, authenticated;

-- id do registro: o do app (Date.now(), permite reenviar da fila offline sem duplicar) ou um novo
create or replace function public.fm_pub_id(p jsonb)
returns bigint language plpgsql volatile set search_path = public as $$
declare v bigint;
begin
  begin
    v := (p ->> 'id')::bigint;
  exception when others then
    v := null;
  end;
  if v is null or v < 1700000000000 or v > 4102444800000 then
    v := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  end if;
  return v;
end;
$$;
revoke all on function public.fm_pub_id(jsonb) from public, anon, authenticated;

-- ── Painel TV de OS (somente leitura) ───────────────────────────────────────
create or replace function public.pub_tv_os(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_t text := fm_pub_token_tenant(p_token, array['tv_os']);
begin
  return jsonb_build_object(
    'equipamentos', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'placa', e.placa, 'modelo', e.modelo,
               'fabricante', e.fabricante, 'empresa', e.empresa, 'empresa_id', e.empresa_id))
        from equipamentos e
       where e.tenant = v_t and not coalesce(e.excluido, false)), '[]'::jsonb),
    'ordens_servico', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'numero', o.numero, 'equipamento_id', o.equipamento_id,
               'tipo', o.tipo, 'tipo_abertura', o.tipo_abertura, 'status', o.status, 'descricao', o.descricao,
               'data_abertura', o.data_abertura, 'data_previsao', o.data_previsao, 'oficina', o.oficina,
               'urgencia', o.urgencia, 'empresa_id', o.empresa_id, 'excluido', false))
        from ordens_servico o
       where o.tenant = v_t
         and not coalesce(o.excluido, false)
         and coalesce(o.status, '') <> 'cancelada'
         and (coalesce(o.status, '') <> 'concluida'
              or coalesce(o.data_conclusao, '') >= to_char(current_date - 30, 'YYYY-MM-DD'))), '[]'::jsonb)
  );
end;
$$;

-- ── Lista de veículos para os formulários (placa e modelo) ──────────────────
create or replace function public.pub_equipamentos(p_token text, p_tipo text)
returns table (id bigint, placa text, modelo text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_t text;
begin
  if p_tipo not in ('frentista', 'motorista', 'os_mecanico') then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  v_t := fm_pub_token_tenant(p_token, array[p_tipo]);
  return query
    select e.id, e.placa, e.modelo
      from equipamentos e
     where e.tenant = v_t
       and not coalesce(e.excluido, false)
       and coalesce(e.ativo, true)
       and coalesce(e.status, 'ativo') not in ('inativo', 'vendido', 'baixado')
     order by e.placa;
end;
$$;

-- ── Chamado vindo de motorista / OS do mecânico ─────────────────────────────
create or replace function public.pub_chamado_criar(p_token text, p_tipo text, p_dados jsonb)
returns bigint
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_t text;
  v_id bigint := fm_pub_id(p_dados);
  v_eq bigint;
  v_fotos text := p_dados ->> 'fotos';
  v_origem text;
begin
  if p_tipo not in ('motorista', 'os_mecanico') then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  v_t := fm_pub_token_tenant(p_token, array[p_tipo]);
  if fm_pub_txt(p_dados, 'descricao', 4000) is null then
    raise exception 'descricao_obrigatoria' using errcode = 'P0001';
  end if;
  -- veículo só se for do mesmo tenant
  select e.id into v_eq from equipamentos e
   where e.tenant = v_t and e.id = (fm_pub_num(p_dados, 'equipamento_id'))::bigint;
  if v_fotos is not null and length(v_fotos) > 6000000 then
    v_fotos := '[]';
  end if;
  v_origem := case when p_tipo = 'motorista' then 'motorista'
                   when p_dados ->> 'origem_link' = 'oficina_externa' then 'oficina_externa'
                   else 'os_externo' end;
  insert into chamados (id, tenant, mecanico_nome, equipamento_id, veiculo_texto, tipo, descricao,
                        urgencia, local, hodometro, status, data_hora, fotos, origem_link, criado_em)
  values (v_id, v_t,
          fm_pub_txt(p_dados, 'mecanico_nome', 120),
          v_eq,
          fm_pub_txt(p_dados, 'veiculo_texto', 120),
          coalesce(fm_pub_txt(p_dados, 'tipo', 120), case when p_tipo = 'motorista' then 'Motorista — chamado de campo' else 'Chamado' end),
          fm_pub_txt(p_dados, 'descricao', 4000),
          coalesce(fm_pub_txt(p_dados, 'urgencia', 30), 'normal'),
          fm_pub_txt(p_dados, 'local', 200),
          fm_pub_num(p_dados, 'hodometro'),
          'novo',
          coalesce(fm_pub_txt(p_dados, 'data_hora', 40), to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI:SS')),
          v_fotos,
          v_origem,
          now())
  on conflict (id) do nothing;
  return v_id;
end;
$$;

-- ── OS do mecânico: registra o acesso (conta uso e grava log) ───────────────
create or replace function public.pub_os_mecanico_acesso(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_t text := fm_pub_token_tenant(p_token, array['os_mecanico']);
  v_desc text;
begin
  update access_tokens set usos = coalesce(usos, 0) + 1
   where token = p_token and tipo = 'os_mecanico'
   returning descricao into v_desc;
  insert into logs_auditoria (id, tenant, data_hora, usuario, nivel, acao, tabela, descricao, criado_em)
  values ((extract(epoch from clock_timestamp()) * 1000)::bigint, v_t, now()::text, 'externo', 'externo',
          'acesso_link_os', 'ordens_servico', 'Acesso ao formulário de OS via link com token', now())
  on conflict do nothing;
  return jsonb_build_object('descricao', v_desc);
end;
$$;

-- ── Frentista: saída do tanque + abastecimento no veículo ───────────────────
create or replace function public.pub_abastecimento_frentista(p_token text, p_dados jsonb)
returns bigint
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_t text := fm_pub_token_tenant(p_token, array['frentista']);
  v_id bigint := fm_pub_id(p_dados);
  v_litros double precision := fm_pub_num(p_dados, 'litros');
  v_eq bigint;
  v_data text := coalesce(fm_pub_txt(p_dados, 'data', 10), to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'));
  v_operador text := fm_pub_txt(p_dados, 'operador', 120);
  v_resp text := coalesce(fm_pub_txt(p_dados, 'responsavel', 120), 'Frentista');
  v_hod double precision := coalesce(fm_pub_num(p_dados, 'hodometro'), 0);
  v_tanque text := fm_pub_txt(p_dados, 'tanque_id', 40);
begin
  if v_litros is null or v_litros <= 0 or v_litros > 5000 then
    raise exception 'litros_invalidos' using errcode = 'P0001';
  end if;
  if v_data !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'data_invalida' using errcode = 'P0001';
  end if;
  select e.id into v_eq from equipamentos e
   where e.tenant = v_t and e.id = (fm_pub_num(p_dados, 'equipamento_id'))::bigint;
  if v_tanque is not null and not exists (select 1 from tanque where tenant = v_t and id::text = v_tanque) then
    v_tanque := null;
  end if;

  insert into tanque_movimentos (id, tenant, tipo, data, litros, equipamento_id, veiculo, operador, hodometro,
                                 fornecedor, nf, valor_litro, valor_total, responsavel, obs, via_link, tanque_id)
  values (v_id, v_t, 'saida', v_data, v_litros, v_eq, '', v_operador, v_hod,
          '', '', 0, 0, v_resp, fm_pub_txt(p_dados, 'obs', 500), true, v_tanque)
  on conflict (id) do nothing;

  insert into movimentos_combustivel (id, tenant, equipamento_id, data, hora, litros, hodometro, tipo_medida,
                                      operador, combustivel, valor, obs, fonte)
  values (v_id + 1, v_t, v_eq, v_data, coalesce(fm_pub_txt(p_dados, 'hora', 5), to_char(now() at time zone 'America/Sao_Paulo', 'HH24:MI')),
          v_litros, v_hod,
          coalesce((select e.tipo_medida from equipamentos e where e.id = v_eq), 'horas'),
          v_operador, 'Diesel S10', 0,
          'Abastecimento via bomba/tanque — ' || v_resp, 'frentista')
  on conflict (id) do nothing;
  return v_id;
end;
$$;

-- ── Chamado do mecânico (?chamado=TOKEN do cadastro de mecânicos) ───────────
create or replace function public.pub_mecanico_contexto(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  m record;
begin
  if p_token is null or length(p_token) < 8 then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  select id, nome, tenant into m from mecanicos
   where token = p_token and coalesce(ativo, true) and not coalesce(excluido, false)
   limit 1;
  if not found then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'mecanico', jsonb_build_object('id', m.id, 'nome', m.nome),
    'tenant', m.tenant,
    'equipamentos', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'placa', e.placa, 'modelo', e.modelo) order by e.placa)
        from equipamentos e
       where e.tenant = m.tenant and not coalesce(e.excluido, false) and coalesce(e.ativo, true)), '[]'::jsonb));
end;
$$;

create or replace function public.pub_chamado_mecanico(p_token text, p_dados jsonb)
returns bigint
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  m record;
  v_id bigint := fm_pub_id(p_dados);
  v_eq bigint;
begin
  if p_token is null or length(p_token) < 8 then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  select id, nome, tenant into m from mecanicos
   where token = p_token and coalesce(ativo, true) and not coalesce(excluido, false)
   limit 1;
  if not found then
    raise exception 'link_invalido' using errcode = 'P0001';
  end if;
  if fm_pub_txt(p_dados, 'descricao', 4000) is null then
    raise exception 'descricao_obrigatoria' using errcode = 'P0001';
  end if;
  select e.id into v_eq from equipamentos e
   where e.tenant = m.tenant and e.id = (fm_pub_num(p_dados, 'equipamento_id'))::bigint;
  insert into chamados (id, tenant, mecanico_id, mecanico_nome, equipamento_id, tipo, descricao, local,
                        hodometro, urgencia, status, data_hora, fotos, origem_link, criado_em)
  values (v_id, m.tenant, m.id, m.nome, v_eq,
          coalesce(fm_pub_txt(p_dados, 'tipo', 120), 'Chamado'),
          fm_pub_txt(p_dados, 'descricao', 4000),
          fm_pub_txt(p_dados, 'local', 200),
          fm_pub_num(p_dados, 'hodometro'),
          coalesce(fm_pub_txt(p_dados, 'urgencia', 30), 'normal'),
          'novo',
          coalesce(fm_pub_txt(p_dados, 'data_hora', 40), to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI:SS')),
          case when length(coalesce(p_dados ->> 'fotos', '')) > 200000 then '[]' else p_dados ->> 'fotos' end,
          'mecanico',
          now())
  on conflict (id) do nothing;
  return v_id;
end;
$$;

-- ── Agendamento externo: as funções internas continuam fechadas; o link usa estas ──
create or replace function public.pub_agendamento_empresas(p_token text)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare v_t text := fm_pub_token_tenant(p_token, array['agendamento']);
begin
  return query select to_jsonb(r) from agendamento_listar_empresas(v_t) r;
end; $$;

create or replace function public.pub_agendamento_veiculos(p_token text)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare v_t text := fm_pub_token_tenant(p_token, array['agendamento']);
begin
  return query select to_jsonb(r) from agendamento_listar_veiculos(v_t) r;
end; $$;

create or replace function public.pub_agendamento_ocupacao_mes(p_token text, p_ano integer, p_mes integer)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare v_t text := fm_pub_token_tenant(p_token, array['agendamento']);
begin
  return query select to_jsonb(r) from agendamento_ocupacao_mes(p_tenant => v_t, p_ano => p_ano, p_mes => p_mes) r;
end; $$;

create or replace function public.pub_agendamento_ocupacao_dia(p_token text, p_data date)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare v_t text := fm_pub_token_tenant(p_token, array['agendamento']);
begin
  return query select to_jsonb(r) from agendamento_ocupacao_dia(p_tenant => v_t, p_data => p_data) r;
end; $$;

create or replace function public.pub_agendamento_disponibilidade(p_token text, p_veiculo_id bigint,
                                                                   p_inicio timestamptz, p_fim timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_t text := fm_pub_token_tenant(p_token, array['agendamento']);
begin
  return agendamento_disponibilidade(v_t, p_veiculo_id, p_inicio, p_fim);
end; $$;

create or replace function public.pub_agendamento_solicitar(p_token text, p_nome text, p_contato text,
                                                             p_empresa_id bigint, p_veiculo_id bigint,
                                                             p_tipo text, p_descricao text, p_inicio timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_t text := fm_pub_token_tenant(p_token, array['agendamento']);
  v_prot text;
  v_row record;
begin
  select * into v_prot
    from agendamento_solicitar(v_t, left(p_nome, 120), left(p_contato, 120), p_empresa_id, p_veiculo_id,
                               left(p_tipo, 60), left(p_descricao, 2000), p_inicio)
   limit 1;
  select status, motivo_recusa into v_row from agendamentos_externos
   where tenant = v_t and protocolo = v_prot limit 1;
  return jsonb_build_object('protocolo', v_prot, 'status', v_row.status, 'motivo_recusa', v_row.motivo_recusa);
end; $$;

-- ── permissões: só as funções pub_* ficam abertas para quem não está logado ──
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'pub\_%'
  loop
    execute format('revoke all on function %s from public', f.sig);
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
