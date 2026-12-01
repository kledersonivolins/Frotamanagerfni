-- Painel TV pelo link (?tvos=1&k=...): além das OS, devolve o necessário para mostrar
-- preventivas vencidas/próximas e o abastecimento (mesma análise do Painel da Oficina).
-- Só leitura e só campos técnicos: leitura de km/horas, planos ativos e abastecimentos de 180 dias.

-- texto JSON → jsonb sem quebrar se o conteúdo for inválido
create or replace function public.fm_pub_json(p text)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  if p is null or btrim(p) = '' then return '{}'::jsonb; end if;
  return p::jsonb;
exception when others then
  return '{}'::jsonb;
end;
$$;
revoke all on function public.fm_pub_json(text) from public, anon, authenticated;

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
               'fabricante', e.fabricante, 'empresa', e.empresa, 'empresa_id', e.empresa_id,
               'tipo_medida', e.tipo_medida, 'status', e.status, 'media_padrao', e.media_padrao,
               'parametros', jsonb_build_object('km', fm_pub_json(e.parametros) -> 'km',
                                                'horas', fm_pub_json(e.parametros) -> 'horas')))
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
              or coalesce(o.data_conclusao, '') >= to_char(current_date - 30, 'YYYY-MM-DD'))), '[]'::jsonb),
    'planos_manutencao', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'equipamento_id', p.equipamento_id, 'codigo', p.codigo,
               'descricao', p.descricao, 'compartimento', p.compartimento,
               'intervalo_km', p.intervalo_km, 'intervalo_horas', p.intervalo_horas, 'intervalo_meses', p.intervalo_meses,
               'ultimo_km', p.ultimo_km, 'ultimo_horas', p.ultimo_horas, 'ultima_data', p.ultima_data, 'ativo', true))
        from planos_manutencao p
       where p.tenant = v_t and not coalesce(p.excluido, false) and coalesce(p.ativo, true)), '[]'::jsonb),
    'movimentos_combustivel', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'equipamento_id', m.equipamento_id, 'empresa_id', m.empresa_id,
               'data', m.data, 'hora', m.hora, 'litros', m.litros, 'hodometro', m.hodometro,
               'inconsistencia', m.inconsistencia))
        from movimentos_combustivel m
       where m.tenant = v_t and not coalesce(m.excluido, false)
         and coalesce(m.data, '') >= to_char(current_date - 180, 'YYYY-MM-DD')), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.pub_tv_os(text) from public;
grant execute on function public.pub_tv_os(text) to anon, authenticated;

notify pgrst, 'reload schema';
