from django.db import models
from django.contrib.auth.models import User

class AnnotationHistory(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE) # utilisateur qui a fait l'annotation
    action = models.CharField(max_length=255) # description de l'action
    timestamp = models.DateTimeField(auto_now_add=True) # date et heure de l'action
    files_list = models.TextField()  # liste des fichiers concernés
    confidence = models.FloatField(null=True, blank=True)  # confidence score (nullable)
    image_file = models.TextField(null=True, blank=True)  # image file path (nullable)
    result_type = models.CharField(max_length=50, null=True, blank=True)  # result type (nullable)

    def __str__(self):
        return f"{self.user.username} - {self.action} at {self.timestamp}"