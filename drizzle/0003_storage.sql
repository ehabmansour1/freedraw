ALTER TABLE `drawing` ADD `bytes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `drawing` SET `bytes` =
	(SELECT coalesce(sum(length(cast(`data` AS blob))), 0) FROM `element` WHERE `drawing_id` = `drawing`.`id`) +
	(SELECT coalesce(sum(length(`data`)), 0) FROM `file` WHERE `drawing_id` = `drawing`.`id`) +
	(SELECT coalesce(sum(length(`data`)), 0) FROM `version` WHERE `drawing_id` = `drawing`.`id`) +
	(SELECT coalesce(sum(length(`data`)), 0) FROM `thumb` WHERE `drawing_id` = `drawing`.`id`);--> statement-breakpoint
CREATE INDEX `drawing_bytes` ON `drawing` (`owner_id`,`bytes`);