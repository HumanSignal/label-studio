---
title: Act as a different role
short: Act as role
tier: enterprise
type: guide
order: 0
order_enterprise: 381
meta_title: Act as a different role in Label Studio Enterprise
meta_description: Switch to a lower role to see exactly what that role sees, then switch back, without changing anyone's actual role.
section: "Manage Your Organization"
date: 2026-12-02 10:00:00
---

Acting as a different role lets you use Label Studio Enterprise the way a lower role does, so you can check what Administrators, Managers, Reviewers, or Annotators see and can do.

Your role, seat type, and memberships don't change. Because your memberships stay the same, Owners and Administrators who haven't been added to a workspace or project might not see it while acting as a Manager, Reviewer, or Annotator. See [Acting does not change your membership](#Acting-does-not-change-your-membership).

<video src="/images/admin/act-as-role/act-as-switch.mp4" controls="controls" style="max-width: 800px;" class="gif-border" />

## Who can act as which role

You can only act as a role that is lower than your own.

| Your role | You can act as |
| --------- | -------------- |
| **Owner** | Administrator, Manager, Reviewer, Annotator |
| **Administrator** | Manager, Reviewer, Annotator |
| **Manager** | Reviewer, Annotator |
| **Reviewer**, **Annotator** | None. There is no lower role to act as. |

* Acting applies to what you do in the browser. Requests that you make with an API token or access token always use your real role.

## Acting does not change your membership

Acting changes how Label Studio treats you, not your workspace or project memberships.

Owners and Administrators can see all workspaces and projects without being added as members. Managers, Reviewers, and Annotators can't. They only see the workspaces and projects they are members of, and Reviewers and Annotators only see published projects. For more information, see [User roles and permissions](admin_roles).

When you act as a Manager, Reviewer, or Annotator, workspaces and projects that you aren't a member of are hidden, even though you can see them as an Owner or Administrator. If a project you just set up seems to be missing, switch back, add yourself as a member of the workspace or project, and act as that role again. To check what a specific person sees, act as their role and be a member of the same workspaces and projects.

!!! note
    Acting as an Administrator still shows all workspaces and projects, because the Administrator role doesn't require membership.

## Switch to another role

1. Click your avatar in the upper right and select **Act as Role**.

    If you don't see **Act as Role**, you can't act as another role (see [Who can act as which role](#Who-can-act-as-which-role)).

    ![Screenshot of the avatar menu with the Act as Role options](/images/admin/act-as-role/act-as-menu.png)

2. Select the role you want to act as.

3. In the confirmation dialog, click **Act as** *Role* (for example, **Act as Annotator**).

    ![Screenshot of the confirmation dialog before switching roles](/images/admin/act-as-role/act-as-confirm.png)

Label Studio reloads and you are using it as that role. To move to a different role, select it from the same menu.

### What changes while you act as a role

* **Navigation, projects, and tasks.** You see the navigation, projects, and tasks of the role you chose, limited to your memberships. Acting never gives you more access than your real role has, and project-level role assignments you hold don't apply.
* **A ribbon and a colored frame.** A ribbon across the top reads "You're acting as *Role*. Your role is *Your role*." and includes a **Switch Back** button. The color of the frame around the page is specific to the role.

    ![Screenshot of the ribbon shown while acting as another role](/images/admin/act-as-role/act-as-banner.png)

* **A notice if the page isn't available.** If the role can't open the page you were on, Label Studio takes you to a page it can open and shows a message with a button to switch back.
* **Other people.** Other members still see you as your real role.

## Switch back to your own role

Use either option:

* Click **Switch Back** in the ribbon at the top of the page.
* Click your avatar, select **Act as Role**, and select **Switch back to** your own role at the top of the menu (for example, **Switch back to Owner**).

![Screenshot of the Switch back option in the Act as Role menu](/images/admin/act-as-role/act-as-return.png)

Label Studio confirms with "Switched back to *Your role* successfully." Acting stays in effect until you switch back, even if you sign out and sign back in.

## Annotation history for work done while acting

Work that you submit while acting is recorded in the annotation history under your name. An entry made while acting shows a small arrows badge on the user's avatar, in the color of the role that was used. Point to the avatar to see "*User name* acting as *Role*". Entries made as your own role have no badge.

![Screenshot of annotation history with an entry made while acting as another role](/images/admin/act-as-role/act-as-history.png)

## Control who can act as a different role

Owners can choose which roles are allowed to act as a lower role.

1. As an Owner, go to **Organization > Security > Role Permissions**.
2. In the **Member Management** group, find **Act as a lower role**.
3. Select or clear the checkbox for **Administrator** and **Manager**. By default, it is turned on for Owners, Administrators, and Managers, and Owners can always act as a lower role.

    ![Screenshot of the Act as a lower role row on the Permissions page](/images/admin/act-as-role/act-as-permissions.png)

This setting also applies to the API. If you clear it for a role, members of that role can no longer start acting as another role, and members who are currently acting return to their own role. Acting also ends if your role changes or you are removed from the organization.

For more information about this page, see [Customize organization permissions](admin_permissions).
