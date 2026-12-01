---
title: Courses permissions and availability
short: Permissions and availability
type: guide
tier: enterprise
order: 0
order_enterprise: 397
meta_title: Courses permissions and availability
meta_description: Learn which permissions control access to Courses, their defaults, and how to turn on My Courses for annotators and reviewers.
section: "Train & Certify Annotators"
parent_enterprise: "courses"
---

!!! error Enterprise
    Courses are available in Label Studio Enterprise. For details, contact your HumanSignal representative.

Two organization permissions control access to Courses. Both are part of the **Courses** permission group on the organization's [Permissions](admin_permissions) page.

| Permission (UI label) | Can be granted to | Default | Description |
| --- | --- | --- | --- |
| **Manage Courses** | Owners, Administrators, Managers | Owner, Administrator, Manager (on) | Controls who can access the Courses section to list, create, duplicate, import, edit, delete, publish, and assign courses to projects. |
| **Access My Courses** | Owners, Administrators, Managers, Annotators, Reviewers | Off for every role | Controls who can open **My Courses**, the catalog of courses available to them from the **My Courses** page. It's off for every role until you turn it on. |

!!! note
    The Role Permissions page doesn't show an Owner column. Owners always keep **Manage Courses**, and Owners are included automatically whenever you save changes on the page. **Access My Courses** is off for every role, including Owners, until someone turns it on and saves.

## What each permission controls

**Manage Courses** gates the **Courses** section itself: the nav item, the course list, the course editor, the Settings/Projects/Results tabs, publishing, and assigning courses to projects from either side. Without it, a user can't open `/courses` at all. See [Create a course](courses_create) and [Require courses for a project](courses_assign).

**Access My Courses** only gates the standalone **My Courses** page, where annotators and reviewers can browse and start courses that allow standalone access without being assigned through a project. It does not affect:

- **Required courses.** A course that's required for a project (see [Require courses for a project](courses_assign)) is always available to the annotators and reviewers who must take it, whatever this setting is.
- **View Project Course(s).** The **View Project Course(s)** button in the project bottom bar is available independently of **Access My Courses**.

## Turn on Access My Courses

Only a user in the **Owner** role can change organization permissions.

1. As an Owner, go to **Organization > Security > Role Permissions**.
2. Find the **Courses** group.
3. Select the checkbox for **Access My Courses** next to each role that should see **My Courses**.

![Courses group on the Role Permissions page](/images/courses/role-permissions-courses.png)

For more on this page, including how restrictions apply to the API, see [Customize organization permissions](admin_permissions).
