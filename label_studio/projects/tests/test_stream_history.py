"""Tests for projects.functions.stream_history (label stream history)."""

import json

from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from projects.functions.stream_history import (
    ANNOTATION_ID_KEY,
    TASK_ID_KEY,
    add_stream_history,
    get_label_stream_history,
)
from projects.models import LabelStreamHistory
from projects.tests.factories import ProjectFactory
from rest_framework.test import APIClient
from tasks.models import Task
from tasks.tests.factories import AnnotationFactory, TaskFactory
from users.tests.factories import UserFactory


class TestAddStreamHistory(TestCase):
    def setUp(self):
        self.project = ProjectFactory()
        self.user = self.project.created_by
        self.tasks = TaskFactory.create_batch(4, project=self.project)

    def _history(self):
        return LabelStreamHistory.objects.get(user=self.user, project=self.project).data

    def test_appends_new_tasks_in_serve_order(self):
        for task in self.tasks[:3]:
            add_stream_history(task, self.user, self.project)

        assert [h[TASK_ID_KEY] for h in self._history()] == [t.id for t in self.tasks[:3]]

    def test_task_served_again_moves_to_end(self):
        """A task next_task serves again becomes the newest entry, so the editor's
        next arrow cannot jump from it to older history entries (FIT-3847)."""
        a, b, c, _ = self.tasks
        for task in (a, b, c):
            add_stream_history(task, self.user, self.project)

        add_stream_history(a, self.user, self.project)

        assert [h[TASK_ID_KEY] for h in self._history()] == [b.id, c.id, a.id]

    def test_task_served_again_keeps_its_annotation_id(self):
        a, b, _, _ = self.tasks
        add_stream_history(a, self.user, self.project)
        add_stream_history(b, self.user, self.project)
        history = LabelStreamHistory.objects.get(user=self.user, project=self.project)
        history.data[0][ANNOTATION_ID_KEY] = 123
        history.save()

        add_stream_history(a, self.user, self.project)

        assert self._history() == [
            {TASK_ID_KEY: b.id, ANNOTATION_ID_KEY: None},
            {TASK_ID_KEY: a.id, ANNOTATION_ID_KEY: 123},
        ]

    @override_settings(LABEL_STREAM_HISTORY_LIMIT=3)
    def test_history_is_trimmed_to_limit_keeping_newest(self):
        for task in self.tasks:
            add_stream_history(task, self.user, self.project)

        assert [h[TASK_ID_KEY] for h in self._history()] == [t.id for t in self.tasks[1:]]

    def test_none_task_is_ignored(self):
        add_stream_history(None, self.user, self.project)

        assert not LabelStreamHistory.objects.filter(user=self.user, project=self.project).exists()

    def test_reading_filters_deleted_tasks_and_does_not_save(self):
        """A save from a read could drop a task that next_task adds at the same time."""
        a, b, *_ = self.tasks
        add_stream_history(a, self.user, self.project)
        add_stream_history(b, self.user, self.project)
        stored = self._history()
        a_id = a.id
        a.delete()

        with CaptureQueriesContext(connection) as queries:
            history = get_label_stream_history(self.user, self.project)

        assert [h[TASK_ID_KEY] for h in history] == [b.id]
        assert all(query['sql'].startswith('SELECT') for query in queries)
        assert self._history() == stored
        assert stored[0][TASK_ID_KEY] == a_id


class TestLabelStreamHistoryScope(TestCase):
    """FIT-3976: a Data Manager stream ("Label Tasks As Displayed") sends its filters, ordering and selection,
    and its history keeps only the tasks they match, so "previous" never opens a task outside the stream."""

    def setUp(self):
        self.project = ProjectFactory()
        self.user = self.project.created_by
        self.tasks = TaskFactory.create_batch(5, project=self.project)
        for task in self.tasks:
            add_stream_history(task, self.user, self.project)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.url = f'/api/projects/{self.project.id}/label-stream-history/'

    def _get(self, query=None):
        params = {} if query is None else {'query': json.dumps(query)}
        response = self.client.get(self.url, params)
        assert response.status_code == 200, response.content
        return [h[TASK_ID_KEY] for h in response.json()]

    def _id_greater_than(self, task):
        return {
            'conjunction': 'and',
            'items': [{'filter': 'filter:tasks:id', 'operator': 'greater', 'type': 'Number', 'value': task.id}],
        }

    def test_without_scope_returns_the_whole_history(self):
        assert self._get() == [t.id for t in self.tasks]

    def test_filtered_stream_keeps_only_tasks_in_the_filter(self):
        ids = self._get({'filters': self._id_greater_than(self.tasks[2]), 'ordering': []})

        assert ids == [self.tasks[3].id, self.tasks[4].id]

    def test_selected_tasks_stream_keeps_only_selected_tasks(self):
        selected = {'all': False, 'included': [self.tasks[1].id, self.tasks[4].id]}

        assert self._get({'selectedItems': selected}) == [self.tasks[1].id, self.tasks[4].id]

    def test_ordering_only_keeps_history_order_and_all_tasks(self):
        assert self._get({'ordering': ['-tasks:id']}) == [t.id for t in self.tasks]

    def test_scoped_read_does_not_change_the_stored_history(self):
        self._get({'filters': self._id_greater_than(self.tasks[2])})

        stored = LabelStreamHistory.objects.get(user=self.user, project=self.project).data
        assert [h[TASK_ID_KEY] for h in stored] == [t.id for t in self.tasks]

    def test_malformed_query_is_a_400(self):
        for query in ('{not json', '[1]', '"filters"'):
            response = self.client.get(self.url, {'query': query})

            assert response.status_code == 400, query


class TestLabelStreamCounts(TestCase):
    """FIT-3976: the "M of N" counter of a Data Manager stream counts the tasks in its filter, not the project."""

    def setUp(self):
        self.project = ProjectFactory(maximum_annotations=1)
        self.user = self.project.created_by
        self.other = UserFactory()
        self.tasks = TaskFactory.create_batch(6, project=self.project)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.url = f'/api/projects/{self.project.id}/label-stream-counts/'

    def _label(self, task, user, was_cancelled=False):
        AnnotationFactory(task=task, completed_by=user, project=self.project, was_cancelled=was_cancelled)
        # what a submit leaves: maximum_annotations=1, so one submitted annotation labels the task
        if not was_cancelled:
            Task.objects.filter(pk=task.pk).update(is_labeled=True)

    def _counts(self, query):
        response = self.client.get(self.url, {'query': json.dumps(query)})
        assert response.status_code == 200, response.content
        return response.json()['queue_total'], response.json()['queue_done']

    def _id_greater_than(self, task):
        return {
            'filters': {
                'conjunction': 'and',
                'items': [{'filter': 'filter:tasks:id', 'operator': 'greater', 'type': 'Number', 'value': task.id}],
            }
        }

    def test_counts_only_tasks_in_the_filter(self):
        # in the filter (tasks 2-5): mine labeled, someone else's labeled, two unlabeled
        self._label(self.tasks[2], self.user)
        self._label(self.tasks[3], self.other)
        # outside the filter: mine
        self._label(self.tasks[0], self.user)

        # total = unlabeled (2) + labeled by me (1); done = labeled by me (1)
        assert self._counts(self._id_greater_than(self.tasks[1])) == (3, 1)

    def test_selected_tasks(self):
        self._label(self.tasks[4], self.user)
        selected = {'all': False, 'included': [self.tasks[1].id, self.tasks[4].id]}

        assert self._counts({'selectedItems': selected}) == (2, 1)

    def test_skips_are_not_done_when_skipped_tasks_come_back(self):
        self.project.skip_queue = self.project.SkipQueue.REQUEUE_FOR_ME
        self.project.save(update_fields=['skip_queue'])
        self._label(self.tasks[3], self.user)
        self._label(self.tasks[4], self.user, was_cancelled=True)

        assert self._counts(self._id_greater_than(self.tasks[1])) == (4, 1)

    def test_malformed_query_is_a_400(self):
        assert self.client.get(self.url, {'query': '[1]'}).status_code == 400
