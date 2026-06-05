ALTER TABLE links ADD COLUMN original_title TEXT;--> statement-breakpoint
UPDATE links SET original_title = title WHERE original_title IS NULL;--> statement-breakpoint
UPDATE smart_collections SET display_settings = '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false}' WHERE display_settings = '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":false,"showRating":false,"showDates":false,"showVisitCount":false,"showSource":false}';
