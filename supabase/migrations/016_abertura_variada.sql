-- Doutor Sócrates: varia a abertura da mensagem conforme a oferta (sem IA, sem custo).
-- Só mexe em textos no formato padrão (que começam com "🔥 *"); textos editados à mão ficam como estão.
create or replace function public.abertura_oferta(p_desconto numeric, p_cupom text)
returns text language sql volatile set search_path to '' as $$
  select (case
    when coalesce(p_cupom, '') <> '' then array['🎟️ *Tem cupom!*', '🎟️ *Cupom liberado!*']
    when coalesce(p_desconto, 0) >= 70 then array['😱 *PREÇO DESPENCOU!*', '🚨 *Desconto absurdo!*', '😱 *Olha esse preço!*']
    when coalesce(p_desconto, 0) >= 50 then array['⚡ *Oferta relâmpago*', '💥 *Baixou muito!*', '🏃 *Corre que vale a pena*']
    else array['🔥 *Achadinho do dia*', '💡 *Vale a pena conferir*', '🛍️ *Boa oferta*']
  end)[1 + floor(random() * case when coalesce(p_cupom, '') <> '' then 2 else 3 end)::int];
$$;

create or replace function public.texto_com_abertura(p_texto text, p_desconto numeric, p_cupom text)
returns text language sql volatile set search_path to '' as $$
  select case when p_texto like '🔥 *%'
    then public.abertura_oferta(p_desconto, p_cupom) || E'\n' || substr(p_texto, length('🔥 ') + 1)
    else p_texto end;
$$;

create or replace function public.enfileirar_oferta(p_oferta uuid, p_destinos uuid[] default null, p_quando timestamptz default now())
returns integer language plpgsql set search_path to '' as $function$
declare o public.ofertas; n integer;
begin
  select * into o from public.ofertas where id = p_oferta;
  if o.id is null then raise exception 'Oferta não encontrada'; end if;
  if coalesce(o.texto, '') = '' then raise exception 'A oferta ainda não tem texto'; end if;
  insert into public.disparos (oferta_id, destino_id, texto, imagem_url, agendado_para)
  select o.id, d.id, public.texto_com_abertura(o.texto, o.desconto_pct, o.cupom), o.imagem_url, p_quando
  from public.destinos d
  where d.ativo and (p_destinos is null or d.id = any(p_destinos));
  get diagnostics n = row_count;
  update public.ofertas set status = 'aprovada' where id = o.id and status = 'nova';
  return n;
end; $function$;

-- aplica nos envios que ainda estão na fila
update public.disparos d set texto = public.texto_com_abertura(d.texto, o.desconto_pct, o.cupom)
from public.ofertas o where o.id = d.oferta_id and d.status = 'pendente' and d.texto like '🔥 *%';
