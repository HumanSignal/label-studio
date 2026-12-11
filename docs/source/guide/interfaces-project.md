---
title: Create a project from an Interface
short: Interface projects
tier: enterprise
type: guide
order: 0
order_enterprise: 144
meta_title: Create projects from Interfaces
meta_description: "Create and update projects using Label Studio Interfaces"
section: "Interfaces"
---

Once you have created an Interface, you can create a project from it.

!!! note
    You can only use one Interface per project. However, you can customize the Interface and switch between versions in the project settings.


## Create a project from an Interface

* From the Interfaces list, click the overflow menu and select **Create Project**.
* From the Interface details page, select the **Projects** tab and click **Create Project**.

| Field | Description |
| --- | --- |
| **Workspace** | The workspace where the project will be created. You can only select workspaces for [shared Interfaces](interfaces#Interface-scope). |
| **Project Title** | The name of the project. |
| **Description** | A description of the project. |

## Use an Interface in an existing project

When you [create a project](setup_project#Create-a-project) from the **Projects** page, you choose its labeling setup afterward from **Settings > Labeling Interface**.

1. Under **Interfaces**, click **Browse Interfaces**.
2. Select an Interface. The list shows published Interfaces from the project's workspace and shared Interfaces. To build a new one, click **Create New Interface**. It opens in a new tab. When you have published it, refresh the list to select it.
3. If the project already has tasks, Label Studio checks them against the Interface's expected input. Tasks that don't match are listed with the reason. You can still attach the Interface after acknowledging the warning, but tasks that don't match may not display correctly. Label Studio doesn't change your task data.

Once you attach an Interface, the project can't be switched to a Classic XML configuration. You can still change the Interface's configuration and version.

!!! note
    Choosing an Interface requires the **Manage Interfaces** and **Author Interfaces** permissions.

## What each project inherits

The project owns its own copy of the Interface code, pinned to the version you selected. 

Note the following:

- **Later edits to the Interface don't retroactively change existing projects.** 

    A project keeps running its pinned version until someone explicitly changes versions. You can do this from the version selector under **Project > Settings > Labeling Interface**.
- **Configuration lives with the project.** 

    Any configurable options the Interface exposes (label names, colors, display text, which task data field holds the primary content, etc.) are stored per project. Editing one project's configuration does not affect any other project, even projects that share the same Interface and version.


## Configure the project's Interface

For projects created from Interfaces, you can adjust the UI from **Settings > Labeling Interface**. 

Adjustments you make from the project context will only affect the Interface for that project, and will not iterate the Interface version. 

If you want to iterate the Interface version, you can do so from the [Interface details page](interfaces-details). Click **Open Interface**. 

### Source Interface

From here you can see information about the Interface such as its name, creation date, and the version that you are using in the project. 

Use the drop-down to switch between versions.

### Interface configuration

From here you can configure labeling elements such as label names, colors, and display text.

![Screenshot](/images/interfaces/project-settings.png)
