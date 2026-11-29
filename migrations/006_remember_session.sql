-- Whether a sign-in asked to be remembered on that browser. A remembered session
-- lasts 30 days from its last use; any other ends with the browser, or after a day unused.
-- Sessions that already exist were given a 30-day cookie, so they count as remembered.
alter table sessions add column remember boolean not null default true;
alter table sessions alter column remember set default false;
