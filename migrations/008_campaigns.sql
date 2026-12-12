-- Campaigns an admin defines on the Marketing screen (services/admin.js). Each names a landing
-- page and the parameters its links carry. A sign-up belongs to a campaign when its came_from has
-- that page and every parameter the campaign gives; a parameter left null matches anything.
create table campaigns (
  id bigserial primary key,
  name text not null,
  landing text not null,
  source text,
  medium text,
  campaign text,
  ad text,
  created_at timestamptz not null default now()
);
