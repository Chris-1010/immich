import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`CREATE TABLE "queue_activity" (
  "id" uuid NOT NULL DEFAULT immich_uuid_v7(),
  "queueName" character varying NOT NULL,
  "jobName" character varying NOT NULL,
  "entityId" uuid NOT NULL,
  "status" character varying NOT NULL,
  "startedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "finishedAt" timestamp with time zone,
  CONSTRAINT "queue_activity_pkey" PRIMARY KEY ("id")
);`.execute(db);
  await sql`CREATE INDEX "queue_activity_queueName_startedAt_idx" ON "queue_activity" ("queueName", "startedAt" DESC);`.execute(
    db,
  );
  await sql`CREATE TABLE "queue_activity_hourly" (
  "queueName" character varying NOT NULL,
  "hour" timestamp with time zone NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  CONSTRAINT "queue_activity_hourly_pkey" PRIMARY KEY ("queueName", "hour")
);`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP TABLE "queue_activity_hourly";`.execute(db);
  await sql`DROP TABLE "queue_activity";`.execute(db);
}
