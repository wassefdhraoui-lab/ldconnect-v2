-- Run in the SQL editor of the private Supabase project.
begin;

create schema if not exists ld_private;
revoke all on schema ld_private from public, anon, authenticated;

create table if not exists ld_private.customer_outbox (
  request_id uuid primary key,
  state text not null check (state in (
    'pending-smtp', 'smtp-accepted', 'automation-pending', 'automation-processing',
    'completed', 'retry-required', 'manual-review', 'ambiguous-smtp'
  )),
  payload jsonb,
  files jsonb,
  smtp_accepted_at timestamptz,
  smtp_reconciled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  due_at timestamptz,
  lease uuid,
  failures integer not null default 0,
  code text
);
alter table ld_private.customer_outbox enable row level security;
revoke all on ld_private.customer_outbox from public, anon, authenticated;

create index if not exists customer_outbox_due on ld_private.customer_outbox (due_at) where due_at is not null;
create index if not exists customer_outbox_review on ld_private.customer_outbox (updated_at desc)
  where state in ('manual-review', 'ambiguous-smtp');

create or replace function public.ld_automation_enqueue(p_request jsonb, p_files jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_files) is distinct from 'array'
      or jsonb_typeof(p_request->'attachments') is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_files) <> jsonb_array_length(p_request->'attachments')
      or jsonb_array_length(p_files) > 10 then return false; end if;
  insert into ld_private.customer_outbox (request_id, state, payload, files, due_at)
  values ((p_request->>'requestId')::uuid, 'pending-smtp', p_request - 'emailAcceptedAt', p_files, now() + interval '2 minutes')
  on conflict (request_id) do nothing;
  return found;
end;
$$;

create or replace function public.ld_automation_smtp(p_id uuid, p_outcome text, p_accepted_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome not in ('accepted', 'rejected', 'ambiguous') or p_outcome is null then return false; end if;
  update ld_private.customer_outbox
  set state = case p_outcome when 'accepted' then 'smtp-accepted' when 'rejected' then 'manual-review' else 'ambiguous-smtp' end,
      smtp_accepted_at = case when p_outcome = 'accepted' then p_accepted_at end,
      due_at = case when p_outcome = 'accepted' then now() end,
      code = case p_outcome when 'rejected' then 'smtp-rejected' when 'ambiguous' then 'smtp-unconfirmed' end,
      updated_at = now()
  where request_id = p_id and state = 'pending-smtp'
    and (p_outcome <> 'accepted' or p_accepted_at between (payload->>'submissionDate')::timestamptz and now() + interval '30 seconds');
  return found;
end;
$$;

create or replace function public.ld_automation_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  job ld_private.customer_outbox%rowtype;
begin
  with expired as (
    select request_id from ld_private.customer_outbox
    where state in ('pending-smtp', 'automation-processing') and due_at <= now()
    order by due_at limit 10 for update skip locked
  )
  update ld_private.customer_outbox o
  set state = case when o.state = 'pending-smtp' then 'ambiguous-smtp'
                   when o.failures >= 7 then 'manual-review' else 'retry-required' end,
      code = case when o.state = 'pending-smtp' then 'smtp-unconfirmed' else 'worker-interrupted' end,
      due_at = case when o.state = 'automation-processing' and o.failures < 7
        then now() + make_interval(secs => least(1800, 30 * (1 << least(o.failures, 6)))) end,
      failures = o.failures + case when o.state = 'automation-processing' then 1 else 0 end,
      lease = null, updated_at = now()
  from expired where o.request_id = expired.request_id;

  select * into job from ld_private.customer_outbox
  where state in ('smtp-accepted', 'automation-pending', 'retry-required')
    and smtp_accepted_at is not null and due_at <= now()
  order by due_at limit 1 for update skip locked;
  if not found then return null; end if;

  update ld_private.customer_outbox
  set state = 'automation-processing', lease = gen_random_uuid(),
      due_at = now() + interval '2 minutes', updated_at = now()
  where request_id = job.request_id returning * into job;
  return jsonb_build_object('lease', job.lease, 'request', job.payload || jsonb_build_object(
    'emailAcceptedAt', to_char(job.smtp_accepted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ));
end;
$$;

create or replace function public.ld_automation_file(p_id uuid, p_lease uuid, p_index integer)
returns text language sql security definer set search_path = '' as $$
  select files->>p_index from ld_private.customer_outbox
  where request_id = p_id and lease = p_lease and state = 'automation-processing'
    and due_at > now() and smtp_accepted_at is not null and p_index between 0 and 9;
$$;

create or replace function public.ld_automation_finish(p_id uuid, p_lease uuid, p_outcome text, p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome not in ('completed', 'pending', 'paused', 'retry', 'review') or p_outcome is null then return false; end if;
  update ld_private.customer_outbox
  set state = case when p_outcome = 'completed' then 'completed' when p_outcome = 'pending' then 'automation-pending'
                   when p_outcome = 'review' or (p_outcome = 'retry' and failures >= 7) then 'manual-review'
                   else 'retry-required' end,
      due_at = case when p_outcome = 'pending' then now()
                    when p_outcome = 'paused' then now() + interval '5 minutes'
                    when p_outcome = 'retry' and failures < 7
                    then now() + make_interval(secs => least(1800, 30 * (1 << least(failures, 6)))) end,
      failures = case when p_outcome = 'pending' then 0 when p_outcome = 'retry' then failures + 1 else failures end,
      payload = case when p_outcome <> 'completed' then payload end,
      files = case when p_outcome <> 'completed' then files end,
      code = left(p_code, 80), lease = null, updated_at = now()
  where request_id = p_id and lease = p_lease and state = 'automation-processing'
    and due_at > now() and smtp_accepted_at is not null;
  return found;
end;
$$;

create or replace function public.ld_automation_review(p_action text, p_id uuid, p_accepted_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_action = 'list' then
    select coalesce(jsonb_agg(to_jsonb(review) order by updated_at desc), '[]'::jsonb) into result
    from (select request_id, state, updated_at, code from ld_private.customer_outbox
          where state in ('manual-review', 'ambiguous-smtp') order by updated_at desc limit 50) review;
    return result;
  elsif p_action = 'retry' then
    update ld_private.customer_outbox set state = 'automation-pending', code = null, due_at = now(), failures = 0, updated_at = now()
    where request_id = p_id and state in ('manual-review', 'retry-required') and smtp_accepted_at is not null;
    return to_jsonb(found);
  elsif p_action = 'confirm-smtp' then
    update ld_private.customer_outbox set state = 'smtp-accepted', smtp_accepted_at = p_accepted_at,
      smtp_reconciled_at = now(), code = null, due_at = now(), updated_at = now()
    where request_id = p_id and state = 'ambiguous-smtp'
      and p_accepted_at between (payload->>'submissionDate')::timestamptz and now() + interval '30 seconds';
    return to_jsonb(found);
  elsif p_action = 'inspect' then
    select to_jsonb(summary) into result from (
      select request_id, state, updated_at, due_at, failures, code, smtp_accepted_at, smtp_reconciled_at
      from ld_private.customer_outbox where request_id = p_id
    ) summary;
    return result;
  end if;
  return null;
end;
$$;

revoke execute on function public.ld_automation_enqueue(jsonb, jsonb),
  public.ld_automation_smtp(uuid, text, timestamptz), public.ld_automation_claim(),
  public.ld_automation_file(uuid, uuid, integer), public.ld_automation_finish(uuid, uuid, text, text),
  public.ld_automation_review(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.ld_automation_enqueue(jsonb, jsonb),
  public.ld_automation_smtp(uuid, text, timestamptz), public.ld_automation_claim(),
  public.ld_automation_file(uuid, uuid, integer), public.ld_automation_finish(uuid, uuid, text, text),
  public.ld_automation_review(text, uuid, timestamptz) to service_role;

commit;
