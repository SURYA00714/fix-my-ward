-- Fix My Ward — Local SQLite SQL Schema
-- Automatically initialized when running in local SQL mode (DB_MODE=sqlite)

CREATE TABLE IF NOT EXISTS users (
  _id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'citizen',
  phone TEXT DEFAULT '',
  ward TEXT DEFAULT '',
  avatar TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_role_created ON users(role, createdAt);
CREATE INDEX IF NOT EXISTS idx_users_ward ON users(ward);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

CREATE TABLE IF NOT EXISTS admins (
  _id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  department TEXT DEFAULT 'General Administration',
  designation TEXT DEFAULT 'Municipal Administrator',
  avatar TEXT DEFAULT '',
  isActive INTEGER NOT NULL DEFAULT 1,
  lastLogin TEXT DEFAULT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS issues (
  _id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  locationText TEXT DEFAULT '',
  location TEXT NOT NULL, -- JSON: {"type":"Point","coordinates":[lng,lat]}
  images TEXT NOT NULL DEFAULT '[]', -- JSON array of image strings
  status TEXT NOT NULL DEFAULT 'Pending',
  priority TEXT NOT NULL DEFAULT 'Low',
  department TEXT DEFAULT '',
  assignedOfficer TEXT DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0,
  upvotes TEXT NOT NULL DEFAULT '[]', -- JSON array of User _ids
  reportedBy TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  FOREIGN KEY (reportedBy) REFERENCES users(_id)
);
CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(status);
CREATE INDEX IF NOT EXISTS idx_issues_priority ON issues(priority);
CREATE INDEX IF NOT EXISTS idx_issues_category ON issues(category);
CREATE INDEX IF NOT EXISTS idx_issues_department ON issues(department);
CREATE INDEX IF NOT EXISTS idx_issues_created ON issues(createdAt);

CREATE TABLE IF NOT EXISTS issue_histories (
  _id TEXT PRIMARY KEY,
  issue TEXT NOT NULL,
  admin TEXT NOT NULL,
  action TEXT NOT NULL,
  oldValue TEXT DEFAULT NULL, -- JSON
  newValue TEXT DEFAULT NULL, -- JSON
  note TEXT DEFAULT '',
  metadata TEXT NOT NULL DEFAULT '{}', -- JSON
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  FOREIGN KEY (issue) REFERENCES issues(_id),
  FOREIGN KEY (admin) REFERENCES admins(_id)
);
CREATE INDEX IF NOT EXISTS idx_history_issue_created ON issue_histories(issue, createdAt);
CREATE INDEX IF NOT EXISTS idx_history_action ON issue_histories(action);

CREATE TABLE IF NOT EXISTS notifications (
  _id TEXT PRIMARY KEY,
  recipient TEXT NOT NULL,
  userId TEXT DEFAULT NULL,
  recipientType TEXT NOT NULL DEFAULT 'Admin',
  sender TEXT DEFAULT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'Information',
  priority TEXT NOT NULL DEFAULT 'Medium',
  relatedIssue TEXT DEFAULT NULL,
  issueId TEXT DEFAULT NULL,
  department TEXT DEFAULT 'General',
  status TEXT NOT NULL DEFAULT 'Delivered',
  read INTEGER NOT NULL DEFAULT 0,
  deliveryChannel TEXT NOT NULL DEFAULT 'In-App',
  metadata TEXT NOT NULL DEFAULT '{}', -- JSON
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_recipient_read ON notifications(recipient, read, createdAt);
CREATE INDEX IF NOT EXISTS idx_notif_type_created ON notifications(recipientType, createdAt);

CREATE TABLE IF NOT EXISTS system_configs (
  _id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE DEFAULT 'GLOBAL_SYSTEM_CONFIG',
  preferences TEXT NOT NULL DEFAULT '{}', -- JSON
  departments TEXT NOT NULL DEFAULT '[]', -- JSON
  categories TEXT NOT NULL DEFAULT '[]', -- JSON
  wards TEXT NOT NULL DEFAULT '[]', -- JSON
  roles TEXT NOT NULL DEFAULT '[]', -- JSON
  templates TEXT NOT NULL DEFAULT '[]', -- JSON
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
