import { ApiProperty } from '@nestjs/swagger';
import { HistoryBuilder, Property } from 'src/decorators';
import { AssetType, JobName, QueueActivityStatus, QueueCommand, QueueJobStatus, QueueName } from 'src/enum';
import { QueueActivityItem } from 'src/repositories/queue-activity.repository';
import { ValidateBoolean, ValidateEnum } from 'src/validation';

export class QueueNameParamDto {
  @ValidateEnum({ enum: QueueName, name: 'QueueName' })
  name!: QueueName;
}

export class QueueCommandDto {
  @ValidateEnum({ enum: QueueCommand, name: 'QueueCommand' })
  command!: QueueCommand;

  @ValidateBoolean({ optional: true })
  force?: boolean; // TODO: this uses undefined as a third state, which should be refactored to be more explicit
}

export class QueueUpdateDto {
  @ValidateBoolean({ optional: true })
  isPaused?: boolean;
}

export class QueueDeleteDto {
  @ValidateBoolean({ optional: true })
  @Property({
    description: 'If true, will also remove failed jobs from the queue.',
    history: new HistoryBuilder().added('v2.4.0').alpha('v2.4.0'),
  })
  failed?: boolean;
}

export class QueueJobSearchDto {
  @ValidateEnum({ enum: QueueJobStatus, name: 'QueueJobStatus', optional: true, each: true })
  status?: QueueJobStatus[];
}
export class QueueJobResponseDto {
  id?: string;

  @ValidateEnum({ enum: JobName, name: 'JobName' })
  name!: JobName;

  data!: object;

  @ApiProperty({ type: 'integer' })
  timestamp!: number;
}

export class QueueResponseDto {
  @ValidateEnum({ enum: QueueName, name: 'QueueName' })
  name!: QueueName;

  @ValidateBoolean()
  isPaused!: boolean;

  statistics!: QueueStatisticsDto;
}

export class QueueStatisticsDto {
  @ApiProperty({ type: 'integer' })
  active!: number;
  @ApiProperty({ type: 'integer' })
  completed!: number;
  @ApiProperty({ type: 'integer' })
  failed!: number;
  @ApiProperty({ type: 'integer' })
  delayed!: number;
  @ApiProperty({ type: 'integer' })
  waiting!: number;
  @ApiProperty({ type: 'integer' })
  paused!: number;
}

export class QueueActivityAssetDto {
  id!: string;
  originalFileName!: string;

  @ValidateEnum({ enum: AssetType, name: 'AssetTypeEnum' })
  type!: AssetType;
}

export class QueueActivityItemDto {
  id!: string;

  @ValidateEnum({ enum: JobName, name: 'JobName' })
  jobName!: JobName;

  /** The job's `data.id`; usually an asset id, but it can be any entity's id. */
  entityId!: string;

  @ValidateEnum({ enum: QueueActivityStatus, name: 'QueueActivityStatus' })
  status!: QueueActivityStatus;

  startedAt!: Date;

  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  finishedAt!: Date | null;

  /** The asset the job ran on, or null when `entityId` is not an asset. */
  @ApiProperty({ type: () => QueueActivityAssetDto, nullable: true })
  asset!: QueueActivityAssetDto | null;
}

export class QueueActivityTotalsDto {
  /** Successful jobs since recording began. */
  @ApiProperty({ type: 'integer' })
  total!: number;

  /** The start of the first hour with a successful job, or null when there are none yet. */
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  since!: Date | null;

  /** Successful jobs over the last 72 hours. */
  @ApiProperty({ type: 'integer' })
  last3Days!: number;
}

export class QueueActivityResponseDto {
  /** The queue's newest jobs: in-progress ones first, then the rest by when they finished. */
  items!: QueueActivityItemDto[];

  totals!: QueueActivityTotalsDto;
}

export const mapQueueActivityItem = (item: QueueActivityItem): QueueActivityItemDto => ({
  id: item.id,
  jobName: item.jobName,
  entityId: item.entityId,
  status: item.status,
  startedAt: item.startedAt,
  finishedAt: item.finishedAt,
  asset:
    item.assetId && item.assetOriginalFileName && item.assetType
      ? { id: item.assetId, originalFileName: item.assetOriginalFileName, type: item.assetType }
      : null,
});
