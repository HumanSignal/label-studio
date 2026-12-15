"""URL routing for RailTwin LST Label Studio integration."""

from pathlib import Path

from core.utils.static_serve import serve
from django.urls import path, re_path

from railtwin_lst import views

LST_STATIC_ROOT = str(Path(__file__).resolve().parent / 'static')
TRAINING_ROOT = Path(__file__).resolve().parents[3]
LOGO_ROOT = TRAINING_ROOT / 'assets'
if not (LOGO_ROOT / 'logo.svg').is_file():
    LOGO_ROOT = TRAINING_ROOT.parent / 'assets'

urlpatterns = [
    path('lst/logo.svg', serve, kwargs={'path': 'logo.svg', 'document_root': LOGO_ROOT}, name='railtwin-lst-logo'),
    re_path(r'^lst/static/(?P<path>.*)$', serve, kwargs={'document_root': LST_STATIC_ROOT, 'show_indexes': False}),
    # Studio HTML pages
    path('lst/', views.studio_home, name='railtwin-lst-home'),
    path('lst/snipping/', views.studio_snipping, name='railtwin-lst-snipping'),
    path('lst/training/', views.studio_training, name='railtwin-lst-training'),
    path('lst/help/', views.studio_help, name='railtwin-lst-help'),

    # Workspace & Manifest API
    path('lst/api/state/', views.api_state, name='railtwin-api-state'),
    path('lst/api/manifest/open/', views.api_manifest_open, name='railtwin-api-manifest-open'),
    path('lst/api/manifest/sync/', views.api_manifest_sync, name='railtwin-api-manifest-sync'),
    path('lst/api/split/assign-last-test/', views.api_assign_last_test, name='railtwin-api-assign-last-test'),

    # Example & PlanPro Inspector API
    path('lst/api/task/<int:task_id>/example/', views.api_example_by_task, name='railtwin-api-task-example'),
    path('lst/api/examples/<str:example_id>/', views.api_example_detail, name='railtwin-api-example-detail'),
    path('lst/api/examples/<str:example_id>/approve/', views.api_example_approve, name='railtwin-api-example-approve'),
    path('lst/api/examples/<str:example_id>/target/', views.api_example_target, name='railtwin-api-example-target'),
    path('lst/api/examples/<str:example_id>/reset-full-page/', views.api_example_reset_full_page, name='railtwin-api-reset-full-page'),
    path('lst/api/examples/<str:example_id>/remove-image/', views.api_example_remove_image, name='railtwin-api-remove-image'),

    # PDF / Image Upload & Snipping API
    path('lst/api/upload/', views.api_upload_source, name='railtwin-api-upload'),
    path('lst/api/source/<str:source_id>/info/', views.api_source_info, name='railtwin-api-source-info'),
    path('lst/api/source/<str:source_id>/page/<int:page>/', views.api_source_page_image, name='railtwin-api-source-page'),
    path('lst/api/snip/', views.api_snip_apply, name='railtwin-api-snip'),

    # Knowledge Base Catalog & .rtlst Project Import API
    path('lst/api/catalog/', views.api_catalog_list, name='railtwin-api-catalog-list'),
    path('lst/api/catalog/import/', views.api_catalog_import, name='railtwin-api-catalog-import'),
    path('lst/api/project/import/', views.api_project_import, name='railtwin-api-project-import'),

    # Dataset media & Original-PDF page serving
    re_path(r'^lst/api/media/(?P<token>[0-9a-fA-F]+)/(?P<relpath>.+)$', views.api_media, name='railtwin-api-media'),
    re_path(
        r'^lst/api/pdf-page/(?P<token>[0-9a-fA-F]+)/(?P<sha256>[0-9a-fA-F]+)/(?P<page>\d+)/$',
        views.api_pdf_page,
        name='railtwin-api-pdf-page',
    ),
    path('lst/api/crops/materialize/', views.api_materialize_crops, name='railtwin-api-materialize-crops'),

    # QLoRA Training & Evaluation API
    path('lst/api/runs/', views.api_runs_list, name='railtwin-api-runs-list'),
    path('lst/api/runs/start/', views.api_run_start, name='railtwin-api-run-start'),
    path('lst/api/runs/<str:name>/', views.api_run_detail, name='railtwin-api-run-detail'),
    path('lst/api/runs/<str:name>/cancel/', views.api_run_cancel, name='railtwin-api-run-cancel'),
]
