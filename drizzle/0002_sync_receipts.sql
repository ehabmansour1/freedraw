CREATE TABLE `receipt` (
	`drawing_id` text NOT NULL,
	`client` text NOT NULL,
	`push` text NOT NULL,
	`elements` text NOT NULL,
	`title` integer NOT NULL,
	`settings` integer NOT NULL,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`drawing_id`, `client`),
	FOREIGN KEY (`drawing_id`) REFERENCES `drawing`(`id`) ON UPDATE no action ON DELETE cascade
);
