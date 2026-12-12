-- What a campaign costs and how long it runs, set on the Marketing screen (services/admin.js): a
-- budget in dollars, the day it starts and how many days it runs. The budget and the length may be
-- left out. With all three, the budget is taken as spent evenly over the run.
alter table campaigns add column budget numeric(10, 2);
alter table campaigns add column starts_on date not null default current_date;
alter table campaigns add column duration_days integer;
update campaigns set starts_on = created_at::date;

-- Click-throughs: how many times a landing page was opened on each day with each set of parameters
-- (public/lp.js). These are totals only: nothing here says who opened it. A parameter the link did
-- not carry is kept as ''.
create table landing_visits (
  day date not null default current_date,
  landing text not null,
  source text not null default '',
  medium text not null default '',
  campaign text not null default '',
  ad text not null default '',
  visits integer not null default 0,
  primary key (day, landing, source, medium, campaign, ad)
);
