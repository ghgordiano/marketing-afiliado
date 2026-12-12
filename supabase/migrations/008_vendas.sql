-- Vendas vindas dos links de afiliado (Shopee automática; demais lojas lançadas à mão)
create table public.vendas (
  id uuid primary key default gen_random_uuid(),
  plataforma text not null,
  pedido_id text not null,
  item_id text not null default '-',
  produto text,
  imagem_url text,
  quantidade integer not null default 1,
  valor_compra numeric(12,2),
  comissao numeric(12,2),
  status text,
  data_compra timestamptz,
  data_clique timestamptz,
  origem text not null default 'manual',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (plataforma, pedido_id, item_id)
);
create index vendas_data_idx on public.vendas (data_compra desc);
alter table public.vendas enable row level security;
create policy vendas_admin on public.vendas for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create trigger vendas_atualizado before update on public.vendas
  for each row execute function public.tg_atualizado_em();

-- Sincroniza as vendas da Shopee todo dia às 06:30 (Brasília) = 09:30 UTC
select cron.schedule('vendas-shopee', '30 9 * * *', $$
  select net.http_post(
    url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/sincronizar-vendas',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select valor from public.segredos where chave = 'cron')),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
$$);
