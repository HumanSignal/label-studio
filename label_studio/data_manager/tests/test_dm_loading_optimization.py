"""Regression tests for Data Manager backend loading optimizations (LSO)."""

import os
from types import SimpleNamespace
from unittest.mock import patch

from data_manager.functions import FF_DM_FAST_LOAD, is_dm_fast_load_enabled
from data_manager.models import Filter, FilterGroup, View
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from projects.tests.factories import ProjectFactory
from rest_framework import status
from rest_framework.test import APITestCase
from tasks.tests.factories import AnnotationFactory, PredictionFactory, TaskFactory
from users.tests.factories import UserFactory

LABEL_CONFIG = """
<View>
  <Text name="text" value="$text"/>
  <Choices name="label" toName="text">
    <Choice value="Positive"/>
    <Choice value="Negative"/>
  </Choices>
</View>
"""


class TestLsoDataManagerLoadingOptimization(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory(label_config=LABEL_CONFIG)
        cls.user = cls.project.created_by
        cls.annotators = [
            UserFactory(active_organization=cls.project.organization),
            UserFactory(active_organization=cls.project.organization),
        ]
        for annotator in cls.annotators:
            cls.project.organization.add_user(annotator)

        cls.tasks = []
        for idx in range(6):
            task = TaskFactory(project=cls.project, data={'text': f'sample {idx}'})
            AnnotationFactory(
                task=task,
                completed_by=cls.annotators[idx % len(cls.annotators)],
                result=[
                    {'from_name': 'label', 'to_name': 'text', 'type': 'choices', 'value': {'choices': ['Positive']}}
                ],
            )
            PredictionFactory(
                task=task,
                project=cls.project,
                model_version='v1',
                result=[
                    {'from_name': 'label', 'to_name': 'text', 'type': 'choices', 'value': {'choices': ['Positive']}}
                ],
            )
            cls.tasks.append(task)

    def _create_view_with_filters(self, title: str) -> View:
        fg = FilterGroup.objects.create(conjunction='and')
        root_filter = Filter.objects.create(
            column='filter:tasks:id',
            type='Number',
            operator='greater',
            value=0,
            index=0,
        )
        child_filter = Filter.objects.create(
            column='filter:tasks:annotators',
            type='List',
            operator='contains',
            value=self.annotators[0].id,
            parent=root_filter,
            index=0,
        )
        fg.filters.add(root_filter, child_filter)
        return View.objects.create(
            project=self.project,
            user=self.user,
            filter_group=fg,
            data={
                'title': title,
                'hiddenColumns': {
                    'explore': [
                        'tasks:annotations_results',
                        'tasks:predictions_results',
                        'tasks:predictions_score',
                        'tasks:predictions_model_versions',
                    ],
                    'labeling': [
                        'tasks:annotations_results',
                        'tasks:predictions_results',
                        'tasks:predictions_score',
                        'tasks:predictions_model_versions',
                    ],
                },
            },
        )

    def test_views_list_avoids_per_view_filter_n_plus_one(self):
        self.client.force_authenticate(user=self.user)
        self._create_view_with_filters('Tab 1')
        with patch.dict(os.environ, {FF_DM_FAST_LOAD: 'true'}):
            with CaptureQueriesContext(connection) as one_view_queries:
                resp_one = self.client.get(f'/api/dm/views/?project={self.project.id}')
            assert resp_one.status_code == status.HTTP_200_OK
            assert len(resp_one.json()) == 1

            for i in range(2, 8):
                self._create_view_with_filters(f'Tab {i}')

            with CaptureQueriesContext(connection) as many_view_queries:
                resp_many = self.client.get(f'/api/dm/views/?project={self.project.id}')
        assert resp_many.status_code == status.HTTP_200_OK
        assert len(resp_many.json()) == 7
        assert len(many_view_queries) == len(one_view_queries), (
            f'Expected O(1) queries for ViewAPI list: 1 view={len(one_view_queries)}, 7 views={len(many_view_queries)}'
        )
        # Ensure child filter serialization structure is unchanged
        first_tab_filters = resp_many.json()[0]['data']['filters']['items']
        assert len(first_tab_filters) == 1
        assert len(first_tab_filters[0]['child_filters']) == 1

    def test_default_grid_skips_prediction_prefetch_and_model_versions_scan(self):
        self.client.force_authenticate(user=self.user)
        view = View.objects.create(
            project=self.project,
            user=self.user,
            data={
                'title': 'Default',
                'hiddenColumns': {
                    'explore': [
                        'tasks:annotations_results',
                        'tasks:predictions_results',
                        'tasks:predictions_score',
                        'tasks:predictions_model_versions',
                    ],
                    'labeling': [
                        'tasks:annotations_results',
                        'tasks:predictions_results',
                        'tasks:predictions_score',
                        'tasks:predictions_model_versions',
                    ],
                },
            },
        )

        with (
            patch.dict(os.environ, {FF_DM_FAST_LOAD: 'true'}),
            patch.object(type(self.project), 'get_model_versions', side_effect=AssertionError('must not run on grid')),
            CaptureQueriesContext(connection) as queries,
        ):
            response = self.client.get(f'/api/tasks/?project={self.project.id}&view={view.id}&page=1&page_size=30')

        assert response.status_code == status.HTTP_200_OK
        payload = response.json()
        assert len(payload['tasks']) == len(self.tasks)
        assert 'predictions' not in payload['tasks'][0]
        assert 'annotations' not in payload['tasks'][0]

        prediction_queries = [q['sql'] for q in queries if '"prediction"' in q['sql'].lower()]
        assert not prediction_queries, f'Unexpected prediction table queries on default DM grid: {prediction_queries}'

        # User lookups for annotators column must be batched (at most 1 IN query, never 1 per task)
        user_bulk_queries = [
            q['sql'] for q in queries if '"htx_user"' in q['sql'].lower() and ' in (' in q['sql'].lower()
        ]
        assert len(user_bulk_queries) <= 1, f'Expected batched user lookup, got {len(user_bulk_queries)}'

    def test_fields_all_still_returns_annotations_and_predictions(self):
        self.client.force_authenticate(user=self.user)
        with patch.dict(os.environ, {FF_DM_FAST_LOAD: 'true'}):
            response = self.client.get(
                f'/api/tasks/?project={self.project.id}&fields=all&page=1&page_size=30',
            )
        assert response.status_code == status.HTTP_200_OK
        task_payload = response.json()['tasks'][0]
        assert len(task_payload['annotations']) == 1
        assert len(task_payload['predictions']) == 1

    def test_dm_columns_still_includes_prediction_model_versions(self):
        self.client.force_authenticate(user=self.user)
        with patch.dict(os.environ, {FF_DM_FAST_LOAD: 'true'}):
            response = self.client.get(f'/api/dm/columns/?project={self.project.id}')
        assert response.status_code == status.HTTP_200_OK
        cols = {c['id']: c for c in response.json()['columns']}
        assert cols['predictions_model_versions']['schema']['items'] == ['v1']

    @override_settings(FEATURE_FLAGS_DEFAULT_VALUE=True)
    def test_flag_fails_closed_even_when_system_default_is_true(self):
        env_without_flag = {k: v for k, v in os.environ.items() if k != FF_DM_FAST_LOAD}
        with patch.dict(os.environ, env_without_flag, clear=True):
            req = SimpleNamespace(user=self.user)
            assert is_dm_fast_load_enabled(req) is False

    def test_flag_off_and_on_return_identical_grid_and_views_payloads(self):
        self.client.force_authenticate(user=self.user)
        view = self._create_view_with_filters('Parity Tab')
        with patch.dict(os.environ, {FF_DM_FAST_LOAD: 'false'}):
            views_off = self.client.get(f'/api/dm/views/?project={self.project.id}')
            tasks_off = self.client.get(f'/api/tasks/?project={self.project.id}&view={view.id}&page=1&page_size=30')
        with patch.dict(os.environ, {FF_DM_FAST_LOAD: 'true'}):
            views_on = self.client.get(f'/api/dm/views/?project={self.project.id}')
            tasks_on = self.client.get(f'/api/tasks/?project={self.project.id}&view={view.id}&page=1&page_size=30')

        assert views_off.status_code == status.HTTP_200_OK
        assert views_on.status_code == status.HTTP_200_OK
        assert views_on.json() == views_off.json()

        assert tasks_off.status_code == status.HTTP_200_OK
        assert tasks_on.status_code == status.HTTP_200_OK
        assert tasks_on.json() == tasks_off.json()

    def test_annotators_serializer_falls_back_when_users_map_is_partial(self):
        from data_manager.serializers import DataManagerTaskSerializer

        task = self.tasks[0]
        task.annotators = [self.annotators[0].id, self.annotators[1].id]
        serializer = DataManagerTaskSerializer(
            context={
                'dm_fast_load': True,
                'users_map': {self.annotators[0].id: self.annotators[0]},
                'project': self.project,
            }
        )
        result = serializer.get_annotators(task)
        assert sorted(entry['user_id'] for entry in result) == sorted(a.id for a in self.annotators)
