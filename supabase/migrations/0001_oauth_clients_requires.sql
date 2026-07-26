-- 0001_oauth_clients_requires
--
-- What an application needs from a model, declared once at registration.
--
-- Nullable with no default, because most clients need nothing in particular and
-- the absence of a row value is the ordinary case rather than an empty object to
-- be interpreted. Validated in the application by parseRequirements() in
-- lib/capabilities.ts against a closed allow list of capability keys; nothing
-- here can name a provider or a model, and a check constraint would only
-- duplicate that list in a second place where it could drift.
--
-- No policy change. oauth_clients is already readable by any signed in user,
-- because the consent screen has to be able to name the application asking, and
-- it now also has to be able to state the application's requirements in plain
-- words before anyone approves anything. Nothing in this column is a secret: a
-- partner publishes it to its users by declaring it.
--
-- Note for anyone applying this by hand: as documented in docs/architecture.md,
-- this repository's Supabase schema was created through the SQL editor and is
-- not otherwise source-controlled. This file is the first migration checked in,
-- so it establishes the numbering rather than continuing it, and it assumes the
-- rest of the schema described in that document already exists.

alter table public.oauth_clients
  add column if not exists requires jsonb default null;

comment on column public.oauth_clients.requires is
  'Capability requirements this client declares: tools, context_window, streaming, json_mode, vision. Null means none. Never names a provider or a model; the user still chooses which qualifying model runs.';
