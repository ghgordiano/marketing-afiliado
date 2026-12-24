-- Fábio Carille (Revisor): saber quando o Garro viu a oferta pela última vez na loja.
-- visto_em muda quando a coleta grava preço/vendas (o upsert dos coletores sempre escreve essas colunas);
-- mudanças de nota, texto ou status não contam.
alter table public.ofertas add column if not exists visto_em timestamptz not null default now();

create or replace function public.tg_visto_em() returns trigger language plpgsql set search_path to '' as $$
begin new.visto_em := now(); return new; end; $$;

drop trigger if exists ofertas_visto on public.ofertas;
create trigger ofertas_visto before insert or update of preco, preco_original, vendas on public.ofertas
  for each row execute function public.tg_visto_em();
