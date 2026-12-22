import pytest
from core.label_config import generate_time_series_json


@pytest.mark.parametrize(
    'time_format, expected_start',
    [
        ('%b %Y', ['Jan 2020', 'Feb 2020', 'Mar 2020']),
        ('%B %Y', ['January 2020', 'February 2020', 'March 2020']),
        ('%Y-%b', ['2020-Jan', '2020-Feb', '2020-Mar']),
        ('%y', ['20', '21', '22']),
    ],
)
def test_generate_time_series_json_month_and_year_formats(time_format, expected_start):
    ts = generate_time_series_json('time', ['value'], time_format)

    assert ts['time'][:3] == expected_start
    assert len(ts['time']) == len(set(ts['time']))
    assert len(ts['value']) == len(ts['time'])
