-- Equipe de agentes: notas da IA, decisões do diretor, linha do tempo e regras de autonomia
alter table public.ofertas
  add column nota_ia integer check (nota_ia between 0 and 100),
  add column motivo_ia text,
  add column curado_em timestamptz,
  add column texto_ia boolean not null default false,
  add column decisao text check (decisao in ('usuario', 'piloto')),
  add column decidido_em timestamptz;
create index ofertas_curadoria_idx on public.ofertas (status, nota_ia);

-- Registra quem decidiu (o senhor ou o piloto automático) quando a oferta sai de "nova"
create or replace function public.tg_decisao() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'nova' and new.status <> 'nova' then
    new.decidido_em := now();
    if new.decisao is null then new.decisao := 'usuario'; end if;
  end if;
  return new;
end; $$;
create trigger ofertas_decisao before update of status on public.ofertas
  for each row execute function public.tg_decisao();

-- Linha do tempo da equipe
create table public.atividades (
  id bigint generated always as identity primary key,
  agente text not null,
  acao text not null,
  detalhe text,
  criado_em timestamptz not null default now()
);
create index atividades_tempo_idx on public.atividades (criado_em desc);
create index atividades_agente_idx on public.atividades (agente, criado_em desc);
alter table public.atividades enable row level security;
create policy atividades_admin on public.atividades for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.config (chave, valor) values
  ('modo_autonomia', '"manual"'),
  ('auto_nota_min', '80'),
  ('auto_desconto_min', '30'),
  ('auto_max_dia', '8'),
  ('repeticao_dias', '7'),
  ('nicho', '"Achadinhos de casa, cozinha e tecnologia com ótimo custo-benefício"')
on conflict (chave) do nothing;

-- Quanto a nota do Curador concorda com as decisões do diretor (últimas 60)
create or replace function public.desempenho_curador()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with corte as (select coalesce((select (valor)::text::int from public.config where chave = 'auto_nota_min'), 80) as n),
  d as (
    select o.nota_ia, o.status from public.ofertas o
    where o.decisao = 'usuario' and o.nota_ia is not null and o.status in ('aprovada', 'enviada', 'descartada')
    order by o.decidido_em desc limit 60
  )
  select jsonb_build_object(
    'total', count(*),
    'acertos', count(*) filter (where (d.nota_ia >= corte.n and d.status in ('aprovada', 'enviada'))
                                    or (d.nota_ia <  corte.n and d.status = 'descartada'))
  ) from d, corte;
$$;
revoke execute on function public.desempenho_curador() from public, anon;
grant execute on function public.desempenho_curador() to authenticated, service_role;
