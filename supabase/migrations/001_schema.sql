-- MARKETING AFILIADO — esquema inicial
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Quem pode usar o painel (e-mails do Supabase Auth)
create table public.app_admins (
  email text primary key
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins a where a.email = (auth.jwt() ->> 'email'));
$$;

create type public.plataforma as enum ('shopee', 'mercadolivre', 'amazon');
create type public.status_oferta as enum ('nova', 'aprovada', 'enviada', 'descartada');
create type public.status_disparo as enum ('pendente', 'enviando', 'enviado', 'erro', 'cancelado');
create type public.tipo_destino as enum ('grupo', 'canal');

create table public.ofertas (
  id uuid primary key default gen_random_uuid(),
  plataforma public.plataforma not null,
  id_externo text,                       -- itemId da Shopee, MLB..., ASIN
  titulo text not null,
  preco numeric(12,2),
  preco_original numeric(12,2),
  desconto_pct numeric(5,2) generated always as (
    case when preco_original > 0 and preco is not null and preco < preco_original
         then round((1 - preco / preco_original) * 100, 2) else 0 end
  ) stored,
  comissao_pct numeric(5,2),
  vendas integer,
  avaliacao numeric(3,2),
  loja text,
  imagem_url text,
  link_produto text,
  link_afiliado text,                    -- link que vai no texto
  cupom text,
  texto text,                            -- texto pronto para o WhatsApp
  score numeric(6,2) default 0,
  status public.status_oferta not null default 'nova',
  origem text not null default 'manual', -- 'api' | 'manual'
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (plataforma, id_externo)
);
create index ofertas_status_score_idx on public.ofertas (status, score desc);

create table public.destinos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo public.tipo_destino not null,
  jid text not null unique,              -- 1203...@g.us (grupo) ou 1203...@newsletter (canal)
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.disparos (
  id uuid primary key default gen_random_uuid(),
  oferta_id uuid not null references public.ofertas(id) on delete cascade,
  destino_id uuid not null references public.destinos(id) on delete cascade,
  texto text not null,
  imagem_url text,
  agendado_para timestamptz not null default now(),
  status public.status_disparo not null default 'pendente',
  tentativas integer not null default 0,
  erro text,
  enviado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index disparos_fila_idx on public.disparos (status, agendado_para);
create index disparos_oferta_idx on public.disparos (oferta_id);
create index disparos_destino_idx on public.disparos (destino_id);

-- Configurações gerais (chave/valor)
create table public.config (
  chave text primary key,
  valor jsonb not null
);
insert into public.config (chave, valor) values
  ('intervalo_minutos', '5'),                       -- espaço mínimo entre envios
  ('janela_envio', '{"inicio": 8, "fim": 22}'),     -- horário permitido (America/Sao_Paulo)
  ('limite_diario', '40'),
  ('palavras_shopee', '["fone bluetooth","air fryer","smartwatch","organizador","kit maquiagem"]'),
  ('desconto_minimo', '20'),
  ('amazon_tag', '""'),
  ('modelo_texto', to_jsonb(
'🔥 *{titulo}*

{de_por}
{cupom}
🛒 Compre aqui: {link}

_Preço sujeito a alteração._'::text));

-- updated_at
create or replace function public.tg_atualizado_em() returns trigger language plpgsql set search_path = '' as $$
begin new.atualizado_em = now(); return new; end; $$;
create trigger ofertas_atualizado before update on public.ofertas
  for each row execute function public.tg_atualizado_em();

-- Score: desconto pesa mais, depois comissão, vendas e avaliação
create or replace function public.tg_score() returns trigger language plpgsql set search_path = '' as $$
declare d numeric;
begin
  d := case when new.preco_original > 0 and new.preco < new.preco_original
            then (1 - new.preco / new.preco_original) * 100 else 0 end;
  new.score := round(
      d * 1.0
    + coalesce(new.comissao_pct, 0) * 1.5
    + least(coalesce(new.vendas, 0), 10000) / 500.0
    + coalesce(new.avaliacao, 0) * 2, 2);
  return new;
end; $$;
create trigger ofertas_score before insert or update of preco, preco_original, comissao_pct, vendas, avaliacao
  on public.ofertas for each row execute function public.tg_score();

-- RLS: só administradores
alter table public.app_admins enable row level security;
alter table public.ofertas    enable row level security;
alter table public.destinos   enable row level security;
alter table public.disparos   enable row level security;
alter table public.config     enable row level security;

create policy admins_le on public.app_admins for select to authenticated using ((select public.is_admin()));
create policy ofertas_admin  on public.ofertas  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy destinos_admin on public.destinos for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy disparos_admin on public.disparos for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy config_admin   on public.config   for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Enfileira uma oferta para todos os destinos ativos (ou os escolhidos)
create or replace function public.enfileirar_oferta(p_oferta uuid, p_destinos uuid[] default null, p_quando timestamptz default now())
returns integer language plpgsql security invoker set search_path = '' as $$
declare o public.ofertas; n integer;
begin
  select * into o from public.ofertas where id = p_oferta;
  if o.id is null then raise exception 'Oferta não encontrada'; end if;
  if coalesce(o.texto, '') = '' then raise exception 'A oferta ainda não tem texto'; end if;
  insert into public.disparos (oferta_id, destino_id, texto, imagem_url, agendado_para)
  select o.id, d.id, o.texto, o.imagem_url, p_quando
  from public.destinos d
  where d.ativo and (p_destinos is null or d.id = any(p_destinos));
  get diagnostics n = row_count;
  update public.ofertas set status = 'aprovada' where id = o.id and status = 'nova';
  return n;
end; $$;
