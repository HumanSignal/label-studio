from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('tasks', '0065_annotation_asked_dimensions'),
    ]

    operations = [
        migrations.AddField(
            model_name='annotation',
            name='locked_answers',
            field=models.JSONField(
                default=None,
                help_text='For a partial annotation, the answers it was given pre-selected and locked, as result '
                'items. Never part of the result. Null when none',
                null=True,
                verbose_name='locked answers',
            ),
        ),
    ]
