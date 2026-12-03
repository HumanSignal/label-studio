"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import json

import pytest
from django.db import transaction
from io_storages.azure_blob.models import (
    AzureBlobImportStorage,
    AzureBlobImportStorageLink,
)
from io_storages.gcs.models import GCSImportStorage, GCSImportStorageLink
from io_storages.localfiles.models import (
    LocalFilesImportStorage,
    LocalFilesImportStorageLink,
)
from io_storages.redis.models import RedisImportStorage, RedisImportStorageLink
from io_storages.s3.models import S3ImportStorage, S3ImportStorageLink
from projects.models import Project

from ..utils import make_annotation, make_prediction, make_task, project_id  # noqa


@pytest.mark.parametrize(
    'tasks_count, annotations_count, predictions_count',
    [
        [10, 2, 2],
    ],
)
@pytest.mark.django_db
def test_action_delete_all_tasks(tasks_count, annotations_count, predictions_count, business_client, project_id):
    # create
    payload = dict(project=project_id, data={'test': 1})
    response = business_client.post(
        '/api/dm/views/',
        data=json.dumps(payload),
        content_type='application/json',
    )

    assert response.status_code == 201, response.content
    response.json()['id']

    project = Project.objects.get(pk=project_id)
    for _ in range(0, tasks_count):
        task_id = make_task({'data': {}}, project).id
        print('TASK_ID: %s' % task_id)
        for _ in range(0, annotations_count):
            print('COMPLETION')
            make_annotation({'result': []}, task_id)

        for _ in range(0, predictions_count):
            make_prediction({'result': []}, task_id)
    with transaction.atomic():
        business_client.post(
            f'/api/dm/actions?project={project_id}&id=delete_tasks',
            json={'selectedItems': {'all': True, 'excluded': []}},
        )
    assert project.tasks.count() == 0


@pytest.mark.django_db
def test_action_delete_all_tasks_keeps_tabs(business_client, project_id):
    filters = {
        'conjunction': 'and',
        'items': [{'filter': 'filter:tasks:id', 'operator': 'greater', 'type': 'Number', 'value': 1}],
    }
    view_ids = []
    for title in ('Default', 'Filtered'):
        response = business_client.post(
            '/api/dm/views/',
            data=json.dumps({'project': project_id, 'data': {'title': title, 'filters': filters}}),
            content_type='application/json',
        )
        assert response.status_code == 201, response.content
        view_ids.append(response.json()['id'])

    project = Project.objects.get(pk=project_id)
    for _ in range(3):
        make_task({'data': {}}, project)

    response = business_client.post(
        f'/api/dm/actions?project={project_id}&id=delete_tasks',
        json={'selectedItems': {'all': True, 'excluded': []}},
    )
    assert response.status_code == 200, response.content
    assert project.tasks.count() == 0

    response = business_client.get(f'/api/dm/views/?project={project_id}')
    assert response.status_code == 200, response.content
    views = sorted(response.json(), key=lambda view: view['id'])
    assert [view['id'] for view in views] == view_ids
    for view in views:
        assert [item['filter'] for item in view['data']['filters']['items']] == ['filter:tasks:id']


@pytest.mark.parametrize(
    'tasks_count, annotations_count, predictions_count',
    [
        [10, 2, 2],
    ],
)
@pytest.mark.django_db
def test_action_delete_all_annotations(tasks_count, annotations_count, predictions_count, business_client, project_id):
    # create
    payload = dict(project=project_id, data={'test': 1})
    response = business_client.post(
        '/api/dm/views/',
        data=json.dumps(payload),
        content_type='application/json',
    )

    assert response.status_code == 201, response.content
    response.json()['id']

    project = Project.objects.get(pk=project_id)
    for _ in range(0, tasks_count):
        task_id = make_task({'data': {}}, project).id
        print('TASK_ID: %s' % task_id)
        for _ in range(0, annotations_count):
            print('COMPLETION')
            make_annotation({'result': []}, task_id)

        for _ in range(0, predictions_count):
            make_prediction({'result': []}, task_id)
    # get next task - should be 0
    status = business_client.post(
        f'/api/dm/actions?project={project_id}&id=next_task',
        json={'selectedItems': {'all': True, 'excluded': []}},
    )
    assert status.status_code == 404
    business_client.post(
        f'/api/dm/actions?project={project_id}&id=delete_tasks_annotations',
        json={'selectedItems': {'all': True, 'excluded': []}},
    )
    # get next task - should be 1
    status = business_client.post(
        f'/api/dm/actions?project={project_id}&id=next_task',
        json={'selectedItems': {'all': True, 'excluded': []}},
    )
    assert status.status_code == 200


@pytest.mark.django_db
@pytest.mark.parametrize(
    'ordering, expected_first',
    [
        (['tasks:data.n'], 9),
        (['-tasks:data.n'], 100),
    ],
)
def test_action_next_task_keeps_numeric_column_order(business_client, project_id, ordering, expected_first):
    """Label Tasks As Displayed must follow a Number column's numeric order (9 < 10 < 100), not text order."""
    project = Project.objects.get(pk=project_id)
    for value in [10, 100, 9]:
        make_task({'data': {'text': f'task {value}', 'n': value}}, project)

    response = business_client.post(
        f'/api/dm/actions?project={project_id}&id=next_task',
        data=json.dumps(
            {
                'ordering': ordering,
                'selectedItems': {'all': True, 'excluded': []},
                'filters': {'conjunction': 'and', 'items': []},
                'columnsDisplayType': {'tasks:data.n': 'Number'},
            }
        ),
        content_type='application/json',
    )

    assert response.status_code == 200, response.content
    assert response.json()['data']['n'] == expected_first


@pytest.mark.django_db
@pytest.mark.parametrize(
    'storage_model, link_model',
    [
        (AzureBlobImportStorage, AzureBlobImportStorageLink),
        (GCSImportStorage, GCSImportStorageLink),
        (S3ImportStorage, S3ImportStorageLink),
        (LocalFilesImportStorage, LocalFilesImportStorageLink),
        (RedisImportStorage, RedisImportStorageLink),
    ],
)
def test_action_remove_duplicates(business_client, project_id, storage_model, link_model):
    # Setup
    project = Project.objects.get(pk=project_id)
    storage = storage_model.objects.create(project=project)

    # task 1: add not a duplicated task
    task_data = {'data': {'image': 'normal.jpg'}}
    task1 = make_task(task_data, project)

    # task 2: add duplicated task, no annotations
    task_data = {'data': {'image': 'duplicated.jpg'}}
    make_task(task_data, project)

    # task 3: add duplicated task, with annotations
    task3 = make_task(task_data, project)
    for _ in range(3):
        make_annotation({'result': []}, task3.id)

    # task 4: add duplicated task, with storage link and one annotation
    task4 = make_task(task_data, project)
    make_annotation({'result': []}, task4.id)
    # this task would have row_index=0 instead of None if it was created after multitask support was added
    link_model.objects.create(task=task4, key='duplicated.jpg', storage=storage)

    # task 5: add a non-duplicated task using the same key, ensuring multiple tasks in the same key don't interfere
    different_task_data = {'data': {'image': 'normal2.jpg'}}
    task5 = make_task(different_task_data, project)
    link_model.objects.create(task=task5, key='duplicated.jpg', row_index=1, storage=storage)

    # task 6: add duplicated task with a different storage link
    task6 = make_task(task_data, project)
    link_model.objects.create(task=task6, key='duplicated2.jpg', storage=storage)

    # task 7: add duplicated task with a different storage link
    task7 = make_task(task_data, project)
    link_model.objects.create(task=task7, key='duplicated3.jpg', storage=storage)

    # call the "remove duplicated tasks" action
    status = business_client.post(
        f'/api/dm/actions?project={project_id}&id=remove_duplicates',
        json={'selectedItems': {'all': True, 'excluded': []}},
    )

    # As the result, we should have only 3 tasks left:
    # task 1, task 5, and task 3 with storage link copied from task 4
    assert list(project.tasks.order_by('id').values_list('id', flat=True)) == [
        task1.id,
        task3.id,
        task5.id,
    ]
    assert status.status_code == 200
    assert link_model.objects.count() == 2
    assert project.annotations.count() == 4
    assert project.tasks.count() == 3


@pytest.mark.django_db
def test_action_remove_duplicates_with_annotations(business_client, project_id):
    """This test checks that the "remove_duplicates" action works correctly
    when there are annotations distributed among multiple duplicated tasks.
    Remove duplicates should keep the task with the first task with annotations,
    link other annotations to the first task and remove the excess tasks.
    """
    # Setup
    project = Project.objects.get(pk=project_id)
    storage = S3ImportStorage.objects.create(project=project)

    # task 1: add not a duplicated task
    task_data = {'data': {'image': 'normal.jpg'}}
    task1 = make_task(task_data, project)

    # task 2: add duplicated task, no annotations
    task_data = {'data': {'image': 'duplicated.jpg'}}
    task2 = make_task(task_data, project)
    make_annotation({'result': []}, task2.id)
    make_annotation({'result': [], 'was_cancelled': True}, task2.id)

    # task 3: add duplicated task, with annotations
    task3 = make_task(task_data, project)
    for _ in range(3):
        make_annotation({'result': []}, task3.id)

    # task 4: add duplicated task, with storage link and one annotation
    task4 = make_task(task_data, project)
    make_annotation({'result': []}, task4.id)
    S3ImportStorageLink.objects.create(task=task4, key='duplicated.jpg', storage=storage)

    # call the "remove duplicated tasks" action
    status = business_client.post(
        f'/api/dm/actions?project={project_id}&id=remove_duplicates',
        json={'selectedItems': {'all': True, 'excluded': []}},
    )

    # as the result, we should have only 2 tasks left:
    # task 1 and task 3 with storage link copied from task 4
    assert list(project.tasks.order_by('id').values_list('id', flat=True)) == [
        task1.id,
        task2.id,
    ], 'tasks ids wrong'
    assert status.status_code == 200, 'status code wrong'
    assert S3ImportStorageLink.objects.count() == 1, 'storage links count wrong'
    assert project.annotations.count() == 6, 'annotations count wrong'
    assert project.annotations.filter(was_cancelled=True).count() == 1, 'was_cancelled counter wrong'
    assert project.tasks.count() == 2, 'tasks count wrong'
    assert task1.annotations.count() == 0, 'task1 annotations count wrong'
    assert task2.annotations.count() == 6, 'task2 annotations count wrong'
    assert task2.annotations.filter(was_cancelled=True).count() == 1, 'was_cancelled counter wrong'


@pytest.mark.django_db
def test_action_unknown_id_returns_400(business_client, project_id):
    response = business_client.post(
        f'/api/dm/actions?project={project_id}&id=assign_annotators',
        json={'selectedItems': {'all': True, 'excluded': []}},
    )
    assert response.status_code == 400, response.content
    assert "Can't find 'assign_annotators' in registered actions" in response.content.decode()


@pytest.mark.django_db
def test_action_cache_labels(business_client, project_id):
    """This test checks that the "cache_labels" action works correctly
    when there are annotations distributed among multiple tasks.
    """
    # Setup
    project = Project.objects.get(pk=project_id)

    # task 1: add a task with specific labels
    task_data = {'data': {'image': 'image1.jpg'}}
    task1 = make_task(task_data, project)
    make_annotation(
        {
            'result': [
                {
                    'from_name': 'label1',
                    'to_name': 'image',
                    'type': 'labels',
                    'value': {'labels': ['Car']},
                }
            ]
        },
        task1.id,
    )

    # task 2: add a task with different labels
    task_data = {'data': {'image': 'image2.jpg'}}
    task2 = make_task(task_data, project)
    make_annotation(
        {
            'result': [
                {
                    'from_name': 'label1',
                    'to_name': 'image',
                    'type': 'labels',
                    'value': {'labels': ['Car']},
                },
                {
                    'from_name': 'label1',
                    'to_name': 'image',
                    'type': 'labels',
                    'value': {'labels': ['Car', 'Airplane']},
                },
            ]
        },
        task2.id,
    )

    # call the "cache_labels" action with counters
    status = business_client.post(
        f'/api/dm/actions?project={project_id}&id=cache_labels',
        data=json.dumps(
            {
                'selectedItems': {'all': True, 'excluded': []},
                'control_tag': 'label1',
                'with_counters': 'yes',
            }
        ),
        content_type='application/json',
    )

    # Assertions
    # Replace these with the actual assertions for your cache_labels function
    tasks = project.tasks
    assert status.status_code == 200, 'status code wrong'
    assert tasks.count() == 2, 'tasks count wrong'
    assert tasks.get(id=task1.id).data.get('cache_label1') == 'Car: 1', 'cache_label1 wrong for task 1'
    assert tasks.get(id=task2.id).data.get('cache_label1') == 'Airplane: 1, Car: 2', 'cache_label1 wrong for task 2'

    # call the "cache_labels" action without counters
    status = business_client.post(
        f'/api/dm/actions?project={project_id}&id=cache_labels',
        data=json.dumps(
            {
                'selectedItems': {'all': True, 'excluded': []},
                'control_tag': 'label1',
                'with_counters': 'no',
            }
        ),
        content_type='application/json',
    )

    # Assertions
    # Replace these with the actual assertions for your cache_labels function
    assert status.status_code == 200, 'status code wrong'
    assert tasks.get(id=task1.id).data.get('cache_label1') == 'Car', 'cache_label1 wrong for task 1'
    assert tasks.get(id=task2.id).data.get('cache_label1') == 'Airplane, Car', 'cache_label1 wrong for task 2'


@pytest.mark.django_db
@pytest.mark.parametrize('ordering', (['-tasks:id'], ['-tasks:data.rank']))
def test_next_task_as_displayed_skips_task_locked_by_another_user(business_client, project_id, ordering):
    """UTC-1793: "Label Tasks As Displayed" sends the tab's ordering; the Data manager queue must skip
    a task another user holds a lock on and serve the next one in the tab's order."""
    from tasks.models import Task
    from users.tests.factories import UserFactory

    project = Project.objects.get(pk=project_id)
    project.maximum_annotations = 1
    project.save(update_fields=['maximum_annotations'])
    # the tab shows task_ids[2], task_ids[1], task_ids[0] (by id, or by an annotated data column)
    task_ids = [make_task({'data': {'text': f'task {i}', 'rank': i}}, project).id for i in range(3)]
    Task.objects.get(pk=task_ids[2]).set_lock(UserFactory())

    response = business_client.post(
        f'/api/dm/actions?project={project_id}&id=next_task',
        data=json.dumps({'ordering': ordering}),
        content_type='application/json',
    )

    assert response.status_code == 200
    assert response.json()['id'] == task_ids[1]
    assert 'Data manager queue' in response.json()['queue']


@pytest.mark.django_db
def test_next_task_as_displayed_stays_in_filter_with_own_lock_outside(business_client, project_id):
    """FIT-3976: "Label Tasks As Displayed" serves only tasks in the filter, even when the user holds a lock on
    a task outside it, and ends when the filtered tasks are done."""
    from tasks.models import Task

    user = business_client.admin
    project = Project.objects.get(pk=project_id)
    project.maximum_annotations = 1
    project.save(update_fields=['maximum_annotations'])
    task_ids = [make_task({'data': {'text': f'task {i}'}}, project).id for i in range(6)]
    # opened earlier in a Label All stream: still locked to the same user, outside the filter
    Task.objects.get(pk=task_ids[0]).set_lock(user)
    # labeled by the user, inside the filter
    make_annotation({'result': [], 'completed_by': user}, task_ids[3])
    body = {
        'filters': {
            'conjunction': 'and',
            'items': [{'filter': 'filter:tasks:id', 'operator': 'greater', 'type': 'Number', 'value': task_ids[2]}],
        },
        'ordering': [],
    }

    served = []
    for _ in range(4):
        response = business_client.post(
            f'/api/dm/actions?project={project_id}&id=next_task',
            data=json.dumps(body),
            content_type='application/json',
        )
        if response.status_code == 404:
            break
        assert response.status_code == 200, response.content
        data = response.json()
        served.append(data['id'])
        make_annotation({'result': [], 'completed_by': user}, data['id'])

    assert served == task_ids[4:]
