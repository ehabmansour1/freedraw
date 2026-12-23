CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `drawing` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`settings` text NOT NULL,
	`rev` integer DEFAULT 0 NOT NULL,
	`purged_rev` integer DEFAULT 0 NOT NULL,
	`starred` integer DEFAULT false NOT NULL,
	`share_mode` text DEFAULT 'off' NOT NULL,
	`share_token` text,
	`count` integer DEFAULT 0 NOT NULL,
	`thumb_rev` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`trashed_at` integer,
	`snapshot_at` integer NOT NULL,
	`title_key` text NOT NULL,
	`search` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drawing_share_token_unique` ON `drawing` (`share_token`);--> statement-breakpoint
CREATE INDEX `drawing_owner` ON `drawing` (`owner_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `element` (
	`drawing_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`version` integer NOT NULL,
	`nonce` integer NOT NULL,
	`deleted` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`search` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`drawing_id`, `id`),
	FOREIGN KEY (`drawing_id`) REFERENCES `drawing`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `element_rev` ON `element` (`drawing_id`,`rev`);--> statement-breakpoint
CREATE TABLE `file` (
	`drawing_id` text NOT NULL,
	`id` text NOT NULL,
	`mime` text NOT NULL,
	`created_at` integer NOT NULL,
	`data` blob NOT NULL,
	PRIMARY KEY(`drawing_id`, `id`),
	FOREIGN KEY (`drawing_id`) REFERENCES `drawing`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `passkey` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`public_key` text NOT NULL,
	`user_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`counter` integer NOT NULL,
	`device_type` text NOT NULL,
	`backed_up` integer NOT NULL,
	`transports` text,
	`created_at` integer,
	`aaguid` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `passkey_user` ON `passkey` (`user_id`);--> statement-breakpoint
CREATE INDEX `passkey_credential` ON `passkey` (`credential_id`);--> statement-breakpoint
CREATE TABLE `presence` (
	`drawing_id` text NOT NULL,
	`client` text NOT NULL,
	`seen_at` integer NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`drawing_id`, `client`),
	FOREIGN KEY (`drawing_id`) REFERENCES `drawing`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `presence_seen` ON `presence` (`seen_at`);--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer NOT NULL,
	`last_request` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rate_limit_key_unique` ON `rate_limit` (`key`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `thumb` (
	`drawing_id` text PRIMARY KEY NOT NULL,
	`mime` text NOT NULL,
	`data` blob NOT NULL,
	FOREIGN KEY (`drawing_id`) REFERENCES `drawing`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `version` (
	`id` text PRIMARY KEY NOT NULL,
	`drawing_id` text NOT NULL,
	`name` text,
	`rev` integer NOT NULL,
	`count` integer NOT NULL,
	`created_at` integer NOT NULL,
	`files` text NOT NULL,
	`data` blob NOT NULL,
	FOREIGN KEY (`drawing_id`) REFERENCES `drawing`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `version_drawing` ON `version` (`drawing_id`,`created_at`);