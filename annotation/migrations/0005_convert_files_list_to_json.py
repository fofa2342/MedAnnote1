# Generated migration for converting files_list from TextField to JSONField
from django.db import migrations, models
import json


def convert_text_to_json(apps, schema_editor):
    """
    Data migration to convert existing TextField data to proper JSON format.
    """
    AnnotationHistory = apps.get_model('annotation', 'AnnotationHistory')

    for history in AnnotationHistory.objects.all():
        if history.files_list:
            # Try to parse as JSON
            try:
                parsed = json.loads(history.files_list)
                # Already valid JSON, keep it
                if isinstance(parsed, (list, dict)):
                    history.files_list = json.dumps(parsed)
                else:
                    # Convert to list format
                    history.files_list = json.dumps([parsed])
            except (json.JSONDecodeError, TypeError):
                # Not valid JSON, try to split by comma (legacy format)
                files = [f.strip() for f in history.files_list.split(',') if f.strip()]
                # Convert to new format
                files_json = [{'name': fname, 'category': 'legacy'} for fname in files]
                history.files_list = json.dumps(files_json)

            history.save()


def reverse_json_to_text(apps, schema_editor):
    """
    Reverse migration: Convert JSON back to simple comma-separated text.
    """
    AnnotationHistory = apps.get_model('annotation', 'AnnotationHistory')

    for history in AnnotationHistory.objects.all():
        if history.files_list:
            try:
                parsed = json.loads(history.files_list)
                if isinstance(parsed, list):
                    # Extract filenames
                    filenames = [item.get('name', str(item)) if isinstance(item, dict) else str(item) for item in parsed]
                    history.files_list = ', '.join(filenames)
                else:
                    history.files_list = str(parsed)
            except (json.JSONDecodeError, TypeError):
                # Already text, keep as is
                pass

            history.save()


class Migration(migrations.Migration):

    dependencies = [
        ('annotation', '0002_rename_files_annotationhistory_files_list'),
    ]

    operations = [
        # Step 1: Run data migration before changing field type
        migrations.RunPython(convert_text_to_json, reverse_json_to_text),

        # Step 2: Change field type from TextField to JSONField
        migrations.AlterField(
            model_name='annotationhistory',
            name='files_list',
            field=models.JSONField(default=list, help_text='List of files involved in this annotation'),
        ),

        # Step 3: Add Meta options for better performance
        migrations.AlterModelOptions(
            name='annotationhistory',
            options={
                'ordering': ['-timestamp'],
                'verbose_name': 'Annotation History',
                'verbose_name_plural': 'Annotation Histories'
            },
        ),

        # Step 4: Add database indexes for better query performance
        migrations.AddIndex(
            model_name='annotationhistory',
            index=models.Index(fields=['user', '-timestamp'], name='annotation_user_ts_idx'),
        ),
        migrations.AddIndex(
            model_name='annotationhistory',
            index=models.Index(fields=['-timestamp'], name='annotation_ts_idx'),
        ),

        # Step 5: Add new fields
        migrations.AddField(
            model_name='annotationhistory',
            name='image_file',
            field=models.CharField(blank=True, help_text='Reference to the image file', max_length=500, null=True),
        ),
        migrations.AddField(
            model_name='annotationhistory',
            name='result_type',
            field=models.CharField(
                blank=True,
                choices=[('normal', 'Normal'), ('warning', 'Warning'), ('error', 'Error')],
                default='normal',
                help_text='Type of result',
                max_length=50,
                null=True
            ),
        ),
    ]
