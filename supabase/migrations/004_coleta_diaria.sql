-- Palavras-chave valem para todas as lojas; quantidade de ofertas por palavra
update public.config set chave = 'palavras_busca' where chave = 'palavras_shopee';
insert into public.config (chave, valor) values ('ofertas_por_palavra', '10') on conflict do nothing;

-- Coleta passa a ser diária, às 07:07 (Brasília) = 10:07 UTC, nas duas lojas com API
select cron.unschedule('coleta-shopee');
select cron.schedule('coleta-diaria-shopee', '7 10 * * *', $$
  select net.http_post(
    url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/coletar-shopee',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select valor from public.segredos where chave = 'cron')),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
$$);
select cron.schedule('coleta-diaria-mercadolivre', '9 10 * * *', $$
  select net.http_post(
    url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/coletar-mercadolivre',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select valor from public.segredos where chave = 'cron')),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
$$);
