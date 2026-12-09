-- Nichos: cada um com suas palavras-chave; o Garimpeiro busca só nos nichos ativos
create table public.nichos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  palavras text[] not null default '{}',
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.nichos enable row level security;
create policy nichos_admin on public.nichos for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

alter table public.ofertas add column nicho text;
create index ofertas_nicho_idx on public.ofertas (nicho);

insert into public.nichos (nome, palavras, ativo) values
  ('Limpeza facial', array['sabonete facial','esfoliante facial','água micelar','escova limpeza facial','hidratante facial'], true),
  ('Cama, mesa e banho', array['jogo de cama','toalha de banho','edredom','lençol','jogo americano'], true),
  ('Corinthians', array['camisa corinthians','caneca corinthians','boné corinthians','corinthians oficial'], true),
  ('Geral (palavras antigas)', coalesce((select array(select jsonb_array_elements_text(valor)) from public.config where chave = 'palavras_busca'), '{}'), false);
