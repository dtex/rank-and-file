-- Where a new account came from: the landing page it signed up on and the ad that led there,
-- as { landing, source, medium, campaign, ad } (services/accounts.js). It rides on the emailed
-- link, because the link may be opened in another browser, and is copied to the user it creates.
alter table login_tokens add column came_from jsonb;
alter table users add column came_from jsonb;
