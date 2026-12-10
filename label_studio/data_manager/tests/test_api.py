"""Test data_manager.api module functionality.

This file tests TaskPagination: .only('id') during pagination and the
single-Sum totals path (FIT-2416) used by the live DM list endpoint.
"""

import json
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from data_manager.api import TaskPagination
from data_manager.managers import apply_filters
from data_manager.prepare_params import Filter, Filters, PrepareParams
from django.core.paginator import Paginator
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext, override_settings
from django.utils import timezone
from organizations.tests.factories import OrganizationFactory
from projects.models import ProjectMember
from projects.tests.factories import ProjectFactory
from rest_framework.pagination import PageNumberPagination
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory, APITestCase
from tasks.models import Annotation, Task
from tasks.tests.factories import AnnotationFactory, PredictionFactory, TaskFactory
from users.tests.factories import UserFactory


class TestTaskPaginationMemoryOptimization(TestCase):
    """Test TaskPagination uses .only('id') to avoid loading heavy fields.

    The optimization prevents loading full task objects (with potentially
    multi-megabyte data fields) during pagination. Only task IDs are loaded;
    full task objects are loaded later with proper annotations.

    Critical validation: The queryset passed to the parent paginate_queryset
    must have .only('id') applied to defer loading of heavy fields.
    """

    def setUp(self):
        """Set up test fixtures."""
        self.pagination = TaskPagination()
        self.mock_request = MagicMock()
        self.mock_request.query_params = {'page': '1', 'page_size': '30'}

    def test_live_path_uses_sum_aggregate_and_only_id(self):
        """FIT-2416: live pagination uses Sum over task counters and .only('id') for the page.

        Totals must come from a single Sum aggregate over denormalized
        task.total_annotations / total_predictions (not Prediction/Annotation COUNT).
        The page slice must defer heavy task.data via .only('id').
        """
        mock_queryset = MagicMock()
        mock_id_only_queryset = MagicMock()
        mock_queryset.only.return_value = mock_id_only_queryset
        mock_queryset.values.return_value.aggregate.return_value = {
            'total': 4,
            'total_annotations': 7,
            'total_predictions': 3,
        }

        with patch.object(PageNumberPagination, 'paginate_queryset', return_value=[]) as mock_parent_paginate:
            self.pagination.paginate_queryset(mock_queryset, self.mock_request)

        mock_queryset.values.assert_called_once_with('id')
        mock_queryset.values.return_value.aggregate.assert_called_once()
        mock_queryset.only.assert_called_once_with('id')
        mock_parent_paginate.assert_called_once_with(mock_id_only_queryset, self.mock_request, None)
        assert self.pagination.total_annotations == 7
        assert self.pagination.total_predictions == 3

    def test_legacy_triple_count_paginate_helpers_removed(self):
        """Dead sync/async COUNT helpers must not remain on TaskPagination."""
        assert not hasattr(TaskPagination, 'sync_paginate_queryset')
        assert not hasattr(TaskPagination, 'async_paginate_queryset')


class TestTaskPaginationTotalsIntegration(APITestCase):
    """Integration: paginated DM response totals match Sum over filtered tasks."""

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.owner = cls.project.created_by
        cls.tasks = [
            TaskFactory(project=cls.project, data={'text': f't{i}'}, total_annotations=0, total_predictions=0)
            for i in range(4)
        ]

        # Task 0: 2 annotations + 1 prediction
        AnnotationFactory(task=cls.tasks[0], project=cls.project, completed_by=cls.owner)
        AnnotationFactory(task=cls.tasks[0], project=cls.project, completed_by=cls.owner)
        PredictionFactory(task=cls.tasks[0], project=cls.project)
        # Task 1: 1 cancelled (excluded) + 1 live annotation + 2 predictions
        AnnotationFactory(task=cls.tasks[1], project=cls.project, completed_by=cls.owner, was_cancelled=True)
        AnnotationFactory(task=cls.tasks[1], project=cls.project, completed_by=cls.owner)
        PredictionFactory(task=cls.tasks[1], project=cls.project)
        PredictionFactory(task=cls.tasks[1], project=cls.project)
        # Task 2: predictions only
        PredictionFactory(task=cls.tasks[2], project=cls.project)

        for task in cls.tasks:
            task.refresh_from_db()

    def test_dm_list_totals_match_annotated_sum(self):
        """GET /api/tasks totals equal Sum of task counters for the filtered set."""
        self.client.force_authenticate(self.owner)
        expected_annotations = sum(t.total_annotations for t in self.tasks)
        expected_predictions = sum(t.total_predictions for t in self.tasks)
        assert expected_annotations == 3
        assert expected_predictions == 4

        response = self.client.get(
            '/api/tasks/',
            {'project': self.project.id, 'page_size': 2, 'page': 1},
        )

        assert response.status_code == 200
        body = response.json()
        assert body['total'] == 4
        assert body['total_annotations'] == expected_annotations
        assert body['total_predictions'] == expected_predictions
        assert len(body['tasks']) == 2

    def test_dm_list_total_reuses_totals_aggregate_instead_of_separate_count(self):
        self.client.force_authenticate(self.owner)

        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/tasks/', {'project': self.project.id, 'page_size': 2, 'page': 1})

        assert response.status_code == 200
        assert response.json()['total'] == 4
        assert [q['sql'] for q in queries if '"__count"' in q['sql'] and 'FROM "task"' in q['sql']] == []

    def test_dm_list_page_past_last_page_is_not_found(self):
        self.client.force_authenticate(self.owner)

        response = self.client.get('/api/tasks/', {'project': self.project.id, 'page_size': 2, 'page': 3})

        assert response.status_code == 404

    def test_total_matches_paginator_count_for_filtered_querysets(self):
        cases = {
            'no_filters': [],
            'data_contains': [
                {'filter': 'filter:tasks:data.text', 'operator': 'contains', 'type': 'String', 'value': 't1'}
            ],
            'total_annotations': [
                {'filter': 'filter:tasks:total_annotations', 'operator': 'greater', 'type': 'Number', 'value': 0}
            ],
            'annotators_join': [
                {'filter': 'filter:tasks:annotators', 'operator': 'contains', 'type': 'List', 'value': [self.owner.id]}
            ],
        }
        api_request = Request(APIRequestFactory().get('/api/tasks/', {'page': 1, 'page_size': 2}))

        for name, items in cases.items():
            with self.subTest(name=name):
                prepare_params = PrepareParams(
                    project=self.project.id,
                    filters={'conjunction': 'and', 'items': items},
                    ordering=['-tasks:total_annotations'],
                    data={},
                    request=SimpleNamespace(user=self.owner, GET={}, data={}),
                )
                queryset = Task.prepared.only_filtered(prepare_params=prepare_params)
                pagination = TaskPagination()

                pagination.paginate_queryset(queryset, api_request)

                assert pagination.page.paginator.count == Paginator(queryset.only('id'), 2).count


class TestTaskListPresets(APITestCase):
    """GET /api/tasks/ with fields=status / fields=results: slim shape, per-preset page caps, cheap totals."""

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.owner = cls.project.created_by
        cls.annotator = UserFactory()
        cls.tasks = [TaskFactory(project=cls.project, data={'text': f't{i}'}) for i in range(4)]
        cls.annotation = AnnotationFactory(
            task=cls.tasks[0], project=cls.project, completed_by=cls.owner, result=[{'value': 1}]
        )
        cls.cancelled = AnnotationFactory(
            task=cls.tasks[0], project=cls.project, completed_by=cls.annotator, was_cancelled=True
        )
        AnnotationFactory(task=cls.tasks[1], project=cls.project, completed_by=cls.owner)
        PredictionFactory(task=cls.tasks[1], project=cls.project)

    def setUp(self):
        self.client.force_authenticate(self.owner)

    def _get(self, **params):
        return self.client.get('/api/tasks/', {'project': self.project.id, **params})

    def test_status_returns_ids_timestamps_and_annotation_status_only(self):
        response = self._get(fields='status', page_size=10)

        assert response.status_code == 200
        body = response.json()
        assert body['total'] == 4
        task = next(t for t in body['tasks'] if t['id'] == self.tasks[0].id)
        assert set(task) == {'id', 'created_at', 'updated_at', 'data', 'annotations'}
        assert task['data'] == {}
        assert task['annotations'] == [
            {'id': self.annotation.id, 'completed_by': self.owner.id, 'was_cancelled': False},
            {'id': self.cancelled.id, 'completed_by': self.annotator.id, 'was_cancelled': True},
        ]

    def test_results_adds_task_data_and_annotation_results(self):
        response = self._get(fields='results', page_size=10)

        assert response.status_code == 200
        task = next(t for t in response.json()['tasks'] if t['id'] == self.tasks[0].id)
        assert set(task) == {'id', 'created_at', 'updated_at', 'data', 'annotations'}
        assert task['data'] == {'text': 't0'}
        assert set(task['annotations'][0]) == {'id', 'completed_by', 'was_cancelled', 'created_at', 'result'}
        assert task['annotations'][0]['result'] == [{'value': 1}]

    def test_annotation_and_prediction_totals_only_on_first_page(self):
        first = self._get(fields='status', page_size=2, page=1).json()
        with CaptureQueriesContext(connection) as queries:
            second = self._get(fields='status', page_size=2, page=2).json()

        assert first['total'] == 4
        assert first['total_annotations'] == 2
        assert first['total_predictions'] == 1
        assert second['total'] == 4
        assert 'total_annotations' not in second
        assert 'total_predictions' not in second
        assert not [q['sql'] for q in queries if 'SUM(' in q['sql'].upper()]

    def test_first_page_aliases_keep_totals(self):
        for page in ('', '01', '+1'):
            with self.subTest(page=page):
                body = self._get(fields='status', page_size=2, page=page).json()
                assert body['total_annotations'] == 2
                assert body['total_predictions'] == 1

    def test_invalid_page_is_not_found(self):
        for page in ('\u00b2', 'x'):
            with self.subTest(page=page):
                assert self._get(fields='status', page_size=2, page=page).status_code == 404

    def test_include_trims_both_presets(self):
        for fields in ('status', 'results'):
            with self.subTest(fields=fields):
                tasks = self._get(fields=fields, include='id', page_size=10).json()['tasks']
                assert all(set(task) == {'id'} for task in tasks)

    def test_results_replace_undefined_data_key(self):
        project = ProjectFactory(
            created_by=self.owner,
            organization=self.project.organization,
            label_config='<View><Text name="text" value="$text"/>'
            '<Choices name="label" toName="text"><Choice value="a"/></Choices></View>',
        )
        task = TaskFactory(project=project, data={'$undefined$': 'raw'})

        response = self.client.get('/api/tasks/', {'project': project.id, 'fields': 'results', 'page_size': 10})

        assert response.json()['tasks'] == [
            {
                'id': task.id,
                'created_at': response.json()['tasks'][0]['created_at'],
                'updated_at': response.json()['tasks'][0]['updated_at'],
                'data': {'text': 'raw'},
                'annotations': [],
            }
        ]

    def test_default_and_all_keep_totals_on_every_page(self):
        for fields in (None, 'all'):
            with self.subTest(fields=fields):
                params = {'page_size': 2, 'page': 2}
                if fields:
                    params['fields'] = fields
                body = self._get(**params).json()
                assert body['total_annotations'] == 2
                assert body['total_predictions'] == 1

    def test_page_past_last_is_not_found(self):
        assert self._get(fields='status', page_size=2, page=3).status_code == 404

    def test_review_is_rejected(self):
        response = self._get(fields='status', review='true')

        assert response.status_code == 400
        assert 'review' in response.json()['validation_errors']

    def test_disabled_review_values_are_accepted(self):
        for value in ('false', '0', 'no', 'off'):
            with self.subTest(review=value):
                assert self._get(fields='status', review=value).status_code == 200

    def test_preset_page_size_replaces_the_global_cap(self):
        with (
            patch.object(TaskPagination, 'max_page_size', 2),
            override_settings(
                TASK_API_PAGE_SIZE_MAX=2, TASK_API_STATUS_PAGE_SIZE_MAX=3, TASK_API_RESULTS_PAGE_SIZE_MAX=1
            ),
        ):
            assert len(self._get(fields='status', page_size=4).json()['tasks']) == 3
            assert len(self._get(fields='all', page_size=4).json()['tasks']) == 2
            # never lower than the global cap
            assert len(self._get(fields='results', page_size=4).json()['tasks']) == 2

        with override_settings(TASK_API_PAGE_SIZE_MAX=4, TASK_API_STATUS_PAGE_SIZE_MAX=3):
            assert len(self._get(fields='status', page_size=4).json()['tasks']) == 4

        with override_settings(TASK_API_PAGE_SIZE_MAX=None, TASK_API_STATUS_PAGE_SIZE_MAX=1):
            body = self._get(fields='status', page_size=3).json()
            assert len(body['tasks']) == 3
            assert body['total'] == 4

    def test_query_count_does_not_grow_with_tasks_or_annotations(self):
        project = ProjectFactory(created_by=self.owner, organization=self.project.organization)
        tasks = [TaskFactory(project=project) for _ in range(6)]
        for task in tasks:
            AnnotationFactory(task=task, project=project, completed_by=self.owner)

        def count_queries(page_size, fields):
            with CaptureQueriesContext(connection) as queries:
                response = self.client.get(
                    '/api/tasks/', {'project': project.id, 'fields': fields, 'page_size': page_size}
                )
            assert response.status_code == 200
            return len(queries)

        for fields in ('status', 'results'):
            with self.subTest(fields=fields):
                assert count_queries(2, fields) == count_queries(6, fields)

    def test_predictions_are_not_evaluated(self):
        self.project.evaluate_predictions_automatically = True
        self.project.save(update_fields=['evaluate_predictions_automatically'])

        with patch('data_manager.api.evaluate_predictions') as evaluate:
            response = self._get(fields='status', page_size=10)

        assert response.status_code == 200
        evaluate.assert_not_called()

    def test_results_drop_hidden_data_columns(self):
        from data_manager.models import View

        summary = self.project.summary
        summary.all_data_columns = {'text': 1, 'drop': 1}
        summary.save(update_fields=['all_data_columns'])
        task = TaskFactory(project=self.project, data={'text': 'keep', 'drop': 'no'})
        view = View.objects.create(
            project=self.project,
            data={'hiddenColumns': {'explore': ['tasks:data.drop'], 'labeling': ['tasks:data.drop']}},
        )

        response = self._get(fields='results', view=view.id, resolve_uri='0', page_size=10)

        payload = next(t for t in response.json()['tasks'] if t['id'] == task.id)
        assert payload['data'] == {'text': 'keep'}

    def test_changed_since_keyset_loop_survives_deletes_and_shared_timestamps(self):
        now = timezone.now()
        window_from = now - timedelta(minutes=15)
        Task.objects.filter(project=self.project).update(updated_at=window_from)  # all on the lower bound
        ids = sorted(t.id for t in self.tasks)

        def page_after(last_id):
            query = {
                'filters': {
                    'conjunction': 'and',
                    'items': [
                        {
                            'filter': 'filter:tasks:updated_at',
                            'operator': 'greater_or_equal',
                            'type': 'Datetime',
                            'value': window_from.isoformat(),
                        },
                        {
                            'filter': 'filter:tasks:updated_at',
                            'operator': 'less',
                            'type': 'Datetime',
                            'value': now.isoformat(),
                        },
                        {'filter': 'filter:tasks:id', 'operator': 'greater', 'type': 'Number', 'value': last_id},
                    ],
                }
            }
            return self._get(fields='status', page=1, page_size=2, query=json.dumps(query)).json()['tasks']

        seen = [t['id'] for t in page_after(0)]
        Task.objects.filter(id=seen[0]).delete()  # a task already returned is deleted mid-sweep
        for _ in range(len(ids)):  # bounded: a cursor regression must fail, not hang
            page = page_after(seen[-1])
            if not page:
                break
            assert page[0]['id'] > seen[-1]
            seen += [t['id'] for t in page]

        assert seen == ids

    def test_changed_since_keyset_loop_returns_each_task_once_and_ends_on_empty_page(self):
        now = timezone.now()
        Task.objects.filter(project=self.project).update(updated_at=now - timedelta(hours=2))
        changed = sorted(t.id for t in self.tasks[1:])
        Task.objects.filter(id__in=changed).update(updated_at=now - timedelta(minutes=5))
        window_from, window_to = (now - timedelta(minutes=15)).isoformat(), now.isoformat()

        def page_after(last_id):
            query = {
                'filters': {
                    'conjunction': 'and',
                    'items': [
                        {
                            'filter': 'filter:tasks:updated_at',
                            'operator': 'greater_or_equal',
                            'type': 'Datetime',
                            'value': window_from,
                        },
                        {
                            'filter': 'filter:tasks:updated_at',
                            'operator': 'less',
                            'type': 'Datetime',
                            'value': window_to,
                        },
                        {'filter': 'filter:tasks:id', 'operator': 'greater', 'type': 'Number', 'value': last_id},
                    ],
                }
            }
            response = self._get(fields='status', page=1, page_size=2, query=json.dumps(query))
            assert response.status_code == 200
            return response.json()

        first = page_after(0)
        assert first['total'] == 3
        # a task updated mid-sweep leaves the window, the rest are still returned
        Task.objects.filter(id=changed[0]).update(updated_at=now + timedelta(minutes=1))
        seen = [t['id'] for t in first['tasks']]
        last_page = page_after(seen[-1])
        seen += [t['id'] for t in last_page['tasks']]
        end = page_after(seen[-1])

        assert seen == changed
        assert end['tasks'] == []
        assert end['total'] == 0


class TestTaskListVisibleDataPayload(APITestCase):
    """FIT-2416: DM list omits task.data keys hidden in both explore and labeling."""

    def test_hidden_data_columns_omitted_from_list_response(self):
        """GET /api/tasks with View.hiddenColumns drops keys before URI resolve."""
        from data_manager.models import View

        project = ProjectFactory(
            label_config="""
            <View>
              <Text name="text" value="$keep"/>
              <Choices name="label" toName="text">
                <Choice value="a"/>
              </Choices>
            </View>
            """
        )
        task = TaskFactory(project=project, data={'keep': 'yes', 'drop': 'no'})
        summary = project.summary
        summary.all_data_columns = {'keep': 1, 'drop': 1}
        summary.save(update_fields=['all_data_columns'])
        view = View.objects.create(
            project=project,
            data={
                'hiddenColumns': {
                    'explore': ['tasks:data.drop'],
                    'labeling': ['tasks:data.drop'],
                }
            },
        )

        self.client.force_authenticate(project.created_by)
        response = self.client.get(
            '/api/tasks/',
            {'project': project.id, 'view': view.id, 'resolve_uri': '0', 'page_size': 10},
        )

        assert response.status_code == 200
        task_payload = next(t for t in response.json()['tasks'] if t['id'] == task.id)
        assert task_payload['data'] == {'keep': 'yes'}
        assert 'drop' not in task_payload['data']

    def test_all_columns_computed_once_per_request(self):
        from data_manager.functions import get_all_columns
        from data_manager.models import View

        project = ProjectFactory()
        TaskFactory(project=project, data={'keep': 'yes', 'drop': 'no'})
        view = View.objects.create(
            project=project,
            data={'hiddenColumns': {'explore': ['tasks:data.drop'], 'labeling': ['tasks:data.drop']}},
        )
        from django.conf import settings

        from label_studio.core.utils.common import load_func

        get_all_columns_spy = MagicMock(wraps=get_all_columns)

        def load_func_with_spy(path):
            return get_all_columns_spy if path == settings.DATA_MANAGER_GET_ALL_COLUMNS else load_func(path)

        self.client.force_authenticate(project.created_by)
        with patch('data_manager.managers.load_func', side_effect=load_func_with_spy):
            first = self.client.get('/api/tasks/', {'project': project.id, 'view': view.id, 'page_size': 10})
            second = self.client.get('/api/tasks/', {'project': project.id, 'view': view.id, 'page_size': 10})

        assert first.status_code == second.status_code == 200
        assert get_all_columns_spy.call_count == 2


class TestTaskListUnqueryableDataColumnFilter(APITestCase):
    """UTC-1221: a saved filter on an unqueryable task.data key must not crash the task list."""

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.task = TaskFactory(project=cls.project, data={'my column': 'keep me', 'safe_column': 'keep me'})

    def _list_with_filter(self, column):
        self.client.force_authenticate(self.project.created_by)
        view = self.client.post(
            f'/api/dm/views/?project={self.project.id}',
            {
                'project': self.project.id,
                'data': {
                    'filters': {
                        'conjunction': 'and',
                        'items': [
                            {
                                'filter': f'filter:tasks:data.{column}',
                                'operator': 'contains',
                                'type': 'String',
                                'value': 'keep',
                            }
                        ],
                    }
                },
            },
            format='json',
        )
        assert view.status_code == 201
        return self.client.get('/api/tasks/', {'project': self.project.id, 'view': view.json()['id'], 'page_size': 10})

    def test_filter_on_unqueryable_column_returns_bad_request(self):
        response = self._list_with_filter('my column')

        assert response.status_code == 400
        assert 'my column' in str(response.json())

    def test_filter_on_queryable_column_still_returns_tasks(self):
        response = self._list_with_filter('safe_column')

        assert response.status_code == 200
        assert [task['id'] for task in response.json()['tasks']] == [self.task.id]


class TestTaskListUnknownFieldFilter(APITestCase):
    """FIT-3897: a filter on a field Task does not have is a client error, not a 500."""

    def _list_with_filter(self, project, field, operator='greater_or_equal', value=5, value_type='Number'):
        self.client.force_authenticate(project.created_by)
        query = {
            'filters': {
                'conjunction': 'and',
                'items': [
                    {'filter': f'filter:tasks:{field}', 'operator': operator, 'value': value, 'type': value_type}
                ],
            }
        }
        return self.client.get(
            '/api/tasks/', {'project': project.id, 'query': json.dumps(query), 'fields': 'all', 'page_size': 100}
        )

    def test_unknown_field_returns_bad_request_naming_the_field(self):
        project = ProjectFactory()
        TaskFactory(project=project, data={'priority': 7})

        response = self._list_with_filter(project, 'priority')

        assert response.status_code == 400
        assert 'priority' in str(response.json())

    def test_unknown_field_on_project_without_tasks_returns_bad_request(self):
        project = ProjectFactory()

        response = self._list_with_filter(project, 'priority')

        assert response.status_code == 400
        assert 'priority' in str(response.json())

    def test_predictions_score_filter_on_project_without_tasks_returns_empty_list(self):
        # predictions_score is a real column: it must not be reported as an unknown field just
        # because the project has no tasks yet.
        project = ProjectFactory()

        response = self._list_with_filter(project, 'predictions_score', operator='greater', value=0)

        assert response.status_code == 200
        assert response.json()['tasks'] == []

    def test_data_key_filter_still_returns_matching_tasks(self):
        project = ProjectFactory()
        high = TaskFactory(project=project, data={'priority': 7})
        TaskFactory(project=project, data={'priority': 1})

        response = self._list_with_filter(project, 'data.priority')

        assert response.status_code == 200
        assert [task['id'] for task in response.json()['tasks']] == [high.id]


class TestProjectUsersOptionsAPI(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = OrganizationFactory()
        cls.project = ProjectFactory(organization=cls.organization, created_by=cls.organization.created_by)
        cls.first_member = UserFactory(
            active_organization=cls.organization,
            first_name='Alice',
            last_name='Member',
            email='alice@example.test',
        )
        cls.second_member = UserFactory(
            active_organization=cls.organization,
            first_name='Bob',
            last_name='Member',
            email='bob@example.test',
        )
        cls.org_only_user = UserFactory(active_organization=cls.organization)
        ProjectMember.objects.create(project=cls.project, user=cls.first_member)
        ProjectMember.objects.create(project=cls.project, user=cls.second_member)

    def _list(self, user, query=''):
        self.client.force_authenticate(user)
        suffix = f'?{query}' if query else ''
        return self.client.get(f'/api/dm/projects/{self.project.id}/user-options/{suffix}')

    def test_project_member_can_search_project_options(self):
        response = self._list(self.first_member, 'search=alice&page_size=1')

        assert response.status_code == 200
        assert response.json()['count'] == 1
        assert [user['id'] for user in response.json()['results']] == [self.first_member.id]

    def test_selected_value_is_first_with_pagination(self):
        response = self._list(self.first_member, f'page_size=1&selected_value={self.second_member.id}')

        assert response.status_code == 200
        assert response.json()['count'] == 2
        assert [user['id'] for user in response.json()['results']] == [self.second_member.id]

    def test_orders_before_page_slicing(self):
        response = self._list(self.first_member, 'ordering=-email&page_size=1')

        assert response.status_code == 200
        assert [user['id'] for user in response.json()['results']] == [self.second_member.id]

    def test_org_only_user_is_not_an_option(self):
        response = self._list(self.first_member, 'page_size=100')

        assert response.status_code == 200
        assert self.org_only_user.id not in {user['id'] for user in response.json()['results']}

    def test_default_page_size_and_last_page(self):
        extra_members = UserFactory.create_batch(31, active_organization=self.organization)
        ProjectMember.objects.bulk_create(
            [ProjectMember(project=self.project, user=member) for member in extra_members]
        )

        first_page = self._list(self.first_member)
        last_page = self._list(self.first_member, 'page=2')

        assert first_page.status_code == 200
        assert first_page.json()['count'] == 33
        assert len(first_page.json()['results']) == 30
        assert first_page.json()['next'] is not None
        assert last_page.status_code == 200
        assert len(last_page.json()['results']) == 3
        assert last_page.json()['next'] is None

    def test_rejects_out_of_range_page_sizes(self):
        assert self._list(self.first_member, 'page_size=-1').status_code == 400
        assert self._list(self.first_member, 'page_size=101').status_code == 400

    def test_project_from_another_organization_is_not_visible(self):
        other_organization = OrganizationFactory()
        other_project = ProjectFactory(organization=other_organization, created_by=other_organization.created_by)

        self.client.force_authenticate(self.first_member)
        response = self.client.get(f'/api/dm/projects/{other_project.id}/user-options/')

        assert response.status_code == 404


class TestProjectUsersColumnOptionsAPI(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.owner = cls.project.created_by
        cls.annotator = UserFactory(active_organization=cls.project.organization)
        cls.updated_by = UserFactory(active_organization=cls.project.organization)
        cls.annotation_updated_by = UserFactory(active_organization=cls.project.organization)
        cls.non_participant = UserFactory(active_organization=cls.project.organization)
        cls.departed_annotator = UserFactory(active_organization=cls.project.organization)

        for user in (cls.annotator, cls.updated_by, cls.annotation_updated_by, cls.non_participant):
            ProjectMember.objects.create(project=cls.project, user=user)

        task = TaskFactory(project=cls.project, updated_by=cls.updated_by)
        AnnotationFactory(task=task, completed_by=cls.annotator, updated_by=cls.annotation_updated_by)
        AnnotationFactory(task=task, completed_by=cls.departed_annotator)

    def _list(self, column, **params):
        self.client.force_authenticate(self.owner)
        return self.client.get(
            f'/api/dm/projects/{self.project.id}/user-options/',
            {'column': column, **params},
        )

    @staticmethod
    def _user_ids(response):
        return [user['id'] for user in response.json()['results']]

    def test_annotators_unions_project_membership_with_annotation_authors(self):
        """Options are current members ∪ annotation authors (including departed authors)."""
        response = self._list('annotators')

        assert response.status_code == 200
        assert set(self._user_ids(response)) == self._membership_user_ids() | {
            self.annotator.id,
            self.departed_annotator.id,
        }

    def test_updated_by_unions_membership_with_task_and_annotation_updaters(self):
        """Membership half keeps non-updaters; updater sources stay included."""
        response = self._list('updated_by')

        assert response.status_code == 200
        assert set(self._user_ids(response)) == self._membership_user_ids()

    def test_search_still_narrows_union_options(self):
        response = self._list(
            'annotators',
            search=self.annotator.email,
            page_size=1,
            selected_value=f'{self.departed_annotator.id},{self.annotator.id}',
        )

        assert response.status_code == 200
        assert response.json()['count'] == 1
        assert self._user_ids(response) == [self.annotator.id]

    def test_selected_value_rehydrates_departed_column_candidate(self):
        response = self._list(
            'annotators',
            page_size=1,
            selected_value=str(self.departed_annotator.id),
        )

        assert response.status_code == 200
        assert self.departed_annotator.id in self._user_ids(response)

    def test_soft_deleted_member_only_appears_via_column_predicate(self):
        """Soft-deleted ProjectMembers must not leak into unrelated column pickers."""
        soft_deleted = UserFactory(active_organization=self.project.organization)
        ProjectMember.objects.create(project=self.project, user=soft_deleted)
        AnnotationFactory(task=TaskFactory(project=self.project), completed_by=soft_deleted)
        soft_deleted.om_through.get(organization=self.project.organization).soft_delete()

        annotators = self._list('annotators')
        updated_by = self._list('updated_by')

        assert annotators.status_code == 200
        assert updated_by.status_code == 200
        assert soft_deleted.id in set(self._user_ids(annotators))
        assert soft_deleted.id not in set(self._user_ids(updated_by))

    def test_unknown_column_is_rejected(self):
        response = self._list('created_by')

        assert response.status_code == 400

    def test_lse_only_columns_are_rejected_on_lso(self):
        """LSE-only aliases must 400 on LSO — not silently return an empty 200."""
        for column in ('reviewers', 'comment_authors', 'skipped_by_annotator'):
            with self.subTest(column=column):
                assert self._list(column).status_code == 400

    def test_project_member_can_list_column_options(self):
        expected = self._membership_user_ids() | {self.departed_annotator.id}
        self.client.force_authenticate(self.annotator)
        response = self.client.get(
            f'/api/dm/projects/{self.project.id}/user-options/',
            {'column': 'annotators'},
        )

        assert response.status_code == 200
        assert set(self._user_ids(response)) == expected

    def test_non_member_follows_lso_organization_wide_project_visibility(self):
        ProjectMember.objects.filter(project=self.project, user=self.annotator).delete()
        expected = {
            self.updated_by.id,
            self.annotation_updated_by.id,
            self.non_participant.id,
            self.annotator.id,
            self.departed_annotator.id,
        }
        self.client.force_authenticate(self.annotator)
        response = self.client.get(
            f'/api/dm/projects/{self.project.id}/user-options/',
            {'column': 'annotators'},
        )

        assert response.status_code == 200
        assert set(self._user_ids(response)) == expected

    def _membership_user_ids(self):
        self.client.force_authenticate(self.owner)
        response = self.client.get(f'/api/dm/projects/{self.project.id}/user-options/')
        assert response.status_code == 200
        return set(self._user_ids(response))

    def _root_filter_matches(self, column, user_id):
        filters = Filters(
            conjunction='and',
            items=[
                Filter(
                    filter=f'filter:tasks:{column}',
                    operator='contains',
                    type='List',
                    value=[user_id],
                )
            ],
        )
        return apply_filters(Task.objects.filter(project=self.project), filters, self.project, request=None).exists()

    def _child_matcher_ids(self, column):
        annotations = Annotation.objects.filter(project=self.project)
        if column == 'annotators':
            return set(annotations.exclude(completed_by_id=None).values_list('completed_by_id', flat=True))
        if column == 'updated_by':
            return set(annotations.exclude(updated_by_id=None).values_list('updated_by_id', flat=True))
        raise AssertionError(f'Unsupported column {column}')

    def test_column_options_cover_membership_and_predicate_matchers(self):
        """Options include all current members and every root/child predicate matcher."""
        access_ids = self._membership_user_ids()

        for column in ('annotators', 'updated_by'):
            with self.subTest(column=column):
                option_ids = set(self._user_ids(self._list(column)))
                root_matchers = {user_id for user_id in access_ids if self._root_filter_matches(column, user_id)}
                child_matchers = self._child_matcher_ids(column)

                assert access_ids <= option_ids
                assert root_matchers <= option_ids
                assert child_matchers <= option_ids


class TestProjectStateAPIQueueCounters(APITestCase):
    """ProjectStateAPI must report queue counters for the requesting user.

    `queue_total` and `queue_done` are resolved from `ProjectSerializer.user_id`,
    which reads the request out of the serializer context. Without that context the
    serializer falls back to the first entry of its internal user cache, which is
    populated as a side effect of serializing `created_by`, so every requester used
    to receive the project owner's counters.
    """

    @classmethod
    def setUpTestData(cls):
        cls.organization = OrganizationFactory()
        cls.owner = cls.organization.created_by
        cls.project = ProjectFactory(organization=cls.organization, created_by=cls.owner)
        cls.viewer = UserFactory(active_organization=cls.organization)
        ProjectMember.objects.create(project=cls.project, user=cls.viewer)
        for _ in range(2):
            task = TaskFactory(project=cls.project)
            AnnotationFactory(task=task, project=cls.project, completed_by=cls.owner)
        cls.project.tasks.update(is_labeled=True)

    def _project_state(self, user):
        self.client.force_authenticate(user)
        response = self.client.get(f'/api/dm/project?project={self.project.id}')
        assert response.status_code == 200, response.content
        return response.json()

    def test_owner_sees_own_counters(self):
        state = self._project_state(self.owner)

        assert state['queue_total'] == 2
        assert state['queue_done'] == 2

    def test_viewer_does_not_see_owner_counters(self):
        state = self._project_state(self.viewer)

        assert state['queue_total'] == 0
        assert state['queue_done'] == 0
