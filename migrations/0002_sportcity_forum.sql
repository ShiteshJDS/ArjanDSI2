CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  home_location TEXT CHECK (
    home_location IS NULL OR home_location IN ('maashaven', 'barendrecht', 'amsterdam', 'denhaag')
  ),
  consent_given BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS forum_posts (
  id TEXT PRIMARY KEY,
  location_slug TEXT NOT NULL CHECK (
    location_slug IN ('maashaven', 'barendrecht', 'amsterdam', 'denhaag')
  ),
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  title TEXT NOT NULL,
  caption TEXT NOT NULL,
  likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS forum_likes (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES forum_posts (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS forum_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES forum_posts (id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS forum_posts_location_created_idx
  ON forum_posts (location_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS forum_comments_post_created_idx
  ON forum_comments (post_id, created_at);
CREATE INDEX IF NOT EXISTS forum_likes_user_idx
  ON forum_likes (user_id);

INSERT INTO forum_posts (id, location_slug, author_name, title, caption)
VALUES
  ('seed-maashaven-1', 'maashaven', 'Noor', 'Welke apparaten zijn fijn om mee te beginnen?', 'Ik ga binnenkort voor het eerst alleen. Met welke apparaten kan ik rustig starten?'),
  ('seed-maashaven-2', 'maashaven', 'Milan', 'Samen een rondje trainen?', 'Ik ben beginner en vind samen sporten net wat makkelijker. Iemand zin om een keer rustig te trainen?'),
  ('seed-maashaven-3', 'maashaven', 'Sara', 'Wanneer is het meestal wat rustiger?', 'Ik moet nog wennen aan de sportschool. Welke tijden zijn hier prettig als je rustig wilt beginnen?'),
  ('seed-barendrecht-1', 'barendrecht', 'Jesse', 'iemand in de buurt van barendrecht die samen wilt sporten', 'hey ik ben op zoek naar een sport partner'),
  ('seed-barendrecht-2', 'barendrecht', 'Aylin', 'Wat is een fijne eerste training?', 'Ik wil rustig beginnen en vroeg me af welke apparaten makkelijk zijn om uit te proberen.'),
  ('seed-barendrecht-3', 'barendrecht', 'Romy', 'Samen de drempel over?', 'Na een tijdje twijfelen wil ik weer starten. Een ontspannen sportmaatje lijkt me gezellig.'),
  ('seed-amsterdam-1', 'amsterdam', 'Luca', 'Eerste keer in de Arena-locatie', 'Welke apparaten raden jullie aan voor iemand die nog niet zo bekend is met krachttraining?'),
  ('seed-amsterdam-2', 'amsterdam', 'Yara', 'Rustige momenten om te oefenen?', 'Ik wil graag op mijn eigen tempo de apparaten leren kennen. Wanneer is het hier meestal wat minder druk?'),
  ('seed-amsterdam-3', 'amsterdam', 'Finn', 'Beginnersrondje samen doen?', 'Lijkt me leuk om met iemand anders een eenvoudige full-body training te proberen.'),
  ('seed-denhaag-1', 'denhaag', 'Lina', 'Welke apparaten zijn makkelijk te gebruiken?', 'Ik begin net met sporten. Hebben jullie tips voor apparaten met een duidelijke uitleg?'),
  ('seed-denhaag-2', 'denhaag', 'Omar', 'Wie wil rustig samen trainen?', 'Ik zoek iemand om af en toe samen een laagdrempelig rondje te doen. Geen ervaring nodig!'),
  ('seed-denhaag-3', 'denhaag', 'Eva', 'Handige tips voor een eerste bezoek?', 'Wat nemen jullie mee en hoe kiezen jullie een rustige plek om te beginnen?')
ON CONFLICT (id) DO NOTHING;
