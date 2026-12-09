/* ------------------------------------------------------------------
   Database tables, as ordered migrations. Never edit a migration that
   has already shipped; add a new one to the end of the list instead.
   Statements are separated by "--;".
------------------------------------------------------------------- */
export const SCHEMA: string[] = [
  /* 1: pilot tables */ `
create table admins (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  name text not null,
  email text,
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_active_at timestamptz
);--;

create sequence collector_code_seq;--;
create table collectors (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('COL-' || lpad(nextval('collector_code_seq')::text, 3, '0')),
  name text not null,
  phone text not null,
  email text not null unique,
  password_hash text not null,
  must_change_password boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  last_sync_at timestamptz,
  pending_count int not null default 0,
  app_version text
);--;

create table sessions (
  token_hash text primary key,
  kind text not null check (kind in ('admin', 'collector')),
  user_id uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);--;

create table areas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  polygon jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);--;

create table properties (
  id uuid primary key,
  address text not null,
  district text,
  lat double precision not null,
  lng double precision not null,
  gps_accuracy real,
  area_id uuid references areas(id) on delete set null,
  collection_days smallint[] not null default '{}',
  registered_by uuid references collectors(id),
  registered_at timestamptz not null,
  received_at timestamptz not null default now(),
  possible_duplicate_of uuid references properties(id),
  removed_at timestamptz
);--;

create table residents (
  id uuid primary key,
  property_id uuid not null references properties(id),
  full_name text,
  phone text,
  consent boolean not null,
  consent_at timestamptz not null,
  consent_by uuid references collectors(id),
  received_at timestamptz not null default now(),
  erased_at timestamptz,
  erased_by uuid references admins(id),
  erase_reason text
);--;

create sequence qr_seq;--;
create table qr_codes (
  code text primary key,
  state text not null default 'unused' check (state in ('unused', 'linked', 'retired')),
  created_at timestamptz not null default now(),
  printed_count int not null default 0
);--;

create sequence bin_seq;--;
create table bins (
  id uuid primary key,
  code text not null unique default ('BN-' || lpad(nextval('bin_seq')::text, 5, '0')),
  property_id uuid not null references properties(id),
  waste_type text not null check (waste_type in ('General', 'Recyclable', 'Organic')),
  size text not null,
  qr_code text unique references qr_codes(code),
  lat double precision not null,
  lng double precision not null,
  created_by uuid references collectors(id),
  created_at timestamptz not null,
  received_at timestamptz not null default now(),
  retired_at timestamptz,
  retired_reason text
);--;

create table scans (
  id uuid primary key,
  bin_id uuid not null references bins(id),
  collector_id uuid not null references collectors(id),
  scanned_at timestamptz not null,
  received_at timestamptz not null default now(),
  lat double precision,
  lng double precision,
  accuracy real,
  distance_m real,
  result text not null check (result in ('collected', 'unverified', 'not_collected')),
  reason text
);--;
create index scans_time on scans (scanned_at);--;
create index scans_bin on scans (bin_id);--;

create table reports (
  id uuid primary key,
  kind text not null check (kind in ('Overflow', 'Illegal dumping', 'Damaged bin', 'Missed pickup', 'Full bin')),
  bin_id uuid references bins(id),
  property_id uuid references properties(id),
  lat double precision,
  lng double precision,
  note text,
  collector_id uuid not null references collectors(id),
  reported_at timestamptz not null,
  received_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolved_at timestamptz,
  resolution text
);--;
create index reports_time on reports (reported_at);--;

create table photos (
  id uuid primary key,
  owner_type text not null check (owner_type in ('property', 'bin', 'report', 'report_after')),
  owner_id uuid not null,
  path text not null,
  mime text not null,
  bytes int not null,
  taken_at timestamptz,
  received_at timestamptz not null default now()
);--;
create index photos_owner on photos (owner_type, owner_id);--;

create table events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  title text not null,
  detail text,
  link text,
  read_at timestamptz
);--;
create index events_time on events (at desc);
`,
  // 2: collectors sign in with a code sent to their email (no passwords)
  `
alter table collectors alter column password_hash drop not null;--;
alter table collectors add column first_signed_in_at timestamptz;--;
update collectors set first_signed_in_at = coalesce(last_seen_at, created_at) where not must_change_password;--;
create table login_codes (
  id bigint generated always as identity primary key,
  collector_id uuid not null references collectors(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz
);--;
create index login_codes_collector on login_codes (collector_id, created_at desc);
`,
  // 3: each household is on one collector's round, with an optional note on how to get to the bin
  `
alter table properties add column collector_id uuid references collectors(id);--;
alter table properties add column access_note text;--;
update properties set collector_id = registered_by where collector_id is null;--;
create index properties_collector on properties (collector_id);
`,
  // 4: collectors can sign up themselves (an admin approves them first), and phones share their position during rounds
  `
alter table collectors add column status text not null default 'approved' check (status in ('pending', 'approved', 'declined'));--;
alter table collectors add column email_verified_at timestamptz;--;
alter table collectors add column self_signup boolean not null default false;--;
alter table collectors add column decided_at timestamptz;--;
alter table collectors add column decided_by uuid references admins(id);--;
update collectors set email_verified_at = first_signed_in_at where first_signed_in_at is not null;--;
create table positions (
  id bigint generated always as identity primary key,
  collector_id uuid not null references collectors(id) on delete cascade,
  at timestamptz not null,
  lat double precision not null,
  lng double precision not null,
  accuracy real
);--;
create index positions_collector_time on positions (collector_id, at desc);
`,
  // 5: an admin team with roles; new admins are invited by email and set their own password
  `
alter table admins add column role text not null default 'super_admin' check (role in ('super_admin', 'operations', 'viewer'));--;
alter table admins alter column password_hash drop not null;--;
alter table admins add column invited_by uuid references admins(id);--;
alter table admins add column password_set_at timestamptz;--;
alter table admins add column deactivated_at timestamptz;--;
create table admin_links (
  id bigint generated always as identity primary key,
  admin_id uuid not null references admins(id) on delete cascade,
  token_hash text not null unique,
  purpose text not null check (purpose in ('invite', 'reset')),
  created_by uuid references admins(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);--;
create index admin_links_admin on admin_links (admin_id, created_at desc);
`,
  // 6: audit log: append-only and hash-chained (each entry carries the previous entry's fingerprint)
  `
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null,
  actor_kind text not null check (actor_kind in ('admin', 'collector', 'system')),
  actor_id uuid,
  actor_name text not null,
  action text not null,
  entity text,
  entity_id text,
  summary text not null,
  before text,
  after text,
  prev_hash text not null,
  hash text not null unique
);--;
create index audit_log_time on audit_log (at desc);--;
create index audit_log_actor on audit_log (actor_id, at desc);--;
create index audit_log_entity on audit_log (entity, entity_id);--;
create function audit_log_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'The audit log can only be added to. Entries can''t be changed or deleted.';
end
$$;--;
create trigger audit_log_no_update before update or delete on audit_log for each row execute function audit_log_append_only();--;
create trigger audit_log_no_truncate before truncate on audit_log for each statement execute function audit_log_append_only();
`,
  // 7: review queue: collectors propose corrections, admins decide on possible duplicate households
  `
alter table properties add column duplicate_decision text check (duplicate_decision in ('different', 'merged'));--;
alter table properties add column duplicate_decided_at timestamptz;--;
alter table properties add column duplicate_decided_by uuid references admins(id);--;
alter table properties add column merged_into uuid references properties(id);--;
alter table scans add column original_result text;--;
alter table scans add column original_reason text;--;
alter table scans add column corrected_at timestamptz;--;
create table corrections (
  id uuid primary key,
  collector_id uuid not null references collectors(id),
  kind text not null check (kind in ('scan_result', 'bin_size', 'waste_type', 'address')),
  target_id uuid not null,
  property_id uuid references properties(id),
  from_value text,
  to_value text not null,
  note text,
  created_at timestamptz not null,
  received_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_at timestamptz,
  decided_by uuid references admins(id),
  decision_note text
);--;
create index corrections_status on corrections (status, created_at desc);--;
create index corrections_collector on corrections (collector_id, created_at desc);
`,
  // 8: contractors (the companies collectors work for), so AEPB can see each one's results
  `
create table contractors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  phone text,
  email text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);--;
create unique index contractors_name on contractors (lower(name));--;
alter table collectors add column contractor_id uuid references contractors(id);--;
create index collectors_contractor on collectors (contractor_id);
`,
  // 9: admins add households and bins from the dashboard, put labels on bins and replace them.
  // A bin placed on the dashboard map gets its exact spot from the collector's first scan at the bin (gps_locked_at).
  `
alter table properties add column added_by_admin uuid references admins(id);--;
alter table residents add column consent_by_admin uuid references admins(id);--;
alter table bins add column added_by_admin uuid references admins(id);--;
alter table bins add column gps_locked_at timestamptz;--;
update bins set gps_locked_at = created_at;--;
alter table qr_codes add column linked_at timestamptz;--;
alter table qr_codes add column retired_at timestamptz;--;
alter table qr_codes add column retired_reason text;--;
update qr_codes q set linked_at = b.created_at from bins b where b.qr_code = q.code;--;
alter table bins add column replaced_qr_codes text[] not null default '{}'
`,
  // 10: labels made at registration are printed and delivered later; record when, where they went (on the bin or the
  // gate/wall) and who marked it. Labels already on bins count as delivered. Collectors can report a label on the wrong bin.
  `
alter table qr_codes add column printed_at timestamptz;--;
alter table qr_codes add column delivered_at timestamptz;--;
alter table qr_codes add column placed_on text check (placed_on in ('bin', 'property'));--;
alter table qr_codes add column delivered_by uuid references admins(id);--;
update qr_codes set printed_at = created_at where printed_count > 0;--;
update qr_codes set delivered_at = linked_at, placed_on = 'bin' where state = 'linked';--;
alter table reports drop constraint reports_kind_check;--;
alter table reports add constraint reports_kind_check check (kind in ('Overflow', 'Illegal dumping', 'Damaged bin', 'Missed pickup', 'Full bin', 'Wrong label'))
`,
  // 11: residents' accounts; reports from residents and bin scans, replies, disputes and jobs
  `
create table resident_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  phone text not null,
  property_id uuid references properties(id),
  resident_row_id uuid references residents(id),
  status text not null check (status in ('pending', 'approved', 'rejected')),
  reject_reason text,
  self_signup boolean not null default false,
  signup jsonb,
  email_verified_at timestamptz,
  first_signed_in_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  created_by_admin uuid references admins(id),
  decided_at timestamptz,
  decided_by uuid references admins(id),
  closed_at timestamptz
);--;
create unique index resident_accounts_email on resident_accounts (lower(email)) where closed_at is null;--;
create unique index resident_accounts_household on resident_accounts (property_id) where closed_at is null and status <> 'rejected' and property_id is not null;--;
alter table login_codes alter column collector_id drop not null;--;
alter table login_codes add column resident_id uuid references resident_accounts(id) on delete cascade;--;
alter table login_codes add constraint login_codes_one_owner check ((collector_id is not null) <> (resident_id is not null));--;
create index login_codes_resident on login_codes (resident_id, created_at desc);--;
alter table sessions drop constraint sessions_kind_check;--;
alter table sessions add constraint sessions_kind_check check (kind in ('admin', 'collector', 'resident'));--;
alter table audit_log drop constraint audit_log_actor_kind_check;--;
alter table audit_log add constraint audit_log_actor_kind_check check (actor_kind in ('admin', 'collector', 'resident', 'system'));--;
alter table reports add column reporter text not null default 'collector' check (reporter in ('collector', 'resident', 'anonymous'));--;
alter table reports add column resident_id uuid references resident_accounts(id);--;
alter table reports add column subject_collector_id uuid references collectors(id);--;
alter table reports add column scan_id uuid references scans(id);--;
alter table reports add column missed_date date;--;
alter table reports add column caller_name text;--;
alter table reports add column caller_phone text;--;
alter table reports add column dispute_decision text check (dispute_decision in ('confirmed', 'not_happened'));--;
alter table reports add column decided_by uuid references admins(id);--;
alter table reports add column decided_at timestamptz;--;
alter table reports add column job_collector_id uuid references collectors(id);--;
alter table reports add column job_instruction text;--;
alter table reports add column job_sent_at timestamptz;--;
alter table reports add column job_done_at timestamptz;--;
alter table reports add column job_note text;--;
alter table reports alter column collector_id drop not null;--;
alter table reports add constraint reports_collector_needed check (reporter <> 'collector' or collector_id is not null);--;
alter table reports drop constraint reports_status_check;--;
alter table reports add constraint reports_status_check check (status in ('open', 'in_progress', 'resolved'));--;
alter table reports drop constraint reports_kind_check;--;
alter table reports add constraint reports_kind_check check (kind in ('Overflow', 'Illegal dumping', 'Damaged bin', 'Missed pickup', 'Full bin', 'Wrong label', 'Problem with the collector', 'Bin damaged or stolen', 'Label torn or missing', 'Neighbour hiding bins or blocking collectors', 'Safety or something else', 'Disputed pickup'));--;
create unique index reports_one_dispute on reports (scan_id) where kind = 'Disputed pickup';--;
create index reports_job_open on reports (job_collector_id) where job_done_at is null;--;
create table report_replies (
  id bigint generated always as identity primary key,
  report_id uuid not null references reports(id),
  at timestamptz not null default now(),
  admin_id uuid not null references admins(id),
  body text not null
);--;
create index report_replies_report on report_replies (report_id, at)
`,
  /* 12: profile pictures for admins, collectors and resident accounts */ `
alter table photos drop constraint photos_owner_type_check;--;
alter table photos add constraint photos_owner_type_check check (owner_type in ('property', 'bin', 'report', 'report_after', 'admin_face', 'collector_face', 'resident_face'))
`,
  /* 13: messages sent from the public website's contact form */ `
create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  topic text not null check (topic in ('register', 'missed', 'bin', 'other')),
  message text not null,
  ip text,
  created_at timestamptz not null default now()
);--;
create index contact_messages_time on contact_messages (created_at)
`,
  /* 14: "Track your collector": each resident's "Notify me when collected" switch (on unless turned off),
     and the household's quick rating of a day's collection (one per household per day, changeable that day) */ `
alter table resident_accounts add column notify_collected boolean not null default true;--;
create table pickup_ratings (
  property_id uuid not null references properties(id),
  date date not null,
  rating smallint not null check (rating between 1 and 4),
  resident_id uuid references resident_accounts(id),
  at timestamptz not null default now(),
  primary key (property_id, date)
)
`,
  /* 15: alerts on a locked phone (web push) for "Track your collector": each resident phone that allowed alerts,
     the server's own push keys (made once, never shown), and which alert went to which household on which day (once each) */ `
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references resident_accounts(id),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);--;
create index push_subscriptions_resident on push_subscriptions (resident_id);--;
create table app_settings (
  key text primary key,
  value text not null
);--;
create table push_sent (
  property_id uuid not null references properties(id),
  date date not null,
  kind text not null check (kind in ('nearly', 'collected')),
  at timestamptz not null default now(),
  primary key (property_id, date, kind)
)
`,
  /* 16: households and residents. A place is a household (an owner; everyone there shares its bins; it can list units)
     or a resident (one person on a big estate that shares an address, with their own bins and their house or flat).
     Units: a household's flats or houses, each a label and a person's name (with consent). No sign-in, no bins. */ `
alter table properties add column kind text not null default 'household' check (kind in ('household', 'resident'));--;
alter table properties add column unit text;--;
create table units (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id),
  label text not null,
  full_name text,
  consent_at timestamptz not null,
  added_by_resident uuid references resident_accounts(id),
  added_by_admin uuid references admins(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  erased_at timestamptz,
  erased_by uuid references admins(id)
);--;
create unique index units_label on units (property_id, lower(btrim(label))) where removed_at is null;--;
create index units_property on units (property_id) where removed_at is null
`,
]
