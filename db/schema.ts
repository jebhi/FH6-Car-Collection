export const collectionStateSchemaSql = `
CREATE TABLE IF NOT EXISTS collection_state (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
)
`;
