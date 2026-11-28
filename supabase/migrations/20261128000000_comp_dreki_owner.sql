-- Automatically grant 'pro' (includes all Premium + Pro features) at no charge
-- when dreki.solutions@gmail.com creates or updates their profile.

create or replace function public.lock_plan_column()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  jwt_role text := coalesce(
    current_setting('request.jwt.claims', true)::jsonb ->> 'role',
    ''
  );
begin
  if exists (
    select 1 from auth.users u
    where u.id = new.id and lower(u.email) = 'dreki.solutions@gmail.com'
  ) then
    new.plan := 'pro';
    return new;
  end if;

  if jwt_role <> 'service_role' then
    if tg_op = 'INSERT' then
      new.plan := 'free';
    elsif tg_op = 'UPDATE' then
      new.plan := old.plan;
    end if;
  end if;
  return new;
end;
$$;
