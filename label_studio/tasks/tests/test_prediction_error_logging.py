import logging

from tasks.models import Prediction, PredictionMeta

MODEL_OUTPUT = 'Summary of the call with Ada Example about ada@example.invalid'


class FailingLabelInterface:
    def create_regions(self, data):
        raise ValueError(f'cannot build regions from {data}')


def test_failed_prediction_is_logged_without_the_model_output(caplog):
    with caplog.at_level(logging.ERROR):
        prediction = Prediction.create_no_commit(
            project=None,
            label_interface=FailingLabelInterface(),
            task_id=7,
            data={'my_textarea': MODEL_OUTPUT},
            model_version='v1',
            model_run=None,
        )

    assert prediction is None
    assert MODEL_OUTPUT not in caplog.text
    assert 'task 7 from dict of length 1: ValueError' in caplog.text


def test_failed_prediction_meta_is_logged_without_its_data(caplog):
    with caplog.at_level(logging.ERROR):
        meta = PredictionMeta.create_no_commit({'prompt_tokens': MODEL_OUTPUT, 'completion_tokens': 1}, None)

    assert meta is None
    assert MODEL_OUTPUT not in caplog.text
    assert "keys ['completion_tokens', 'prompt_tokens']: TypeError" in caplog.text
