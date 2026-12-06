-- Agenda o robô de disparo (a cada minuto) e a coleta da Shopee (a cada 2 horas).
-- ANTES de rodar: salve no Vault a URL do projeto e o segredo do cron:
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<mesmo valor do secret CRON_SECRET das Edge Functions>', 'cron_secret');

select cron.schedule('robo-disparo', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/disparar',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
$$);

select cron.schedule('coleta-shopee', '7 */2 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/coletar-shopee',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
$$);
