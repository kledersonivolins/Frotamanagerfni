-- Painel da frota: dados "ao vivo" do próprio sistema, somados ao retrato das fichas.
-- Para cada equipamento do tenant devolve a medição (KM/horas) mais recente lançada no
-- sistema (abastecimentos, OS, checklist diário, empréstimos, cadastro), as OS abertas
-- e o último abastecimento. O painel cruza isso com as fichas pela placa.

create or replace function public.painel_frota_vivo(p_tenant text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with eq as (
    select e.id, upper(regexp_replace(coalesce(e.placa, ''), '[^A-Za-z0-9]', '', 'g')) pl,
           case when lower(coalesce(e.tipo_medida, '')) in ('h', 'horas') then 'h' else 'km' end tm,
           e.km_atual, coalesce(nullif(e.horimetro_atual, 0), nullif(e.horas_atual, 0)) horas, e.atualizado_em
      from equipamentos e
     where e.tenant = p_tenant and not coalesce(e.excluido, false)
  ),
  leit as (
    -- abastecimentos
    select m.equipamento_id eq, case when pg_input_is_valid(left(m.data, 10), 'date') then left(m.data, 10)::date end dt, m.hodometro::numeric med, 'abastecimento' fonte
      from movimentos_combustivel m
     where m.tenant = p_tenant and not coalesce(m.excluido, false)
       and pg_input_is_valid(left(m.data, 10), 'date') and coalesce(m.hodometro, 0) > 0
    union all
    -- ordens de serviço (abertura e fechamento)
    select o.equipamento_id, case when pg_input_is_valid(left(o.data_abertura, 10), 'date') then left(o.data_abertura, 10)::date end,
           coalesce(nullif(o.km_abertura, 0), nullif(o.horimetro_abertura, 0), nullif(o.hodometro, 0)::numeric), 'OS ' || o.numero
      from ordens_servico o
     where o.tenant = p_tenant and not coalesce(o.excluido, false) and o.status <> 'cancelada'
       and pg_input_is_valid(left(o.data_abertura, 10), 'date')
       and coalesce(nullif(o.km_abertura, 0), nullif(o.horimetro_abertura, 0), nullif(o.hodometro, 0)::numeric, 0) > 0
    union all
    select o.equipamento_id, coalesce(o.data_fechamento, case when pg_input_is_valid(left(o.data_conclusao, 10), 'date') then left(o.data_conclusao, 10)::date end),
           coalesce(nullif(o.km_fechamento, 0), nullif(o.horimetro_fechamento, 0)), 'OS ' || o.numero
      from ordens_servico o
     where o.tenant = p_tenant and not coalesce(o.excluido, false) and o.status = 'concluida'
       and (o.data_fechamento is not null or pg_input_is_valid(left(o.data_conclusao, 10), 'date'))
       and coalesce(nullif(o.km_fechamento, 0), nullif(o.horimetro_fechamento, 0), 0) > 0
    union all
    -- checklist diário do motorista
    select c.equipamento_id, case when pg_input_is_valid(left(c.data, 10), 'date') then left(c.data, 10)::date end, c.hod, 'checklist'
      from checklist_diario c
     where c.tenant = p_tenant and not coalesce(c.excluido, false)
       and pg_input_is_valid(left(c.data, 10), 'date') and coalesce(c.hod, 0) > 0
    union all
    -- devolução de empréstimo
    select v.veiculo_id, v.data_retorno, v.km_retorno::numeric, 'empréstimo'
      from emprestimos_veiculos v
     where v.tenant = p_tenant and not coalesce(v.excluido, false)
       and v.data_retorno is not null and coalesce(v.km_retorno, 0) > 0
  ),
  ult as (
    select distinct on (l.eq) l.eq, l.dt, l.med, l.fonte
      from leit l
     where l.eq is not null and l.dt between date '2020-01-01' and current_date + 1
     order by l.eq, l.dt desc, l.med desc
  ),
  os as (
    select o.equipamento_id eq,
           jsonb_agg(jsonb_build_object('n', o.numero, 'st', o.status, 'dt', left(o.data_abertura, 10), 'tp', o.tipo)
                     order by o.data_abertura desc) lista
      from ordens_servico o
     where o.tenant = p_tenant and not coalesce(o.excluido, false)
       and o.status in ('pre_os', 'aberta', 'em_andamento', 'oficina_externa')
     group by o.equipamento_id
  ),
  ab as (
    select m.equipamento_id eq, max(left(m.data, 10)) ult,
           round(sum(m.litros) filter (where left(m.data, 7) = to_char(current_date, 'YYYY-MM'))::numeric, 1) mes
      from movimentos_combustivel m
     where m.tenant = p_tenant and not coalesce(m.excluido, false) and pg_input_is_valid(left(m.data, 10), 'date')
     group by m.equipamento_id
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'pl', eq.pl, 'tm', eq.tm,
           'med', u.med, 'dt', u.dt, 'fonte', u.fonte,
           'cad', case when eq.tm = 'h' then eq.horas else nullif(eq.km_atual, 0) end,
           'os', os.lista, 'ab', ab.ult, 'ab_mes', ab.mes))), '[]'::jsonb)
    from eq
    left join ult u on u.eq = eq.id
    left join os on os.eq = eq.id
    left join ab on ab.eq = eq.id
   where eq.pl <> '' and (u.eq is not null or os.eq is not null or ab.eq is not null
                          or coalesce(eq.km_atual, 0) > 0 or coalesce(eq.horas, 0) > 0)
$$;
-- só é chamada pelas funções abaixo (nunca direto pela API)
revoke all on function public.painel_frota_vivo(text) from public, anon, authenticated;

-- retrato mais recente + dados ao vivo para quem está logado
create or replace function public.painel_frota_atual()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', p.id, 'gerado_em', p.gerado_em, 'origem', p.origem,
                            'criado_por', p.criado_por, 'dados', p.dados,
                            'vivo', painel_frota_vivo(p.tenant), 'agora', now())
    from painel_frota_fichas p
   where p.tenant = fm_user_tenant() and fm_is_real_auth_user() and not p.excluido
   order by p.gerado_em desc
   limit 1
$$;
revoke all on function public.painel_frota_atual() from public, anon;
grant execute on function public.painel_frota_atual() to authenticated;

-- idem para a TV (link com o mesmo código do painel de OS)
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
  return (select jsonb_build_object('id', p.id, 'gerado_em', p.gerado_em, 'dados', p.dados,
                                    'vivo', painel_frota_vivo(p.tenant), 'agora', now())
            from painel_frota_fichas p
           where p.tenant = v_t and not p.excluido
           order by p.gerado_em desc
           limit 1);
end;
$$;
revoke all on function public.pub_painel_frota(text) from public;
grant execute on function public.pub_painel_frota(text) to anon, authenticated;

notify pgrst, 'reload schema';
