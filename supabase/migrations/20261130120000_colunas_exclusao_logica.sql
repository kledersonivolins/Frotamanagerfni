-- Exclusão lógica em todas as tabelas do sistema (tenant): o app marca
-- excluido=true, ativo=false, excluido_em e excluido_por — nunca apaga a linha.
-- Várias tabelas não tinham essas colunas (ex.: almoxarifado sem excluido_em /
-- excluido_por; almoxarifado_movimentos sem nenhuma), e a exclusão dava erro 400.
-- Só ACRESCENTA colunas vazias (sem valor padrão que altere dados existentes).
-- Pode rodar mais de uma vez.
do $$
declare t record;
begin
  for t in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'tenant' and tb.table_type = 'BASE TABLE'
  loop
    execute format('alter table public.%I add column if not exists excluido boolean', t.table_name);
    execute format('alter table public.%I add column if not exists ativo boolean', t.table_name);
    execute format('alter table public.%I add column if not exists excluido_em timestamptz', t.table_name);
    execute format('alter table public.%I add column if not exists excluido_por text', t.table_name);
  end loop;
end $$;
