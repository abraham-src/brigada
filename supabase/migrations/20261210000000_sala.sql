-- Relevo. Una "sala" es la bitácora de un negocio o área. Todo está cerrado con RLS sin políticas: con la llave pública no se lee ni se escribe nada.
-- Solo entra la Edge Function "sala", que antes comprueba el código de la sala (aquí solo vive su huella).

create table if not exists public.salas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(nombre) between 1 and 60),
  huella text not null unique,
  creado timestamptz not null default now()
);

create table if not exists public.recuerdos_sala (
  id bigint generated always as identity primary key,
  sala uuid not null references public.salas (id) on delete cascade,
  tipo text not null check (tipo in ('alerta', 'pendiente', 'aviso')),
  texto text not null check (char_length(texto) between 1 and 400),
  autor text not null,
  lugar text,
  responsable text,
  contradice bigint references public.recuerdos_sala (id) on delete set null,
  -- propuesta = contradice algo y espera un sí; reemplazado y rechazado quedan como historia
  estado text not null default 'vigente' check (estado in ('vigente', 'hecho', 'propuesta', 'reemplazado', 'rechazado')),
  creado timestamptz not null default now()
);
create index if not exists recuerdos_sala_lista on public.recuerdos_sala (sala, estado, id desc);

create table if not exists public.turnos_sala (
  id bigint generated always as identity primary key,
  sala uuid not null references public.salas (id) on delete cascade,
  autor text not null,
  texto text not null check (char_length(texto) between 1 and 400),
  respuesta text,
  fuentes bigint[] not null default '{}',
  cerrado boolean not null default false,
  creado timestamptz not null default now()
);
create index if not exists turnos_sala_lista on public.turnos_sala (sala, id desc);

alter table public.salas enable row level security;
alter table public.recuerdos_sala enable row level security;
alter table public.turnos_sala enable row level security;
revoke all on public.salas, public.recuerdos_sala, public.turnos_sala from anon, authenticated;
grant all on public.salas, public.recuerdos_sala, public.turnos_sala to service_role;

-- Abre un turno si la sala no pasó de 20 por minuto ni de 1000 por día; si pasó, devuelve null.
create or replace function public.sala_abrir_turno(p_sala uuid, p_autor text, p_texto text)
returns bigint language plpgsql set search_path = public as $$
declare nuevo bigint;
begin
  perform 1 from salas where id = p_sala for update;   -- uno a la vez: el límite no se brinca con prisas
  if (select count(*) from turnos_sala where sala = p_sala and creado > now() - interval '1 minute') >= 20
     or (select count(*) from turnos_sala where sala = p_sala and creado > now() - interval '1 day') >= 1000 then
    return null;
  end if;
  insert into turnos_sala (sala, autor, texto) values (p_sala, p_autor, p_texto) returning id into nuevo;
  return nuevo;
end $$;

create or replace function public.sala_guardar(p_sala uuid, p_autor text, p_nuevos jsonb)
returns jsonb language plpgsql set search_path = public as $$
declare r jsonb; previo bigint; fila recuerdos_sala; salida jsonb := '[]';
begin
  for r in select * from jsonb_array_elements(p_nuevos) loop
    previo := null;
    select id into previo from recuerdos_sala
     where id = (r->>'contradice')::bigint and sala = p_sala and estado = 'vigente';
    insert into recuerdos_sala (sala, tipo, texto, lugar, autor, responsable, contradice, estado)
    values (p_sala, r->>'tipo', r->>'texto', r->>'lugar', p_autor, r->>'responsable', previo,
            case when previo is null then 'vigente' else 'propuesta' end)
    returning * into fila;
    salida := salida || jsonb_build_array(to_jsonb(fila) - 'sala');
  end loop;
  return salida;
end $$;

-- Un sí cambia el acuerdo; un no deja el anterior. Solo cuenta la primera respuesta.
create or replace function public.sala_resolver(p_sala uuid, p_id bigint, p_aceptar boolean)
returns boolean language plpgsql set search_path = public as $$
declare fila recuerdos_sala;
begin
  perform 1 from salas where id = p_sala for update;
  update recuerdos_sala set estado = case when p_aceptar then 'vigente' else 'rechazado' end
   where id = p_id and sala = p_sala and estado = 'propuesta' returning * into fila;
  if not found then return false; end if;
  if p_aceptar then
    update recuerdos_sala set estado = 'reemplazado'
     where id = fila.contradice and sala = p_sala and estado = 'vigente';
  end if;
  return true;
end $$;

create or replace function public.sala_hecho(p_sala uuid, p_id bigint)
returns boolean language plpgsql set search_path = public as $$
begin
  update recuerdos_sala set estado = 'hecho'
   where id = p_id and sala = p_sala and estado = 'vigente' and tipo in ('pendiente', 'alerta');
  return found;
end $$;

revoke all on function public.sala_hecho(uuid, bigint) from public, anon, authenticated;
grant execute on function public.sala_hecho(uuid, bigint) to service_role;
revoke all on function public.sala_abrir_turno(uuid, text, text) from public, anon, authenticated;
revoke all on function public.sala_guardar(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.sala_resolver(uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.sala_abrir_turno(uuid, text, text) to service_role;
grant execute on function public.sala_guardar(uuid, text, jsonb) to service_role;
grant execute on function public.sala_resolver(uuid, bigint, boolean) to service_role;

notify pgrst, 'reload schema';
