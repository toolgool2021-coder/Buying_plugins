CREATE TABLE `order_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`rev` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `orders` ADD `trashed` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `seen` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `search` text;