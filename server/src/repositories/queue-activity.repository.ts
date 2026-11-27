import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DummyValue, GenerateSql } from 'src/decorators';
import { AssetType, JobName, QueueActivityStatus, QueueName } from 'src/enum';
import { DB } from 'src/schema';
import { asUuid } from 'src/utils/database';

/** How many rows each queue keeps in `queue_activity`. */
export const QUEUE_ACTIVITY_LIMIT = 30;

export interface QueueActivityItem {
  id: string;
  jobName: JobName;
  entityId: string;
  status: QueueActivityStatus;
  startedAt: Date;
  finishedAt: Date | null;
  assetId: string | null;
  assetOriginalFileName: string | null;
  assetType: AssetType | null;
}

export interface QueueActivityTotals {
  total: number;
  since: Date | null;
  last3Days: number;
}

@Injectable()
export class QueueActivityRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  /** Record a job as started and return the new row's id. */
  @GenerateSql({ params: [QueueName.ThumbnailGeneration, JobName.AssetGenerateThumbnails, DummyValue.UUID] })
  async start(queueName: QueueName, jobName: JobName, entityId: string): Promise<string> {
    const { id } = await this.db
      .insertInto('queue_activity')
      .values({ queueName, jobName, entityId: asUuid(entityId), status: QueueActivityStatus.InProgress })
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  }

  /** Delete all but the newest rows of a queue. */
  @GenerateSql({ params: [QueueName.ThumbnailGeneration, DummyValue.NUMBER] })
  async prune(queueName: QueueName, keep: number = QUEUE_ACTIVITY_LIMIT): Promise<void> {
    await this.db
      .deleteFrom('queue_activity')
      .where('queueName', '=', queueName)
      .where(
        'id',
        'not in',
        this.db
          .selectFrom('queue_activity')
          .select('id')
          .where('queueName', '=', queueName)
          .orderBy('startedAt', 'desc')
          .limit(keep),
      )
      .execute();
  }

  /** Mark a row finished. Returns the row's queue, or undefined when the row no longer exists. */
  @GenerateSql({ params: [DummyValue.UUID, QueueActivityStatus.Done] })
  async finish(id: string, status: QueueActivityStatus): Promise<QueueName | undefined> {
    const row = await this.db
      .updateTable('queue_activity')
      .set({ status, finishedAt: sql`now()` })
      .where('id', '=', asUuid(id))
      .returning('queueName')
      .executeTakeFirst();
    return row?.queueName;
  }

  /**
   * Mark the newest in-progress row for the job finished, for when the row id is not known. A job
   * name belongs to exactly one queue, so the queue does not need matching. Returns the row's queue,
   * or undefined when nothing matched.
   */
  @GenerateSql({ params: [JobName.AssetGenerateThumbnails, DummyValue.UUID, QueueActivityStatus.Done] })
  async finishLatest(jobName: JobName, entityId: string, status: QueueActivityStatus): Promise<QueueName | undefined> {
    const row = await this.db
      .updateTable('queue_activity')
      .set({ status, finishedAt: sql`now()` })
      .where(
        'id',
        '=',
        this.db
          .selectFrom('queue_activity')
          .select('id')
          .where('jobName', '=', jobName)
          .where('entityId', '=', asUuid(entityId))
          .where('status', '=', QueueActivityStatus.InProgress)
          .orderBy('startedAt', 'desc')
          .limit(1),
      )
      .returning('queueName')
      .executeTakeFirst();
    return row?.queueName;
  }

  /** Add one to the queue's count for the current hour. */
  @GenerateSql({ params: [QueueName.ThumbnailGeneration] })
  async incrementHourly(queueName: QueueName): Promise<void> {
    await this.db
      .insertInto('queue_activity_hourly')
      .values({ queueName, hour: sql`date_trunc('hour', now())`, count: 1 })
      .onConflict((oc) =>
        oc.columns(['queueName', 'hour']).doUpdateSet({ count: sql`"queue_activity_hourly"."count" + 1` }),
      )
      .execute();
  }

  /** Mark every in-progress row failed. Used at startup, when those rows belong to a worker that died. */
  @GenerateSql()
  async failInProgress(): Promise<void> {
    await this.db
      .updateTable('queue_activity')
      .set({ status: QueueActivityStatus.Failed, finishedAt: sql`now()` })
      .where('status', '=', QueueActivityStatus.InProgress)
      .execute();
  }

  /**
   * The queue's recent rows: in-progress ones first, newest start first, then the rest by when they
   * finished, newest first. The asset columns are set when `entityId` is an asset's id.
   */
  @GenerateSql({ params: [QueueName.ThumbnailGeneration] })
  getItems(queueName: QueueName, limit: number = QUEUE_ACTIVITY_LIMIT): Promise<QueueActivityItem[]> {
    return this.db
      .selectFrom('queue_activity')
      .leftJoin('asset', 'asset.id', 'queue_activity.entityId')
      .select([
        'queue_activity.id',
        'queue_activity.jobName',
        'queue_activity.entityId',
        'queue_activity.status',
        'queue_activity.startedAt',
        'queue_activity.finishedAt',
        'asset.id as assetId',
        'asset.originalFileName as assetOriginalFileName',
        'asset.type as assetType',
      ])
      .where('queue_activity.queueName', '=', queueName)
      .orderBy(sql`case when "queue_activity"."status" = ${QueueActivityStatus.InProgress} then 0 else 1 end`)
      .orderBy(sql`coalesce("queue_activity"."finishedAt", "queue_activity"."startedAt")`, 'desc')
      .limit(limit)
      .execute() as Promise<QueueActivityItem[]>;
  }

  /** Successful runs of the queue: all time, since when, and over the last 72 hours. */
  @GenerateSql({ params: [QueueName.ThumbnailGeneration] })
  async getTotals(queueName: QueueName): Promise<QueueActivityTotals> {
    const row = await this.db
      .selectFrom('queue_activity_hourly')
      .select([
        sql<string>`coalesce(sum("count"), 0)`.as('total'),
        sql<Date | null>`min("hour")`.as('since'),
        sql<string>`coalesce(sum("count") filter (where "hour" >= now() - interval '3 days'), 0)`.as('last3Days'),
      ])
      .where('queueName', '=', queueName)
      .executeTakeFirst();

    return {
      total: Number(row?.total ?? 0),
      since: row?.since ?? null,
      last3Days: Number(row?.last3Days ?? 0),
    };
  }
}
