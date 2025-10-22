from django.contrib import admin
from django.urls import path, include




from .views import *


urlpatterns = [
    path("", index,name='index'),
    path("upload/", upload, name='upload'),
    path("resultats/", resultats, name="resultats"),
    path("historique/", historique, name="historique"),
    path("view-image/<int:analysis_id>/", view_image, name="view_image"),
    path("data-viewer/", data_viewer, name="data_viewer"),
    path("upload-file-viewer/", upload_file_for_viewer, name="upload_file_viewer"),
    path("admin/", admin.site.urls),
    path("account/", include("account.urls"))
]

from django.conf import settings
from django.conf.urls.static import static

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

