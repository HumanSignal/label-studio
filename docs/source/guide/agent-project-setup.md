---
title: Agent-first project setup for Managers
short: Agent-first project setup for Managers
type: guide
tier: enterprise
order: 0
order_enterprise: 499
meta_title: Agent-first project setup for Managers
meta_description: Use a coding agent such as Claude Code, Cursor or Codex to build a Label Studio Enterprise workflow with the SDK, from an empty account to pre-labeling, review and quality reporting.
section: "Guides by role"
---

<style>
  .wrap-code pre code.hljs {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>

If you've set up a labeling project in Label Studio Enterprise, you know the routine. Pick a template, adjust the config, paste in label lists, wire up pre-labeling, and then do most of it again when the taxonomy changes. It works for a handful of projects. It gets painful at twenty.

!!! note
    This guide is written for users in the Manager role or higher. 

Coding agents change that. You describe what you want in plain English, and Claude Code, Cursor or Codex builds it through the Label Studio SDK. We think this will be the main way teams work with Label Studio going forward, and this guide shows how to get there from an empty account.

A few things get better when you work this way:

- Anyone on the team can drive it, because the instructions are sentences, not syntax.
- Interfaces and Prompts are versioned in Label Studio, so you can always see what was live and when.
- Every change the agent makes is a script you can read, rerun on the next project and roll back.

We'll walk through one example, a contract extraction workflow, from setup to a project that pre-labels documents, routes work to reviewers and reports on quality.

## Requirements

- **Label Studio Enterprise** and a **personal access token** for a Label Studio account that can create projects in your target workspace.
- **A coding agent:** Claude Code, Cursor or Codex.
- **A few sample contracts** as PDFs, saved in a `samples` folder in your working folder. To try the workflow before using your own, start with the fictional contracts in the [agent-first kit](https://github.com/HumanSignal/label-studio-agent-first-kit).
- **Your field list:** the fields to extract and the allowed answers for each, in a spreadsheet or document.

## Setup

This is a one-time setup and should take 15 minutes or less. 

### Installing the tools

#### Using an agent

Your coding agent can handle this for you. Make a new folder for this project, such as `contract-extraction` in your Documents folder, and open that folder in your coding agent. Everything in this guide lives there.

Then paste:

<div class="wrap-code">

```prompt
Check whether Python 3 and Node.js are installed on this computer. If either is missing, install it using the standard installer for my operating system. Then install the label-studio-sdk Python package and the Label Studio Interface skill for this agent (humansignal/create-interface-skill), and show me the version numbers.
```

</div>

**Check:** 

The agent should report version numbers for Python, Node.js and the SDK, and confirm the skill is installed. Installers may ask for your computer's password; type it yourself when prompted. On Windows, open a new terminal afterwards so the new tools are found. Restart the agent afterwards so it picks up the skill.

#### Install manually

You can also install these tools manually.

<details>
<summary>Install without an agent </summary>
<br>

1. Open a terminal. On a Mac, press Cmd+Space, type Terminal and press Return. On Windows, open the Start menu, type PowerShell and press Enter.
2. Check what you have: type `python3 --version` (on Windows, `python --version`) and `node --version`, pressing Return after each. If both print a version number, skip to step 5.
3. If you need Python, download it from [python.org/downloads](https://www.python.org/downloads/) and run the installer with the default settings. On Windows, tick **Add python.exe to PATH** first.
4. If you need Node.js, download the LTS version from [nodejs.org](https://nodejs.org/) and run the installer.
5. Open a new terminal and run `pip install label-studio-sdk` (on a Mac you may need `pip3`), then `npx skills add humansignal/create-interface-skill --skill create-interface-skill -g -a claude-code` (swap `claude-code` for `cursor` or `codex`). Restart your agent.

</details>

### Setting up the SDK and your agent

Connect your agent to Label Studio. First, create a [personal access token](https://docs.humansignal.com/guide/access_tokens.html) in Label Studio and keep that page open. Then paste:

<div class="wrap-code">

```prompt
Set up this folder to connect to Label Studio at https://app.humansignal.com. Create a .env file for my URL and access token, keep it out of git, and open it in a text editor so I can paste my token in myself. When I say it's saved, check the connection and tell me whether it worked.
```
</div>

 **Check:** 
 
 The agent should say it connected as you. Paste the token into the file yourself, never into the chat. *If you use your own Label Studio address (i.e., you have an on-prem deployment at a custom address), give the agent that one instead.*

Next, write down your house rules once. Save the following as `CLAUDE.md` (Claude Code) or `AGENTS.md` (Cursor, Codex) in the same folder, and the agent reads it at the start of every session.

<div class="wrap-code">

```plaintext
# Label Studio house rules
- Connect with LABEL_STUDIO_URL and LABEL_STUDIO_API_KEY from .env, and load them before running label-studio-sdk commands. If .env has no token yet, open it in an editor so I can add my URL and personal access token myself, then check the connection. Never print the token or ask for it in chat.
- Use the label-studio-sdk Python client and CLI. At the start of each session, run pip install --upgrade label-studio-sdk and tell me if the version changed. Before writing SDK code, check the current API at https://api.labelstud.io/llms.txt instead of relying on memory of older versions.
- Before anything that creates, changes or deletes data, show me the plan first (use --dry-run where the CLI has it).
- Save every script you write under scripts/ and keep created IDs in state.json, so reruns update instead of duplicating.
- Each project's labels live in its params.json. Change labels there and apply them to the project. Never copy label lists into prompts or scripts.
```

</div>

## Example: Contract extraction 

Say you're building a contract extraction workflow. Annotators read each agreement and record things like governing law, termination rights and liability caps, and a model pre-fills the answers. With Interfaces, you build one labeling Interface and set the labels per project, and everything else reads that one list.

![Diagram of one published Contract extraction Interface used by two projects, a pilot project and a supplier project. Each project has its own labels from its own params.json, and the labeling screen and Prompts read each project's labels.](/images/agent-workflow-1.png)

### 1. Write the labels as project params

Start by getting the labels out of spreadsheets and into one place. The fields here come from [CUAD](https://www.atticusprojectai.org/cuad), a public contract review dataset.

<div class="wrap-code">

```prompt
Create params.json from our field list spreadsheet, with one list of allowed labels for each choice field.
```

</div>

You'll get something like this:

```json
{
  "governingLaw": ["England and Wales", "New York", "Delaware", "California", "Other"],
  "terminationForConvenience": ["Yes", "No", "Not stated"],
  "capOnLiability": ["Yes", "No", "Not stated"],
  "nonCompete": ["Yes", "No", "Not stated"]
}
```

**Check:** 

Compare it against the spreadsheet once. From here on, this `params.json` file is where labels change. Date and free-text fields, like the expiration date and renewal term, don't need a list.

### 2. Build the labeling Interface

Next comes the labeling Interface. The `create-interface-skill` knows how Label Studio Interfaces are put together, so you can describe the Interface instead of building it:

<div class="wrap-code">

```prompt
Build a Label Studio Interface for extracting key terms from contracts. Show the contract on the left and a form on the right with the fields in params.json, plus the expiration date and renewal term. Let each project set its own labels, starting from the ones in params.json. Check that it works, then publish it to the Contracts workspace, creating the workspace if it doesn't exist yet.
```

</div>

The agent writes the Interface as a single file, `Screen.jsx`. It doesn't hard-code the label lists. Instead, each project supplies its own, so annotators and Prompts always work from the same list. Then it checks the Interface and publishes it. You'll see the agent run some operations:

```bash
label-studio-sdk interface validate .
label-studio-sdk interface sync Screen.jsx \
  --title "Contract extraction" \
  --workspace-title "Contracts" \
  --publish
```

Each time you publish again, Label Studio adds a new version of the same Interface instead of creating a new one. You'll try it on a real contract in step 3.

On Enterprise Cloud, [Create with Agent](interfaces-agent) can also build the Interface inside the app.

### 3. Create the project

With a published Interface, creating the project is one request:

<div class="wrap-code">

```prompt
Create a project called 'Contract extraction pilot' in the Contracts workspace using the published interface and the labels in params.json, import the PDFs in the samples folder, and store each contract's text alongside its PDF so Prompts can read it.
```

</div>

The agent creates the project on the published Interface version, using the labels from `params.json`. 

Then it uploads the sample PDFs as tasks so you can try the Interface out. It also pulls the text out of each PDF and saves it on the task. Documents synced from cloud storage in step 4 don't need this. 

If your contracts are scanned images rather than digital PDFs, there's no text to pull out, so they need OCR (optical character recognition) first. Run them through your organization's approved OCR tool before importing, or bring them in through cloud storage (step 4) so Prompts reads the PDF itself.

**Check:** 

Label one contract yourself before going further. If something on the screen is off, it's much easier to fix now than after pre-labeling has run.

### 4. Connect your document storage

Connecting storage needs cloud credentials, so it's often a job for your DevOps or IT team. They provide the bucket (Amazon S3, Google Cloud Storage or Azure Blob Storage), credentials that can list and read it, and a CORS rule that allows your Label Studio address. Without CORS, tasks sync but the PDFs don't load. 

Ask them to add these to your `.env` file, not in chat:

| Provider | Add to `.env` |
|---|---|
| Amazon S3 | `AWS_S3_BUCKET`, `AWS_S3_PREFIX` (optional), `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` |
| Google Cloud Storage | `GCS_BUCKET`, `GCS_PREFIX` (optional), `GOOGLE_APPLICATION_CREDENTIALS` (path to the service account JSON file) |
| Azure Blob Storage | `AZURE_CONTAINER`, `AZURE_PREFIX` (optional), `AZURE_STORAGE_ACCOUNT`, `AZURE_STORAGE_KEY` |

Then the agent can connect it:

<div class="wrap-code">

```prompt
Connect the Contract extraction pilot project to our contracts bucket using the storage details in .env. Add each PDF as its own task and skip anything that isn't a PDF. Check the connection first, then tell me how many new tasks arrived.
```

</div>

If you'd rather configure it by hand, the same settings are in the project's **Settings > Cloud Storage**, and the [cloud storage docs](storage) list the exact permissions for each provider.

### 5. Pre-label with Prompts

Prompts is where per-project labels pay off first. 

!!! note "Hand-off to an admin"

    An admin needs to add a model provider connection, such as Anthropic, OpenAI, Gemini or Azure OpenAI, in the organization settings once.

After that, paste:

<div class="wrap-code">

```prompt
Create a Prompt for the contract extraction project using our Anthropic connection. It should read each contract. The instructions should explain how to read each field. Don't repeat the label lists: Prompts takes each field's allowed labels from the project's params through the Interface's outputSchema. Run it on 10 sample tasks and show me the results.
```

</div>

The agent sets up the Prompt and runs it. Results land on the tasks as predictions, tagged with the version title, and the agent reports what the run cost.

**Check:** 

Open a few of those tasks. The form should already be filled in, and every value should be a label from `params.json`.

### 6. Set up the team and review

Now decide how work reaches people. 

!!! note "Hand-off to an admin"
    Everyone you add needs a Label Studio account in your organization first, so have an admin invite them from the Organization page if they don't have one.

Then name them in your request:

<div class="wrap-code">

```prompt
Add ana@acme.com, raj@acme.com, and tom@acme.com to the project as annotators. Use manual assignment and split the tasks evenly among them, one annotation per task, and send every annotated task to review. Reviewers (cecila@acme.com and jim@acme.com) must leave a comment when they reject. Publish the project so they can see it.
```

</div>

**Check:**

The project's annotation and review settings should show exactly what you asked for.

!!! info "Shortcut"
    To skip naming people and splitting tasks, ask your agent to set [automatic task distribution](project_settings_lse#distribute-tasks) instead.

### 7. Measure quality

Pre-labeling only helps if the Prompt is right and annotators trust it for the right reasons. One request covers both:

<div class="wrap-code">

```prompt
Mark the annotations reviewers accepted as ground truth, then evaluate the current Prompt version against them and show me the overall accuracy and the tasks it got wrong. After that, write a weekly report of how often annotators corrected the Prompt's answer, field by field.
```

</div>

For the weekly report, the agent writes a script that compares each submitted annotation with the prediction it started from.

**Check:** 

The two numbers answer different questions. Accuracy tells you whether the Prompt is right; the correction rate tells you whether annotators are checking it. Few corrections on a field with low accuracy means annotators are trusting the Prompt too much. High accuracy with few corrections is where pre-labeling saves the most time.

### 8. Export and report

To measure throughput, data quality, and annotator performance, open the project's [Dashboard](dashboards) in Label Studio. To follow several projects at once, use the [Projects overview](dashboard_overview) under Analytics. 

Your agent can help you get results out for use in downstream applications and for custom reports you share outside Label Studio:

<div class="wrap-code">

```prompt
Export all accepted annotations as JSON to exports/. Then write a one-page weekly summary of throughput and review activity across all our contract projects.
```

</div>

You'll see the agent run some operations to produce the export and run stats.

**Check:** 

The export's task count should match the number of accepted tasks.

### 9. Change the taxonomy

Taxonomy changes typically happen in two ways. New *labels* are the common case, and they only touch `params.json`:

<div class="wrap-code">

```prompt
Add Ontario and Singapore to governing law and apply it to the Contract extraction pilot project.
```

</div>

Adding labels is always safe. Removing or renaming a label that's already in use takes an extra step, and the agent will help you resolve it: keep the label, or update the existing annotations first. Admins can also see and edit labels on the project's Labeling settings page.

The other way is if a new *field* changes the Interface. Ask the agent to create a new version:

<div class="wrap-code">

```prompt
Add an Audit Rights field with labels 'Yes', 'No', 'Not stated'. Publish a new version of the Interface, move the project to it, and update the Prompt to cover it. Show me the differences first.
```

</div>

**Check:** 

For either type of change:

- Open the Prompt to compare versions side by side. Each version's accuracy is scored against the ground truth tasks, and every task shows the Prompt's answer next to the accepted one.
- To see which model agrees best with your reviewers, run the same instructions on a different model.
- If you added a field, have reviewers fill it in on the ground truth tasks first. Editing those annotations sends them back to review, so reviewers need to accept them again. Until they do, the new version is scored against answers that don't include the new field.

## Make it repeatable

Once you've been through this once, the folder you built is the workflow. You can use it as a starter for future Label Studio projects, or pass it along to your technical teams to be source controlled and used in a managed project provisioning workflow.

For the next team or contract type, reuse the same published Interface with its own labels. You only need a new Interface for a new kind of data. 

Tell the agent something like:

<div class="wrap-code">

```prompt
Create a project for supplier agreements from the published Contract extraction Interface, using our supplier field list spreadsheet.
```

</div>

## Appendix: Screenshots

These screenshots come from a run of this guide with fictional sample contracts. The sample contracts, reference scripts and other files are in the [Label Studio agent-first kit](https://github.com/HumanSignal/label-studio-agent-first-kit) on GitHub.

### The Interface, pre-filled (steps 2 and 5)

The contract on the left and the key-terms form on the right, already filled in by the Prompt. Annotators check the answers instead of typing them.

![Labeling screen with a software license agreement on the left and the key terms form on the right. The Prompt has pre-filled governing law, termination for convenience, cap on liability, non-compete, audit rights, expiration date and renewal term.](/images/agent-workflow-2.png)

### Labels set per project (steps 1, 3 and 9)

The project's Labeling settings show the published Interface version and each field's labels. Adding a jurisdiction is a settings change, not a code change.

![Project Labeling Interface settings showing version 2 of the Contract extraction Interface and each field's label list, with Ontario and Singapore added to governing law.](/images/agent-workflow-3.png)

### Work routed to the team (steps 6 and 8)

Contracts split across three annotators, with review states and per-field agreement in the Data Manager.

![Data Manager for the Contract extraction pilot project, listing each contract's task state, annotator and agreement score for each field.](/images/agent-workflow-4.png)

### A reviewer's rejection (step 6)

Reviewers have to say why they reject, so the fix is quick.

![Labeling screen for a consulting agreement with a reviewer comment asking the annotator to change governing law to Delaware, next to the Reject and Accept buttons.](/images/agent-workflow-5.png)

### The Prompt scored against ground truth (step 7)

Overall accuracy, the run's cost, and a score for every task, with the accepted answer next to the Prompt's.

![Prompt evaluation results showing 95.84% overall accuracy, the inference cost, and a score for each task, with the Prompt's answers next to the ground truth answers.](/images/agent-workflow-6.png)

### Prompt versions compared (step 9)

Every Prompt version keeps its accuracy score, so a new version has to earn its place.

![Prompt version list comparing v2-audit-rights at 96% accuracy with v1 at 83%.](/images/agent-workflow-7.png)
