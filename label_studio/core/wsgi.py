"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import os

from django.core.wsgi import get_wsgi_application
from django.db import connections

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

application = get_wsgi_application()

# uWSGI loads the app in the master and forks the workers from it: never let workers share a DB connection
# opened while loading the app.
connections.close_all()
