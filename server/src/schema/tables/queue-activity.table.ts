import { JobName, QueueActivityStatus, QueueName } from 'src/enum';
import { Column, Generated, Index, PrimaryColumn, Table, Timestamp } from 'src/sql-tools';

/**
 * One job run in a queue, recorded by the microservices worker so the admin queue page can show
 * recent activity. Each queue keeps only its newest rows; older ones are pruned as new jobs start.
 * `entityId` is the job's `data.id`, which is usually an asset id but can be any entity's id.
 */
@Table('queue_activity')
@Index({ name: 'queue_activity_queueName_startedAt_idx', expression: `"queueName", "startedAt" DESC` })
export class QueueActivityTable {
  @PrimaryColumn({ type: 'uuid', default: () => 'immich_uuid_v7()' })
  id!: Generated<string>;

  @Column()
  queueName!: QueueName;

  @Column()
  jobName!: JobName;

  @Column({ type: 'uuid' })
  entityId!: string;

  @Column()
  status!: QueueActivityStatus;

  @Column({ type: 'timestamp with time zone', default: () => 'now()' })
  startedAt!: Generated<Timestamp>;

  @Column({ type: 'timestamp with time zone', nullable: true })
  finishedAt!: Timestamp | null;
}

/**
 * Successful job runs per queue, bucketed by hour. Totals on the queue page are summed from here,
 * so they survive the pruning of `queue_activity`.
 */
@Table('queue_activity_hourly')
export class QueueActivityHourlyTable {
  @PrimaryColumn({ type: 'character varying' })
  queueName!: QueueName;

  @PrimaryColumn({ type: 'timestamp with time zone' })
  hour!: Timestamp;

  @Column({ type: 'integer', default: 0 })
  count!: Generated<number>;
}
