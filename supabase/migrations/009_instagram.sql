-- Carlitos Tevez: métricas diárias do Instagram (@top.ofertas2k)
create table public.instagram_diario (
  dia date primary key,
  username text,
  seguidores integer,
  seguindo integer,
  posts integer,
  alcance integer,
  visitas_perfil integer,
  cliques_link integer,
  interacoes integer,
  atualizado_em timestamptz not null default now()
);
alter table public.instagram_diario enable row level security;
create policy instagram_diario_admin on public.instagram_diario for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Coleta diária às 23h50 (Brasília) = 02:50 UTC
select cron.schedule('instagram-metricas', '50 2 * * *', $$
  select net.http_post(
    url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/instagram',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select valor from public.segredos where chave = 'cron')),
    body := '{"acao":"metricas"}'::jsonb, timeout_milliseconds := 60000);
$$);
