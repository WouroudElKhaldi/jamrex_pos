-- Each person's own look of the app.
ALTER TABLE "Employee" ADD COLUMN "appearance" JSONB NOT NULL DEFAULT '{}';
