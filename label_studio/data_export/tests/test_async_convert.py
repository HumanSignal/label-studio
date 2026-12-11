from unittest.mock import patch

import pytest
from data_export.api import async_convert
from data_export.models import ConvertedFormat, Export
from projects.tests.factories import ProjectFactory
from rest_framework.exceptions import ValidationError

pytestmark = pytest.mark.django_db


def test_conversion_without_output_names_format_and_config():
    """A converter that writes nothing for this config must say so, not blame missing annotations."""
    project = ProjectFactory()
    export = Export.objects.create(project=project, created_by=project.created_by)
    converted = ConvertedFormat.objects.create(
        project=project, export=export, export_type='BRUSH_TO_PNG', status=ConvertedFormat.Status.CREATED
    )

    with patch.object(Export, 'convert_file', return_value=None):
        with pytest.raises(ValidationError) as excinfo:
            async_convert(converted.id, 'BRUSH_TO_PNG', project, hostname='http://localhost')

    message = str(excinfo.value.detail[0])
    assert message == (
        "BRUSH_TO_PNG conversion produced no output for this project's labeling configuration "
        'and the annotations in the export snapshot'
    )
    assert 'probably there are no annotations' not in message
