-- Mais vendidos do Mercado Livre (API oficial de destaques + catálogo). A API não libera preço: o usuário confere no site,
-- gera o link no Hub de Afiliados e cadastra a oferta pelo painel.
create table if not exists public.ml_mais_vendidos (
  id text primary key,                 -- id do produto de catálogo (MLB…)
  categoria_id text not null,
  categoria text not null,
  posicao int not null,
  nome text not null,
  imagem_url text,
  cadastrada boolean not null default false,
  atualizado_em timestamptz not null default now()
);
alter table public.ml_mais_vendidos enable row level security;
create policy ml_mais_vendidos_admin on public.ml_mais_vendidos for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.config (chave, valor) values
  ('ml_categorias', '[{"id":"MLB1276","nome":"Esporte"},{"id":"MLB1574","nome":"Casa"},{"id":"MLB1246","nome":"Beleza"},{"id":"MLB1430","nome":"Roupas e calçados"}]')
on conflict (chave) do nothing;

-- todo dia às 07h15 (Brasília)
select cron.schedule('ml-mais-vendidos', '15 10 * * *', $$select net.http_post(url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/coletar-mercadolivre', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select valor from public.segredos where chave='cron')), body := '{"acao":"mais_vendidos"}'::jsonb, timeout_milliseconds := 120000)$$);
