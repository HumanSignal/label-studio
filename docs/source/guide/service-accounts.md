---
title: Service accounts
short: Service accounts
tier: enterprise
type: guide
hide_menu: false
order: 0
order_enterprise: 363
meta_title: Service accounts
meta_description: Overview of service accounts in Label Studio Enterprise
section: "Manage Your Organization"
parent_enterprise: "admin_settings"
date: 2025-02-18 12:03:59
---

Service accounts are allowed API access to Label Studio, but they cannot login or interact with the platform via the UI. They are used solely for programmatic access via the [Label Studio API](https://api.labelstud.io/api-reference/introduction/getting-started).


!!! note
    Each organization is allowed 1 service account by default. This initial service account is not counted against your license seat count.

    If you need to add more, you can request additional service accounts.

    For on-prem deployments, the limit applies to the whole deployment and not to each organization.

## Create a service account

To add a service account, go to **Organization > Settings > Service Accounts**.

Click **Create Service Account** and complete the following fields:

| Field | Description |
|---|---|
| **Name** | The name of the service account. This cannot be changed once the service account is created. |
| **Organization role** | The role determines the level of programmatic access the service account has within the organization. For more information, see [User roles and permissions](admin_roles). <br><br>**Note:** You can later upgrade or downgrade the service account's role as needed. <br><br>**Tip:** Give the service account the lowest role it needs. Avoid the Administrator role unless the integration manages members or organization settings. |
| **Workspaces and projects** | For a service account with a role of Annotator, Reviewer, or Manager, assign it to one or more workspaces and/or projects. <br><br>**Note:** You can later change the workspaces/projects by assigning or removing the service account the same way you would with a standard user. Service accounts will appear in the user list when managing project and workspace members. |

When you create the service account, you are provided an API token to use with it. You will have one chance to copy the token, so be sure to copy it to a secure location. 

Once created, the service account will have full API access and capabilities within their role and project's scope.

## Update and manage service accounts

Click the overflow menu next to the service account to view the following actions:

| Action | Description |
|---|---|
| **View Member Performance** | See the [member performance dashboard](dashboard_annotator) for the service account. |
| **View Activity Log** | See the [activity logs](admin_logs) for the service account. |
| **Reset Token** | Revoke and reset the service account's API token. |
| **Delete** | Delete the service account. |

## Create a service account with the API

Owners and Administrators can also create service accounts with the [Label Studio API](https://api.labelstud.io/api-reference/api-reference/organizations/service-accounts/create). A service account cannot create other service accounts or reset service account tokens, even with the Administrator role.

Send a `POST` request to `/api/organizations/<organization-id>/service-accounts/`, authenticated with your own [access token](access_tokens):

```bash
curl -X POST <your-label-studio-url>/api/organizations/<organization-id>/service-accounts/ \
-H "Authorization: Bearer <your-access-token>" \
-H "Content-Type: application/json" \
-d '{"name": "ml-pipeline", "role": "MA", "workspace_ids": [12], "project_ids": [345]}'
```

| Parameter | Description |
|---|---|
| `name` | Required. The name of the service account. |
| `role` | Required. The organization role: `AD` (Administrator), `MA` (Manager), `RE` (Reviewer), or `AN` (Annotator). You can only assign roles that you are allowed to assign to other members. |
| `workspace_ids` | Optional. The IDs of the workspaces to add the service account to. |
| `project_ids` | Optional. The IDs of the projects to add the service account to. |

!!! note
    Workspace and project IDs that do not exist in your organization are ignored, and the service account is still created. A service account with a role of Annotator, Reviewer, or Manager only has access to the workspaces and projects it is a member of. You can add it to more at any time, the same way you would with a standard user.

The response includes two tokens:

```json
{
    "id": 1234,
    "name": "ml-pipeline",
    "email": "ml-pipeline-1a2b3c4d@serviceaccount.invalid",
    "role": "MA",
    "user_type": "service",
    "token": "<personal-access-token>",
    "expires_at": "2027-06-01T12:00:00+00:00",
    "access_token": "<access-token>",
    "access_token_expires_at": "2026-06-01T12:05:00+00:00"
}
```

| Token | Description |
|---|---|
| `token` | The personal access token for the service account. It is only returned in this response, so be sure to copy it to a secure location. |
| `access_token` | A short-lived access token that you can use right away in the `Authorization: Bearer` header. When it expires, use the personal access token to get a new one. See [Personal access tokens](access_tokens#Personal-access-tokens). |

If you have reached your service account limit, the request returns a `403` error.

## Manage service accounts with the API

| Action | Request |
|---|---|
| **List service accounts** | `GET /api/organizations/<organization-id>/memberships?user_type=service&is_deleted=false` <br><br>Without `is_deleted=false`, the list also includes deleted service accounts. <br><br>See [Get organization members](https://api.labelstud.io/api-reference/api-reference/organizations/members/list). |
| **Reset token** | `POST /api/organizations/<organization-id>/service-accounts/<service-account-id>/token/reset/` <br><br>Revokes the service account's tokens and returns a new personal access token and access token. An access token issued before the reset can continue to work until it expires (around 5 minutes). <br><br>Only Owners and Administrators can reset a token. To rotate its own token, a service account can use [Rotate token](https://api.labelstud.io/api-reference/api-reference/tokens/rotate). <br><br>Every reset is recorded in the [activity logs](admin_logs), including who reset the token. <br><br>See [Reset service account token](https://api.labelstud.io/api-reference/api-reference/organizations/service-accounts/reset-token). |
| **Delete** | `DELETE /api/organizations/<organization-id>/memberships/<service-account-id>/` <br><br>Removes the service account from the organization and revokes its tokens. <br><br>See [Soft delete an organization member](https://api.labelstud.io/api-reference/api-reference/organizations/members/delete). |

The `<service-account-id>` is the `id` returned when you created the service account. It is also the `user` ID in the list of organization members.
