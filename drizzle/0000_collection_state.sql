CREATE TABLE IF NOT EXISTS `collection_state` (
  `id` text PRIMARY KEY NOT NULL,
  `payload` text NOT NULL,
  `updated_at` text NOT NULL
);
