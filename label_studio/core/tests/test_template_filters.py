"""The JSON template filters write values into inline <script> blocks, so their output must stay inside them."""

import json

import pytest
from core.templatetags.filters import json_dumps_ensure_ascii
from django.template import engines

STORED_VALUES = [
    '</script><script>window.__marker = 1</script>',
    '</SCRIPT><!--<script>',
    'a & b > c < d',
    'line separator paragraph',
]


@pytest.mark.parametrize('value', STORED_VALUES)
def test_json_filter_output_has_no_markup_characters(value):
    rendered = json_dumps_ensure_ascii({'nested': [value]})

    for char in ('<', '>', '&', ' ', ' '):
        assert char not in rendered
    assert json.loads(rendered) == {'nested': [value]}


def test_json_filter_keeps_non_ascii_text_readable():
    assert json_dumps_ensure_ascii({'title': 'Проект'}) == '{"title": "Проект"}'


def test_json_filter_value_cannot_close_the_script_element():
    template = engines['django'].from_string(
        '{% load filters %}<script>var settings = {{ value|json_dumps_ensure_ascii|safe }};</script>'
    )

    html = template.render({'value': {'origins': ['</script><script>window.__marker = 1</script>']}})

    assert html.count('</script>') == 1
    assert html.count('<script>') == 1
