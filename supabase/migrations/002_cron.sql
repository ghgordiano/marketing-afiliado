-- Segredo interno do robô (gerado no próprio banco; RLS sem políticas = só service role/postgres leem)
create table public.segredos (chave text primary key, valor text not null);
alter table public.segredos enable row level security;
insert into public.segredos values ('cron', encode(extensions.gen_random_bytes(32), 'hex'));

-- Robô de disparo (a cada minuto) e coleta da Shopee (a cada 2 horas).
-- Troque <ref> pelo ID do projeto se reaproveitar este arquivo.
select cron.schedule('robo-disparo', '* * * * *', $$
  select net.http_post(
    url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/disparar',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select valor from public.segredos where chave = 'cron')),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
$$);

select cron.schedule('coleta-shopee', '7 */2 * * *', $$
  select net.http_post(
    url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/coletar-shopee',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select valor from public.segredos where chave = 'cron')),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
$$);
