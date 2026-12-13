-- Carlitos Tevez publica ofertas no Instagram. Fica DESLIGADO até o canal novo do WhatsApp existir (config.instagram_ligado).
alter table public.ofertas
  add column if not exists ig_status text check (ig_status in ('fila', 'publicado', 'erro')),
  add column if not exists ig_imagem_url text,
  add column if not exists ig_legenda text,
  add column if not exists ig_media_id text,
  add column if not exists ig_publicado_em timestamptz,
  add column if not exists ig_erro text;
create index if not exists ofertas_ig_fila_idx on public.ofertas (ig_status) where ig_status = 'fila';

insert into public.config (chave, valor) values
  ('instagram_ligado', 'false'),
  ('instagram_por_dia', '5'),
  ('instagram_legenda', to_jsonb(
'🔥 {titulo}

{de_por}

👉 Essa e outras ofertas no nosso canal do WhatsApp: link na bio!

⚠️ Preço sujeito a alteração.

{hashtags}'::text))
on conflict (chave) do nothing;

-- artes dos posts: bucket público (a API do Instagram precisa baixar a imagem por URL)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('instagram', 'instagram', true, 8388608, array['image/jpeg'])
on conflict (id) do nothing;
