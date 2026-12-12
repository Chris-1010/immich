import { AssetType, JobName, JobStatus, QueueActivityStatus, QueueName } from 'src/enum';
import { QueueActivityService } from 'src/services/queue-activity.service';
import { JobItem } from 'src/types';
import { authStub } from 'test/fixtures/auth.stub';
import { newUuid } from 'test/small.factory';
import { newTestService, ServiceMocks } from 'test/utils';

describe(QueueActivityService.name, () => {
  let sut: QueueActivityService;
  let mocks: ServiceMocks;

  const assetId = newUuid();
  const rowId = newUuid();
  const newJob = (): JobItem => ({ name: JobName.AssetGenerateThumbnails, data: { id: assetId } });

  beforeEach(() => {
    ({ sut, mocks } = newTestService(QueueActivityService));
    mocks.queueActivity.start.mockResolvedValue(rowId);
    mocks.queueActivity.prune.mockResolvedValue();
    mocks.queueActivity.finish.mockResolvedValue(QueueName.ThumbnailGeneration);
    mocks.queueActivity.finishLatest.mockResolvedValue(QueueName.ThumbnailGeneration);
    mocks.queueActivity.incrementHourly.mockResolvedValue();
  });

  it('should work', () => {
    expect(sut).toBeDefined();
  });

  describe('getActivity', () => {
    it('should return the items with their asset and the totals', async () => {
      const startedAt = new Date('2026-11-23T16:40:00.000Z');
      const finishedAt = new Date('2026-11-23T16:42:00.000Z');
      const since = new Date('2026-11-20T09:00:00.000Z');
      const otherId = newUuid();
      mocks.queueActivity.getItems.mockResolvedValue([
        {
          id: rowId,
          jobName: JobName.AssetGenerateThumbnails,
          entityId: assetId,
          status: QueueActivityStatus.Done,
          startedAt,
          finishedAt,
          assetId,
          assetOriginalFileName: 'IMG_0001.jpg',
          assetType: AssetType.Image,
        },
        {
          id: otherId,
          jobName: JobName.PersonGenerateThumbnail,
          entityId: otherId,
          status: QueueActivityStatus.InProgress,
          startedAt,
          finishedAt: null,
          assetId: null,
          assetOriginalFileName: null,
          assetType: null,
        },
      ]);
      mocks.queueActivity.getTotals.mockResolvedValue({ total: 120, since, last3Days: 14 });

      await expect(sut.getActivity(authStub.admin, QueueName.ThumbnailGeneration)).resolves.toEqual({
        items: [
          {
            id: rowId,
            jobName: JobName.AssetGenerateThumbnails,
            entityId: assetId,
            status: QueueActivityStatus.Done,
            startedAt,
            finishedAt,
            asset: { id: assetId, originalFileName: 'IMG_0001.jpg', type: AssetType.Image },
          },
          {
            id: otherId,
            jobName: JobName.PersonGenerateThumbnail,
            entityId: otherId,
            status: QueueActivityStatus.InProgress,
            startedAt,
            finishedAt: null,
            asset: null,
          },
        ],
        totals: { total: 120, since, last3Days: 14 },
      });
      expect(mocks.queueActivity.getItems).toHaveBeenCalledWith(QueueName.ThumbnailGeneration);
      expect(mocks.queueActivity.getTotals).toHaveBeenCalledWith(QueueName.ThumbnailGeneration);
    });

    it('should return empty totals when nothing has run', async () => {
      mocks.queueActivity.getItems.mockResolvedValue([]);
      mocks.queueActivity.getTotals.mockResolvedValue({ total: 0, since: null, last3Days: 0 });

      await expect(sut.getActivity(authStub.admin, QueueName.ThumbnailGeneration)).resolves.toEqual({
        items: [],
        totals: { total: 0, since: null, last3Days: 0 },
      });
    });
  });

  describe('onBootstrap', () => {
    it('should fail rows left in progress by a previous worker', async () => {
      mocks.queueActivity.failInProgress.mockResolvedValue();

      await sut.onBootstrap();

      expect(mocks.queueActivity.failInProgress).toHaveBeenCalledOnce();
    });

    it('should not throw when the cleanup fails', async () => {
      mocks.queueActivity.failInProgress.mockRejectedValue(new Error('db down'));

      await expect(sut.onBootstrap()).resolves.toBeUndefined();
    });
  });

  describe('onJobStart', () => {
    it('should record the job and prune the queue', async () => {
      await sut.onJobStart(QueueName.ThumbnailGeneration, newJob());

      expect(mocks.queueActivity.start).toHaveBeenCalledWith(
        QueueName.ThumbnailGeneration,
        JobName.AssetGenerateThumbnails,
        assetId,
      );
      expect(mocks.queueActivity.prune).toHaveBeenCalledWith(QueueName.ThumbnailGeneration);
    });

    it('should not record a job without an id', async () => {
      await sut.onJobStart(QueueName.ThumbnailGeneration, {
        name: JobName.AssetGenerateThumbnailsQueueAll,
        data: { force: false },
      });

      expect(mocks.queueActivity.start).not.toHaveBeenCalled();
      expect(mocks.queueActivity.prune).not.toHaveBeenCalled();
    });

    it('should not record a job whose id is not a uuid', async () => {
      await sut.onJobStart(QueueName.ThumbnailGeneration, {
        name: JobName.AssetGenerateThumbnails,
        data: { id: 'not-a-uuid' },
      });

      expect(mocks.queueActivity.start).not.toHaveBeenCalled();
    });

    it('should not throw when the write fails', async () => {
      mocks.queueActivity.start.mockRejectedValue(new Error('db down'));

      await expect(sut.onJobStart(QueueName.ThumbnailGeneration, newJob())).resolves.toBeUndefined();
    });
  });

  describe('onJobSuccess', () => {
    it('should mark the row done and count it', async () => {
      const job = newJob();
      await sut.onJobStart(QueueName.ThumbnailGeneration, job);

      await sut.onJobSuccess({ job, response: JobStatus.Success });

      expect(mocks.queueActivity.finish).toHaveBeenCalledWith(rowId, QueueActivityStatus.Done);
      expect(mocks.queueActivity.finishLatest).not.toHaveBeenCalled();
      expect(mocks.queueActivity.incrementHourly).toHaveBeenCalledWith(QueueName.ThumbnailGeneration);
    });

    it('should count a skipped job as done', async () => {
      const job = newJob();
      await sut.onJobStart(QueueName.ThumbnailGeneration, job);

      await sut.onJobSuccess({ job, response: JobStatus.Skipped });

      expect(mocks.queueActivity.finish).toHaveBeenCalledWith(rowId, QueueActivityStatus.Done);
      expect(mocks.queueActivity.incrementHourly).toHaveBeenCalledWith(QueueName.ThumbnailGeneration);
    });

    it('should mark a job that returned failed as failed and not count it', async () => {
      const job = newJob();
      await sut.onJobStart(QueueName.ThumbnailGeneration, job);

      await sut.onJobSuccess({ job, response: JobStatus.Failed });

      expect(mocks.queueActivity.finish).toHaveBeenCalledWith(rowId, QueueActivityStatus.Failed);
      expect(mocks.queueActivity.incrementHourly).not.toHaveBeenCalled();
    });

    it('should fall back to the newest matching row when the start was not tracked', async () => {
      await sut.onJobSuccess({ job: newJob(), response: JobStatus.Success });

      expect(mocks.queueActivity.finish).not.toHaveBeenCalled();
      expect(mocks.queueActivity.finishLatest).toHaveBeenCalledWith(
        JobName.AssetGenerateThumbnails,
        assetId,
        QueueActivityStatus.Done,
      );
      expect(mocks.queueActivity.incrementHourly).toHaveBeenCalledWith(QueueName.ThumbnailGeneration);
    });

    it('should not count anything when the fallback finds no row', async () => {
      mocks.queueActivity.finishLatest.mockResolvedValue(void 0);

      await sut.onJobSuccess({ job: newJob(), response: JobStatus.Success });

      expect(mocks.queueActivity.incrementHourly).not.toHaveBeenCalled();
    });

    it('should not record a job without an id', async () => {
      await sut.onJobSuccess({ job: { name: JobName.AssetGenerateThumbnailsQueueAll, data: { force: false } } });

      expect(mocks.queueActivity.finish).not.toHaveBeenCalled();
      expect(mocks.queueActivity.finishLatest).not.toHaveBeenCalled();
    });

    it('should not throw when the write fails', async () => {
      const job = newJob();
      await sut.onJobStart(QueueName.ThumbnailGeneration, job);
      mocks.queueActivity.finish.mockRejectedValue(new Error('db down'));

      await expect(sut.onJobSuccess({ job, response: JobStatus.Success })).resolves.toBeUndefined();
    });
  });

  describe('onJobError', () => {
    it('should mark the row failed and not count it', async () => {
      const job = newJob();
      await sut.onJobStart(QueueName.ThumbnailGeneration, job);

      await sut.onJobError({ job, error: new Error('boom') });

      expect(mocks.queueActivity.finish).toHaveBeenCalledWith(rowId, QueueActivityStatus.Failed);
      expect(mocks.queueActivity.incrementHourly).not.toHaveBeenCalled();
    });

    it('should leave a job already recorded as done alone', async () => {
      const job = newJob();
      await sut.onJobStart(QueueName.ThumbnailGeneration, job);
      await sut.onJobSuccess({ job, response: JobStatus.Success });

      await sut.onJobError({ job, error: new Error('follow-up failed') });

      expect(mocks.queueActivity.finish).toHaveBeenCalledOnce();
      expect(mocks.queueActivity.finishLatest).not.toHaveBeenCalled();
    });
  });
});
