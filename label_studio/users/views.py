"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import logging
from urllib.parse import quote

from core.feature_flags import flag_set
from core.middleware import enforce_csrf_checks
from core.utils.common import load_func
from core.utils.org_urls import get_org_origin
from django.conf import settings
from django.contrib import auth
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.shortcuts import redirect, render, reverse
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_http_methods
from organizations.forms import OrganizationSignupForm
from organizations.models import Organization
from users import forms
from users.functions import login, proceed_registration

logger = logging.getLogger()


def _logout_redirect_url(request):
    if settings.LOGOUT_REDIRECT_URL:
        return settings.LOGOUT_REDIRECT_URL

    # FIT-2965: org-domain origin when host enforcement is enabled for the request's resolved
    # organization (LSE only -- request.organization is set by OrganizationHostMiddleware; LSO has
    # no org-domain concept, so get_org_origin() here is exactly settings.HOSTNAME, unchanged).
    redirect_origin = get_org_origin(getattr(request, 'organization', None))
    if redirect_origin:
        redirect_url = redirect_origin
        if not redirect_url.endswith('/'):
            redirect_url += '/'
        return redirect_url
    return '/'


@require_http_methods(['GET', 'POST'])
def logout(request):
    if request.method == 'GET':
        # GET must not end the session: any third-party page can trigger a top-level GET navigation
        if request.user.is_authenticated:
            return render(request, 'users/user_logout.html')
        return redirect(_logout_redirect_url(request))

    auth.logout(request)
    return redirect(_logout_redirect_url(request))


# Set directly instead of @enforce_csrf_checks so the check does not depend on USE_ENFORCE_CSRF_CHECKS
logout._dont_enforce_csrf_checks = False


@enforce_csrf_checks
def user_signup(request):
    """Sign up page"""
    user = request.user
    next_page = request.GET.get('next')
    token = request.GET.get('token')

    # checks if the URL is a safe redirection.
    if not next_page or not url_has_allowed_host_and_scheme(url=next_page, allowed_hosts=request.get_host()):
        next_page = reverse('main')

    user_form = forms.UserSignupForm()
    organization_form = OrganizationSignupForm()

    if user.is_authenticated:
        return redirect(next_page)

    # make a new user
    if request.method == 'POST':
        organization = Organization.objects.first()
        token_is_valid = bool(
            token and organization and token == organization.token and not organization.is_invite_token_expired
        )
        if settings.DISABLE_SIGNUP_WITHOUT_LINK is True:
            if not token_is_valid:
                raise PermissionDenied()
        else:
            if token and organization and not token_is_valid:
                raise PermissionDenied()

        user_form = forms.UserSignupForm(request.POST)
        organization_form = OrganizationSignupForm(request.POST)

        if user_form.is_valid():
            redirect_response = proceed_registration(request, user_form, organization_form, next_page)
            if redirect_response:
                return redirect_response

    if flag_set('fflag_feat_front_lsdv_e_297_increase_oss_to_enterprise_adoption_short'):
        return render(
            request,
            'users/new-ui/user_signup.html',
            {
                'user_form': user_form,
                'organization_form': organization_form,
                'next': quote(next_page),
                'token': token,
                'found_us_options': forms.FOUND_US_OPTIONS,
                'elaborate': forms.FOUND_US_ELABORATE,
            },
        )

    return render(
        request,
        'users/user_signup.html',
        {
            'user_form': user_form,
            'organization_form': organization_form,
            'next': quote(next_page),
            'token': token,
        },
    )


@enforce_csrf_checks
def user_login(request):
    """Login page"""
    user = request.user
    next_page = request.GET.get('next')

    # checks if the URL is a safe redirection.
    if not next_page or not url_has_allowed_host_and_scheme(url=next_page, allowed_hosts=request.get_host()):
        next_page = reverse('main')

    login_form = load_func(settings.USER_LOGIN_FORM)
    form = login_form()

    if user.is_authenticated:
        return redirect(next_page)

    if request.method == 'POST':
        form = login_form(request.POST)
        if form.is_valid():
            user = form.cleaned_data['user']
            login(request, user, backend='django.contrib.auth.backends.ModelBackend')
            if form.cleaned_data['persist_session'] is not True:
                # Set the session to expire when the browser is closed
                request.session['keep_me_logged_in'] = False
                request.session.set_expiry(0)

            # user is organization member
            org_pk = Organization.find_by_user(user).pk
            user.active_organization_id = org_pk
            user.save(update_fields=['active_organization'])
            return redirect(next_page)

    if flag_set('fflag_feat_front_lsdv_e_297_increase_oss_to_enterprise_adoption_short'):
        return render(request, 'users/new-ui/user_login.html', {'form': form, 'next': quote(next_page)})

    return render(request, 'users/user_login.html', {'form': form, 'next': quote(next_page)})


@require_http_methods(['GET', 'POST'])
@login_required
def user_reauthenticate(request):
    """Sign out and back in to prove identity for a step-up protected action (users/step_up.py).

    GET only renders a confirmation page: any third-party page can trigger a top-level GET navigation.
    The session ends on a POST with a CSRF token.
    """
    next_url = request.POST.get('next') or request.GET.get('next') or '/'
    if not url_has_allowed_host_and_scheme(next_url, allowed_hosts={request.get_host()}):
        next_url = '/'
    if request.method == 'GET':
        return render(request, 'users/user_reauthenticate.html', {'next': next_url})

    auth.logout(request)
    return redirect(f'{reverse("user-login")}?next={quote(next_url)}')


# Set directly instead of @enforce_csrf_checks so the check does not depend on USE_ENFORCE_CSRF_CHECKS
user_reauthenticate._dont_enforce_csrf_checks = False


@login_required
def user_account(request, sub_path=None):
    """
    Handle user account view and profile updates.

    This view displays the user's profile information and allows them to update
    it. It requires the user to be authenticated and have an active organization
    or an organization_pk in the session.

    Args:
        request (HttpRequest): The request object.
        sub_path (str, optional): A sub-path parameter for potential URL routing.
            Defaults to None.

    Returns:
        HttpResponse: Renders the user account template with user profile form,
            or redirects to 'main' if no active organization is found,
            or redirects back to user-account after successful profile update.

    Notes:
        - Authentication is required (enforced by @login_required decorator)
        - Form validation happens on POST requests
    """
    user = request.user

    if user.active_organization is None and 'organization_pk' not in request.session:
        return redirect(reverse('main'))

    form = forms.UserProfileForm(instance=user)

    if request.method == 'POST':
        form = forms.UserProfileForm(request.POST, instance=user)
        if form.is_valid():
            form.save()
            return redirect(reverse('user-account'))

    return render(
        request,
        'users/user_account.html',
        {'settings': settings, 'user': user, 'user_profile_form': form},
    )
