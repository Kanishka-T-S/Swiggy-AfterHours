
from datetime import datetime, time


def is_open_at(
    open_time: time,
    close_time: time,
    opening_days: list[int],
    current_time: datetime
) -> bool:
    """
    Check restaurant operating hours.

    Monday = 0
    Sunday = 6

    Supports restaurants operating past midnight.
    """

    today = current_time.weekday()
    yesterday = (today - 1) % 7
    current_clock = current_time.time().replace(tzinfo=None)

    if open_time == close_time:
        return False

    # Normal operating hours, e.g. 9 AM to 10 PM
    if open_time < close_time:
        return (
            today in opening_days
            and open_time <= current_clock < close_time
        )

    # Overnight hours, e.g. 6 PM to 2 AM
    return (
        (today in opening_days and current_clock >= open_time)
        or
        (yesterday in opening_days and current_clock < close_time)
    )
