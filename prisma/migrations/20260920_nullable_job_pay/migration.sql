-- Allow a job to record "no wage stated" instead of an invented range.
ALTER TABLE "Job" ALTER COLUMN "payMin" DROP NOT NULL;
ALTER TABLE "Job" ALTER COLUMN "payMax" DROP NOT NULL;
