revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on table public.segredos from anon, authenticated;
revoke execute on function public.enfileirar_oferta(uuid, uuid[], timestamptz) from public, anon;
grant execute on function public.enfileirar_oferta(uuid, uuid[], timestamptz) to authenticated;
