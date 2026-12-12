const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (value: number) => String(value).padStart(2, '0');

export const ordinal = (day: number) => {
  const lastTwo = day % 100;
  if (lastTwo >= 11 && lastTwo <= 13) {
    return `${day}th`;
  }

  switch (day % 10) {
    case 1: {
      return `${day}st`;
    }
    case 2: {
      return `${day}nd`;
    }
    case 3: {
      return `${day}rd`;
    }
    default: {
      return `${day}th`;
    }
  }
};

/** Formats a time as `Mon 23rd Nov 26 16:42` in the local time zone. */
export const formatActivityTime = (value: string | Date) => {
  const date = typeof value === 'string' ? new Date(value) : value;
  const weekday = WEEKDAYS[date.getDay()];
  const month = MONTHS[date.getMonth()];
  const year = pad(date.getFullYear() % 100);
  return `${weekday} ${ordinal(date.getDate())} ${month} ${year} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** Formats a date as `Mon 23rd Nov 26`, without the time. */
export const formatActivityDate = (value: string | Date) => formatActivityTime(value).slice(0, -6);

/** Turns a job name such as `AssetGenerateThumbnails` into `Asset generate thumbnails`. */
export const humaniseJobName = (jobName: string) => {
  const words = jobName.replaceAll(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
