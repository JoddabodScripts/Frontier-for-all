-- 20260726140427_frontier_client_capability_requirements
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
-- The filename is the version this migration actually carries in the project's
-- own history, where it follows frontier_seed_bash_chat_client. The seven
-- migrations before it are tracked in the database but were never checked in as
-- files, so this is the first file in a series that started without them. It
-- assumes the schema those seven built already exists; it cannot create one.
--
-- Applied to the frontier-for-all project on 2026-07-26.

alter table public.oauth_clients
  add column if not exists requires jsonb default null;

comment on column public.oauth_clients.requires is
  'Capability requirements this client declares: tools, context_window, streaming, json_mode, vision. Null means none. Never names a provider or a model; the user still chooses which qualifying model runs.';
