<script lang="ts">
  import OnEvents from '$lib/components/OnEvents.svelte';
  import { AppRoute } from '$lib/constants';
  import { getAssetThumbnailUrl } from '$lib/utils';
  import { formatActivityDate, formatActivityTime, humaniseJobName } from '$lib/utils/queue-activity';
  import {
    getQueueActivity,
    QueueActivityStatus,
    type QueueActivityItemDto,
    type QueueActivityTotalsDto,
    type QueueName,
    type QueueResponseDto,
  } from '@immich/sdk';
  import { Icon, Text } from '@immich/ui';
  import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiImageOutline, mdiLoading } from '@mdi/js';
  import { onMount } from 'svelte';
  import { flip } from 'svelte/animate';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade, fly, scale } from 'svelte/transition';
  import { t } from 'svelte-i18n';

  type Props = {
    name: QueueName;
  };

  const { name }: Props = $props();

  const POLL_MS = 3000;

  let items = $state<QueueActivityItemDto[]>([]);
  let totals = $state<QueueActivityTotalsDto | undefined>();
  let inFlight = false;

  const duration = (ms: number) => (prefersReducedMotion.current ? 0 : ms);

  const refresh = async () => {
    // Skip the tick while the previous request is still running.
    if (inFlight) {
      return;
    }

    inFlight = true;
    try {
      const response = await getQueueActivity({ name });
      items = response.items;
      totals = response.totals;
    } catch {
      // Keep the last known rows; the next tick tries again.
    } finally {
      inFlight = false;
    }
  };

  onMount(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(interval);
  });

  const onQueueUpdate = (update: QueueResponseDto) => {
    if (update.name === name) {
      void refresh();
    }
  };

  const statusStyles: Record<QueueActivityStatus, { icon: string; label: string; classes: string }> = $derived({
    [QueueActivityStatus.InProgress]: {
      icon: mdiLoading,
      label: $t('in_progress'),
      classes: 'bg-primary/10 text-primary',
    },
    [QueueActivityStatus.Done]: {
      icon: mdiCheckCircleOutline,
      label: $t('done'),
      classes: 'bg-success/10 text-success',
    },
    [QueueActivityStatus.Failed]: {
      icon: mdiAlertCircleOutline,
      label: $t('failed'),
      classes: 'bg-danger/10 text-danger',
    },
  });
</script>

<OnEvents {onQueueUpdate} />

{#if totals}
  <Text color="muted" size="small" class="mb-4">
    {#if totals.since}
      {$t('assets_processed_since', {
        values: { total: totals.total, date: formatActivityDate(totals.since) },
      })}
      <span class="mx-1" aria-hidden="true">·</span>
      {$t('assets_processed_last_3_days', { values: { count: totals.last3Days } })}
    {:else}
      {$t('no_assets_processed_yet')}
    {/if}
  </Text>
{/if}

{#if items.length === 0}
  <Text color="muted" class="py-6 text-center">{$t('no_recent_activity')}</Text>
{:else}
  <ul class="flex flex-col gap-1">
    {#each items as item (item.id)}
      {@const status = statusStyles[item.status]}
      {@const time =
        item.status === QueueActivityStatus.InProgress ? item.startedAt : (item.finishedAt ?? item.startedAt)}
      <li
        class="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-subtle"
        animate:flip={{ duration: duration(300) }}
        in:fly={{ y: -12, duration: duration(250) }}
        out:fade={{ duration: duration(200) }}
      >
        {#if item.asset}
          <a
            href="{AppRoute.PHOTOS}/{item.asset.id}"
            class="flex min-w-0 flex-1 items-center gap-3"
            title={item.asset.originalFileName}
          >
            <span
              class="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-200 text-gray-400 dark:bg-immich-dark-gray"
            >
              <Icon icon={mdiImageOutline} size="20" />
              <img
                src={getAssetThumbnailUrl(item.asset.id)}
                alt=""
                class="absolute inset-0 size-full object-cover"
                draggable="false"
                loading="lazy"
                onerror={(event) => (event.currentTarget as HTMLImageElement).classList.add('invisible')}
              />
            </span>
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium">{item.asset.originalFileName}</span>
              <span class="block truncate text-xs text-gray-500 dark:text-gray-400"
                >{humaniseJobName(item.jobName)}</span
              >
            </span>
          </a>
        {:else}
          <span class="flex min-w-0 flex-1 items-center gap-3">
            <span class="size-10 shrink-0"></span>
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium">{humaniseJobName(item.jobName)}</span>
              <span class="block truncate font-mono text-xs text-gray-500 dark:text-gray-400" title={item.entityId}>
                {item.entityId.slice(0, 8)}
              </span>
            </span>
          </span>
        {/if}

        <span
          class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors duration-300 motion-reduce:transition-none {status.classes}"
        >
          <span class="grid size-4 place-items-center *:col-start-1 *:row-start-1">
            {#key item.status}
              <span
                in:scale={{ start: 0.4, duration: duration(250) }}
                out:fade={{ duration: duration(150) }}
                class={item.status === QueueActivityStatus.InProgress ? 'animate-spin motion-reduce:animate-none' : ''}
              >
                <Icon icon={status.icon} size="16" />
              </span>
            {/key}
          </span>
          {status.label}
        </span>

        <time
          datetime={time}
          class="hidden w-40 shrink-0 text-end text-xs tabular-nums sm:block {item.status ===
          QueueActivityStatus.InProgress
            ? 'text-gray-500 dark:text-gray-400'
            : ''}"
        >
          {formatActivityTime(time)}
        </time>
      </li>
    {/each}
  </ul>
{/if}
