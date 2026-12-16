-- Awin (Nike BR e outros anunciantes): nova plataforma e limite de ofertas por anunciante a cada coleta
alter type public.plataforma add value if not exists 'awin';
insert into public.config (chave, valor) values ('awin_por_anunciante', '30') on conflict (chave) do nothing;

-- coleta diária da Awin às 07h12 (Brasília), logo depois da Shopee
select cron.schedule('coleta-awin', '12 10 * * *', $$select net.http_post(url := 'https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/coletar-awin', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select valor from public.segredos where chave='cron')), body := '{"acao":"coletar"}'::jsonb, timeout_milliseconds := 150000)$$);

-- lojas da Awin que o Garro pode garimpar (só as que o usuário aprovou; a lista de feeds marca outras como "active")
insert into public.config (chave, valor) values ('awin_anunciantes', '["Nike BR"]') on conflict (chave) do nothing;
