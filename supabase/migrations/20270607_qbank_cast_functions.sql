-- Lets the casting screen (a TV with no login) work from its session code.
-- Safe to run before the app change is deployed: it only adds things.
begin;

alter table public.qbank_cast_sessions add column if not exists subject text, add column if not exists chapter text;

-- The cast chapter's questions, without options or answers, for 12 hours.
create or replace function public.qbank_cast_slides(p_session text)
returns jsonb language sql stable security definer set search_path = public, pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'question', q.question, 'question_mayek', q.question_mayek,
           'question_mayek_font', q.question_mayek_font, 'diagram_url', q.diagram_url)
         order by q.created_at, q.id), '[]'::jsonb)
    from qbank_cast_sessions s
    join qbank_questions q on q.subject = s.subject and q.chapter = s.chapter
   where s.id = p_session and s.created_at > now() - interval '12 hours';
$$;

create or replace function public.qbank_cast_position(p_session text)
returns integer language sql stable security definer set search_path = public, pg_catalog as $$
  select slide_index from qbank_cast_sessions where id = p_session;
$$;

revoke all on function public.qbank_cast_slides(text), public.qbank_cast_position(text) from public;
grant execute on function public.qbank_cast_slides(text), public.qbank_cast_position(text) to anon, authenticated;

commit;
