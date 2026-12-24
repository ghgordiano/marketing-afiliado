-- Robô leve (Node.js + Baileys no computador do diretor): grupos encontrados e "enviar agora"
create table if not exists public.robo_grupos (
  jid text primary key,
  nome text not null,
  tipo text not null default 'grupo',
  admin boolean,
  atualizado_em timestamptz not null default now()
);
alter table public.robo_grupos enable row level security;
create policy robo_grupos_admin on public.robo_grupos for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

alter table public.disparos add column if not exists urgente boolean not null default false;

-- Situação do robô do WhatsApp para o painel (os dados ficam em segredos, que o painel não lê)
create or replace function public.robo_estado()
returns json language sql security definer set search_path = public as $$
  select case when not public.is_admin() then null else json_build_object(
    'status', (select valor from public.segredos where chave = 'robo_status'),
    'visto', (select valor from public.segredos where chave = 'robo_visto')
  ) end
$$;
revoke all on function public.robo_estado() from public, anon;
grant execute on function public.robo_estado() to authenticated;
