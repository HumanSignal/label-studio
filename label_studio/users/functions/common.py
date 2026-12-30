"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import os
import uuid
from time import time

from core.utils.common import load_func
from django import forms
from django.conf import settings
from django.contrib import auth
from django.core.files.images import get_image_dimensions
from django.shortcuts import redirect
from django.urls import reverse
from organizations.models import Organization
from users.step_up import mark_federated_login


def hash_upload(instance, filename):
    filename = str(uuid.uuid4())[0:8] + '-' + filename
    return settings.AVATAR_PATH + '/' + filename


def check_avatar(files):
    images = list(files.items())
    if not images:
        return None

    _, avatar = list(files.items())[0]  # get first file
    w, h = get_image_dimensions(avatar)
    if not w or not h:
        raise forms.ValidationError("Can't read image, try another one")

    # validate dimensions
    max_width = max_height = 1200
    if w > max_width or h > max_height:
        raise forms.ValidationError('Please use an image that is %s x %s pixels or smaller.' % (max_width, max_height))

    valid_extensions = ['jpeg', 'jpg', 'gif', 'png']

    filename = avatar.name
    # check file extension
    ext = os.path.splitext(filename)[1].lstrip('.').lower()
    if ext not in valid_extensions:
        raise forms.ValidationError('Please upload a valid image file with extensions: JPEG, JPG, GIF, or PNG.')

    # validate content type
    main, sub = avatar.content_type.split('/')
    if not (main == 'image' and sub.lower() in valid_extensions):
        raise forms.ValidationError('Please use a JPEG, GIF or PNG image.')

    # validate file size
    max_size = 1024 * 1024
    if len(avatar) > max_size:
        raise forms.ValidationError('Avatar file size may not exceed ' + str(max_size / 1024) + ' kb')

    return avatar


def can_read_avatar(requester, owner):
    """Whether `requester` may read `owner`'s uploaded avatar file.

    Allowed for the owner and for requesters whose active organization counts the owner among its
    active members. `Organization.has_user` is not enough: it also matches removed members and, in
    LSE, pending invites and deactivated members, which lets an unrelated organization read the file.
    """
    if requester.pk == owner.pk:
        return True
    organization = requester.active_organization
    if organization is None:
        return False
    return organization.active_members.filter(user=owner, deleted_at__isnull=True).exists()


def save_user(request, next_page, user_form):
    """Save user instance to DB"""
    user = user_form.save()
    user.username = user.email.split('@')[0]
    user.save()

    if Organization.objects.exists():
        org = Organization.objects.first()
        org.add_user(user)
    else:
        org = Organization.create_organization(created_by=user, title='Label Studio')
    user.active_organization = org
    user.save(update_fields=['active_organization'])

    request.advanced_json = {
        'email': user.email,
        'allow_newsletters': user.allow_newsletters,
        'update-notifications': 1,
        'new-user': 1,
        'how_find_us': user_form.cleaned_data.get('how_find_us', ''),
    }
    if user_form.cleaned_data.get('how_find_us', '') == 'Other':
        request.advanced_json['elaborate'] = user_form.cleaned_data.get('elaborate', '')

    redirect_url = next_page if next_page else reverse('projects:project-index')
    login(request, user, backend='django.contrib.auth.backends.ModelBackend')
    return redirect(redirect_url)


def proceed_registration(request, user_form, organization_form, next_page):
    """Register a new user for POST user_signup"""
    # save user to db
    save_user = load_func(settings.SAVE_USER)
    response = save_user(request, next_page, user_form)

    return response


def login(request, user, *args, **kwargs):
    # Signing in the user who is already signed in (e.g. they opened an invite link) checks no credentials
    current_user = getattr(request, 'user', None)
    if current_user is not None and current_user.is_authenticated and current_user.pk == user.pk:
        mark_federated_login(request)
    # Stamp after auth.login: it flushes a session that still belongs to another user, which would erase
    # last_login and make the session timeout middleware log the new user straight out.
    result = auth.login(request, user, *args, **kwargs)
    request.session['last_login'] = time()
    # FIT-2969: stamp the org this session was created against (a no-op attribute on
    # installs without the LSE host-domains app -- ``request.organization`` is only set
    # by ``OrganizationHostMiddleware``). The binding middleware rejects a session used
    # on a *different* host's org later, independent of whatever home_organization says
    # at that point -- see lse_organizations/domains/binding.py.
    # Read the id OrganizationHostMiddleware stamped beside the lazy organization: touching
    # ``.id`` on the lazy object would load the Organization row on every login.
    host_organization = getattr(request, 'organization', None)
    if host_organization is not None:
        host_organization_id = getattr(request, '_org_domain_organization_id', None)
        request.session['org_id'] = host_organization_id if host_organization_id is not None else host_organization.id
    return result
