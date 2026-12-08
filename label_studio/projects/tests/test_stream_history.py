"""Tests for projects.functions.stream_history (label stream history)."""

from django.test import TestCase, override_settings
from projects.functions.stream_history import ANNOTATION_ID_KEY, TASK_ID_KEY, add_stream_history
from projects.models import LabelStreamHistory
from projects.tests.factories import ProjectFactory
from tasks.tests.factories import TaskFactory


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
