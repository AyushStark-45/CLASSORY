create table profiles(id uuid primary key references auth.users on delete cascade, name text not null, role text not null check(role in('teacher','student')));
create table classes(id uuid primary key default gen_random_uuid(), name text not null, university text not null, code text unique not null default substr(md5(gen_random_uuid()::text),1,8), teacher_id uuid not null default auth.uid() references profiles);
create table members(class_id uuid references classes on delete cascade, user_id uuid references profiles on delete cascade, primary key(class_id,user_id));
create table posts(id bigint generated always as identity primary key, class_id uuid not null references classes on delete cascade, author_id uuid not null default auth.uid() references profiles, kind text not null check(kind in('notice','assignment','chat')), body text not null, due date, created_at timestamptz default now());
create table submissions(post_id bigint references posts on delete cascade, student_id uuid default auth.uid() references profiles, link text not null, primary key(post_id,student_id));

create function new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into profiles values(new.id,new.raw_user_meta_data->>'name',new.raw_user_meta_data->>'role'); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function new_user();

create function is_teacher(c uuid) returns boolean language sql security definer set search_path=public as
$$ select exists(select 1 from classes where id=c and teacher_id=auth.uid()) $$;
create function in_class(c uuid) returns boolean language sql security definer set search_path=public as
$$ select is_teacher(c) or exists(select 1 from members where class_id=c and user_id=auth.uid()) $$;
create function shares_class(u uuid) returns boolean language sql security definer set search_path=public as
$$ select exists(select 1 from classes c where in_class(c.id) and (c.teacher_id=u or exists(select 1 from members m where m.class_id=c.id and m.user_id=u))) $$;
create function join_class(join_code text) returns void language plpgsql security definer set search_path=public as $$
declare c uuid;
begin select id into c from classes where code=lower(trim(join_code));
if c is null or auth.uid() is null then raise exception 'Wrong class code'; end if;
insert into members values(c,auth.uid()) on conflict do nothing; end $$;

alter table profiles enable row level security;
alter table classes enable row level security;
alter table members enable row level security;
alter table posts enable row level security;
alter table submissions enable row level security;

create policy p1 on profiles for select using(id=auth.uid() or shares_class(id));
create policy c1 on classes for select using(teacher_id=auth.uid() or in_class(id));
create policy c2 on classes for insert with check(teacher_id=auth.uid() and exists(select 1 from profiles where id=auth.uid() and role='teacher'));
create policy m1 on members for select using(in_class(class_id));
create policy po1 on posts for select using(in_class(class_id));
create policy po2 on posts for insert with check(author_id=auth.uid() and in_class(class_id) and (kind='chat' or is_teacher(class_id)));
create policy s1 on submissions for select using(student_id=auth.uid() or exists(select 1 from posts where id=post_id and is_teacher(class_id)));
create policy s2 on submissions for insert with check(student_id=auth.uid() and exists(select 1 from posts where id=post_id and kind='assignment' and in_class(class_id)));

grant select on profiles, members to authenticated;
grant select, insert on classes, posts, submissions to authenticated;
alter publication supabase_realtime add table posts;