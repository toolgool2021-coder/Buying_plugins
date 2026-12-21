CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`customer` text NOT NULL,
	`request` text NOT NULL,
	`price` integer,
	`stage` text NOT NULL,
	`created` integer NOT NULL,
	`updated` integer NOT NULL,
	`version` integer NOT NULL,
	`history` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `customer_updated` ON `orders` (`customer`,`updated`);--> statement-breakpoint
CREATE INDEX `orders_updated` ON `orders` (`updated`);--> statement-breakpoint
CREATE INDEX `customer_create` ON `orders` (`customer`,`created`);