import logging
from unittest.mock import PropertyMock, patch

import pytest
from ml.api_connector import MLApiResult
from ml.models import MLBackend
from projects.models import Project

MODEL_OUTPUT = 'Summary of the call with Ada Example about ada@example.invalid'
TASKS = [{'id': 7, 'project': 1}]


def _predictions(response, caplog):
    api = PropertyMock()
    api.return_value.make_predictions.return_value = MLApiResult(response=response, status_code=200)
    with patch.object(MLBackend, 'api', new_callable=lambda: api), caplog.at_level(logging.ERROR):
        return MLBackend(url='http://ml.example.invalid', project=Project())._get_predictions_from_ml_backend(TASKS)


@pytest.mark.parametrize('response', [[MODEL_OUTPUT], {'text': MODEL_OUTPUT}])
def test_incorrect_reply_is_logged_without_its_content(response, caplog):
    assert _predictions(response, caplog) == []
    assert MODEL_OUTPUT not in caplog.text
    assert 'status 200' in caplog.text


def test_prediction_without_result_is_logged_without_its_content(caplog):
    assert _predictions({'results': [{'summary': MODEL_OUTPUT}]}, caplog) == []
    assert MODEL_OUTPUT not in caplog.text
    assert "task 7, it should be a dict with the 'result' field: dict with keys ['summary']" in caplog.text
