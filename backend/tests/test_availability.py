
import unittest
from datetime import datetime, time

from app.services.availability import is_open_at


class TestRestaurantAvailability(unittest.TestCase):

    def test_normal_hours_open(self):
        result = is_open_at(
            time(9, 0), time(21, 0),
            [3], datetime(2026, 12, 17, 14, 0)
        )
        self.assertTrue(result)

    def test_before_opening(self):
        result = is_open_at(
            time(9, 0), time(21, 0),
            [3], datetime(2026, 12, 17, 8, 0)
        )
        self.assertFalse(result)

    def test_exact_opening_time(self):
        result = is_open_at(
            time(9, 0), time(21, 0),
            [3], datetime(2026, 12, 17, 9, 0)
        )
        self.assertTrue(result)

    def test_exact_closing_time(self):
        result = is_open_at(
            time(9, 0), time(21, 0),
            [3], datetime(2026, 12, 17, 21, 0)
        )
        self.assertFalse(result)

    def test_overnight_evening(self):
        result = is_open_at(
            time(18, 0), time(2, 0),
            [3], datetime(2026, 12, 17, 23, 30)
        )
        self.assertTrue(result)

    def test_after_midnight(self):
        result = is_open_at(
            time(18, 0), time(2, 0),
            [3], datetime(2026, 12, 18, 1, 0)
        )
        self.assertTrue(result)

    def test_overnight_closing_time(self):
        result = is_open_at(
            time(18, 0), time(2, 0),
            [3], datetime(2026, 12, 18, 2, 0)
        )
        self.assertFalse(result)

    def test_closed_day(self):
        result = is_open_at(
            time(9, 0), time(21, 0),
            [3], datetime(2026, 12, 18, 14, 0)
        )
        self.assertFalse(result)


if __name__ == "__main__":
    unittest.main()
