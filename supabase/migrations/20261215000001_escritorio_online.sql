-- Versão online do Esquadro: cada escritório tem os seus registros, e só quem é membro vê ou grava.
-- O site grava um lote por vez (gravar_lote), tudo ou nada, e só se ninguém gravou no meio (versão).

create schema if not exists privado;
revoke all on schema privado from public, anon;

create table public.escritorios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  versao bigint not null default 0,
  criado_em timestamptz not null default now()
);

create table public.membros (
  escritorio_id uuid not null references public.escritorios (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  nome text not null default '',
  criado_em timestamptz not null default now(),
  primary key (escritorio_id, usuario_id)
);
create index membros_usuario on public.membros (usuario_id);

create table public.registros (
  escritorio_id uuid not null references public.escritorios (id) on delete cascade,
  colecao text not null check (colecao in ('escritorio', 'pessoas', 'imoveis', 'contratos', 'pagamentos', 'lancamentos', 'repasses', 'documentos', 'atividades')),
  id text not null check (length(id) between 1 and 100),
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  versao bigint not null,
  ordem bigint generated always as identity,
  excluido boolean not null default false,
  alterado_em timestamptz not null default now(),
  primary key (escritorio_id, colecao, id)
);
create index registros_versao on public.registros (escritorio_id, versao);

-- Histórico dos últimos 90 dias: quem gravou e como era antes (para recuperar engano).
-- Também evita gravar o mesmo lote duas vezes quando a internet cai no meio da resposta.
create table public.lotes (
  escritorio_id uuid not null references public.escritorios (id) on delete cascade,
  id uuid not null,
  versao bigint not null,
  usuario_id uuid,
  quando timestamptz not null default now(),
  antes jsonb not null default '[]',
  primary key (escritorio_id, id)
);
create index lotes_quando on public.lotes (escritorio_id, quando);

-- ---------- quem pode o quê ----------

create function privado.sou_membro(p_escritorio uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.membros m where m.escritorio_id = p_escritorio and m.usuario_id = (select auth.uid()));
$$;

-- pasta do arquivo = id do escritório (texto, porque o nome vem de fora)
create function privado.pasta_minha(p_pasta text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.membros m where m.escritorio_id::text = p_pasta and m.usuario_id = (select auth.uid()));
$$;

revoke all on function privado.sou_membro(uuid), privado.pasta_minha(text) from public, anon;
grant usage on schema privado to authenticated;
grant execute on function privado.sou_membro(uuid), privado.pasta_minha(text) to authenticated;

alter table public.escritorios enable row level security;
alter table public.membros enable row level security;
alter table public.registros enable row level security;
alter table public.lotes enable row level security;

-- o Supabase dá tudo a anon e authenticated por padrão: tira e devolve só a leitura
revoke all on public.escritorios, public.membros, public.registros, public.lotes from anon, authenticated;
grant select on public.escritorios, public.membros, public.registros to authenticated;

create policy "membro lê o escritório" on public.escritorios for select to authenticated using (privado.sou_membro(id));
create policy "membro lê os membros" on public.membros for select to authenticated using (privado.sou_membro(escritorio_id));
create policy "membro lê os registros" on public.registros for select to authenticated using (privado.sou_membro(escritorio_id));
-- lotes: sem política, só pelo painel. Escrita nas tabelas: só por gravar_lote.

-- ---------- leitura ----------

/* Tudo o que mudou depois da versão p_desde (0 = tudo, sem os excluídos), num retrato só. */
create function public.ler_mudancas(p_escritorio uuid, p_desde bigint) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r jsonb;
begin
  if not privado.sou_membro(p_escritorio) then
    raise exception 'sem acesso a este escritório' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'versao', e.versao,
    'registros', case when e.versao <= p_desde then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('colecao', x.colecao, 'id', x.id, 'dados', x.dados, 'excluido', x.excluido) order by x.ordem)
      from public.registros x
      where x.escritorio_id = e.id and x.versao > p_desde and (p_desde > 0 or not x.excluido)
    ), '[]'::jsonb) end
  ) into r
  from public.escritorios e where e.id = p_escritorio;
  return r;
end $$;

-- ---------- gravação ----------

/*
 * Grava um lote: p_gravar = [{colecao, id, dados}], p_apagar = [{colecao, id}].
 * ok = false quando outra pessoa gravou depois da versão p_base: o site busca as mudanças e decide.
 */
create function public.gravar_lote(p_escritorio uuid, p_lote uuid, p_base bigint, p_gravar jsonb, p_apagar jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  atual bigint;
  feito bigint;
  nova bigint;
  anterior jsonb;
begin
  if not privado.sou_membro(p_escritorio) then
    raise exception 'sem acesso a este escritório' using errcode = '42501';
  end if;
  -- trava o escritório: um lote de cada vez
  select e.versao into atual from public.escritorios e where e.id = p_escritorio for update;

  select l.versao into feito from public.lotes l where l.escritorio_id = p_escritorio and l.id = p_lote;
  if found then
    return jsonb_build_object('ok', true, 'versao', feito);
  end if;
  if atual <> p_base then
    return jsonb_build_object('ok', false, 'versao', atual);
  end if;
  nova := atual + 1;

  select jsonb_agg(jsonb_build_object('colecao', r.colecao, 'id', r.id, 'dados', r.dados)) into anterior
  from public.registros r
  join (
    select x ->> 'colecao' as colecao, x ->> 'id' as id from jsonb_array_elements(p_gravar) x
    union
    select x ->> 'colecao', x ->> 'id' from jsonb_array_elements(p_apagar) x
  ) t on t.colecao = r.colecao and t.id = r.id
  where r.escritorio_id = p_escritorio and r.colecao <> 'atividades' and not r.excluido;

  insert into public.registros (escritorio_id, colecao, id, dados, versao)
  select p_escritorio, x.v ->> 'colecao', x.v ->> 'id', x.v -> 'dados', nova
  from jsonb_array_elements(p_gravar) with ordinality as x(v, n)
  order by x.n
  on conflict (escritorio_id, colecao, id)
  do update set dados = excluded.dados, versao = excluded.versao, excluido = false, alterado_em = now();

  -- some o conteúdo, fica só a marca para os outros aparelhos saberem
  update public.registros r
  set excluido = true, dados = '{}'::jsonb, versao = nova, alterado_em = now()
  from jsonb_array_elements(p_apagar) x
  where r.escritorio_id = p_escritorio and r.colecao = x ->> 'colecao' and r.id = x ->> 'id';

  insert into public.lotes (escritorio_id, id, versao, usuario_id, antes)
  values (p_escritorio, p_lote, nova, (select auth.uid()), coalesce(anterior, '[]'::jsonb));
  delete from public.lotes l where l.escritorio_id = p_escritorio and l.quando < now() - interval '90 days';

  update public.escritorios set versao = nova where id = p_escritorio;
  return jsonb_build_object('ok', true, 'versao', nova);
end $$;

/* Visita diária automática: mantém o projeto do plano grátis acordado. Não devolve dado nenhum. */
create function public.acordado() returns boolean
language sql stable security definer set search_path = ''
as $$
  select count(*) >= 0 from public.escritorios;
$$;

revoke all on function public.ler_mudancas(uuid, bigint), public.gravar_lote(uuid, uuid, bigint, jsonb, jsonb), public.acordado() from public, anon, authenticated;
grant execute on function public.ler_mudancas(uuid, bigint), public.gravar_lote(uuid, uuid, bigint, jsonb, jsonb) to authenticated;
grant execute on function public.acordado() to anon, authenticated;

-- ---------- arquivos (contratos digitalizados, documentos, fotos) ----------

insert into storage.buckets (id, name, public, file_size_limit) values ('arquivos', 'arquivos', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy "membro lê arquivo" on storage.objects for select to authenticated
  using (bucket_id = 'arquivos' and privado.pasta_minha((storage.foldername(name))[1]));
create policy "membro envia arquivo" on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos' and privado.pasta_minha((storage.foldername(name))[1]));
create policy "membro troca arquivo" on storage.objects for update to authenticated
  using (bucket_id = 'arquivos' and privado.pasta_minha((storage.foldername(name))[1]))
  with check (bucket_id = 'arquivos' and privado.pasta_minha((storage.foldername(name))[1]));
create policy "membro apaga arquivo" on storage.objects for delete to authenticated
  using (bucket_id = 'arquivos' and privado.pasta_minha((storage.foldername(name))[1]));
