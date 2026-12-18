-- Workhouse 403 Cloudflare D1 Schema
CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  externalKey TEXT UNIQUE,
  platform TEXT NOT NULL DEFAULT 'forum',
  caseCode TEXT NOT NULL,
  alias TEXT NOT NULL,
  displayName TEXT NOT NULL DEFAULT '',
  avatarUrl TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL,
  isPaid INTEGER NOT NULL DEFAULT 0,
  setup TEXT NOT NULL,
  sector TEXT NOT NULL,
  usesOAuth INTEGER NOT NULL DEFAULT 0,
  waitHours INTEGER NOT NULL DEFAULT 72,
  status TEXT NOT NULL,
  sourceLabel TEXT NOT NULL,
  sourceUrl TEXT NOT NULL,
  reportedDate TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  followersCount INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL,
  isCommunity INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cases_reported_date ON cases(reportedDate);
CREATE INDEX IF NOT EXISTS idx_cases_platform ON cases(platform);

CREATE TABLE IF NOT EXISTS thread_stats (
  topicId INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  postsCount INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  likeCount INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT ''
);
