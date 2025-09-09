# User Guide

**Please ensure the application is deployed, instructions in the deployment guide here:**

- [Deployment Guide](./deploymentGuide.md)

Once you have deployed the solution, the following user guide will help you navigate the functions available.

| Index                                     | Description                                                                                                 |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [Administrator View](#administrator-view) | The administrator can register researchers, and handle the overall AI settings.                             |
| [Researcher View](#researcher-view)       | The researcher can start an agenda, add collaborators, context documents, and response groups.              |
| [Member View](#member-view)               | The student can start a case, interact with AI Assistant, create summaries and transcribe audio interviews. |

All users start by filling their information at the sign up page.  
![Create Account](./media/create-account.png)

You then get a confirmation email to verify your email and are registered as a user.

---

## Administrator View

Once you have an account, to become an administrator, you need to change your user group with Cognito through the AWS Console:

1. Navigate to the user pool of the project, then to "Users" on the left navigation bar and find your email:
   ![Users List](./media/users.png)

2. Click your email, scroll down to "Group memberships" and select "Add user to group".  
   Select the "admin" group from available options.
   ![Add User Group](./media/add-user-group.png)
   ![Select Admin Group](./media/select-admin.png)

3. Confirm that the user has been added to the admin group by checking the "group attributes" of the user:
   ![Admin Added](./media/admin-added.png)

Upon logging in as an administrator, you see the following home page:
![Admin Home Page](./media/admin-home-page.png)

Clicking the "ADD RESEARCHER" button opens a pop-up where the administrator can enter the email address of a user with an account to add them as an instructor.  
![Add Researcher](./media/admin-add-researcher.png)

In the "AI Settings" page, the administrator can set a daily message limit for each user which will alter how many times a user can send messages to the AI Assistant:
![Admin Message Limit](./media/admin-message-limit.png)

---

## Researcher Specific View

Upon logging in as a researcher, you’re greeted with a homepage that displays all of your recent agendas. To summarize, researchers have all the same functionality as members and more to dictate allowing them to make more AI-specific changes in order to dictate how the LLM performs during in RAG and scoring. To Avoid repitition in this user guide, this section will only go over the researcher-specific functionality.
![Researcher Home Page](./media/researcher-home-page.png)

The researcher can start a new agenda by clicking on the "New Agenda" button.
![Researcher New Agenda](./media/researcher-new-agenda.png)

From here, the researcher can input all information related to the agenda including the Title, the metric name and description (which outlines how the LLM will score responses), the context documents to give the LLM more information about the scoring and for general chat context, and the response groups uploaded for scoring.

Once submitted, the researcher can interact to get more insights from the LLM.

On the "Collaborators" tab, the researcher can add members to the research agenda as collaborators.
![Add Collaborators](./media/researcher-add-collaborators.png)

Researcher's and members are both able to set prompts, however researcher's are able to set default prompts by checking the "Set Default Prompt" checkbox, also allowing members to see their current prompt. The RAG prompt is defined to tell the LLM model it's role and how it should be interacting in the chat assistant. The Scoring prompt is a place where users can add more guiding definition for the LLM(s) that are used for scoring responses. The scoring prompt is where you would define examples for the scoring metric (ex. From a 1-5 star rating system what does a 1/2/3/4/5 review/response look like)
![RAG Prompt](./media/researcher-rag-prompt.png)
![Scoring Prompt](./media/researcher-scoring-prompt.png)

Researcher's are also able to set the AI Settings for sentiment based LLM scoring for responses. They're able to choose multiple models to use for scoring and different aggregation methods such as Mean, Median, and Majority to combine individual LLM scores for responses. Researcher's can also tune the hyperparameters used for scoring to get more desired scoring outcomes, however, the availability of these hyperparameters depends on the model that is used for scoring. For example, Llama models only allow you to invoke with different temperatures and top-p, yet mistral models let you use all 3 of the available hyperparameter options.
![Researcher AI Settings](./media/researcher-ai-settings.png)

## Member View

The member view is similar to the researcher view, however, members do not have access to the "Collaborators" and "AI Settings" tabs. Members can still interact with the AI Assistant, edit the LLM Prompts, upload context documents, and upload response groups for scoring.

### Member Features & Screenshots

**Add Responses:**
Members can upload their responses for scoring.
![Add Responses](./media/member-add-responses.png)

**Responses Scored:**
Members can see the scores assigned to their responses by the LLM.
![Responses Scored](./media/member-responses-scored.png)

**Context Document Upload:**
Members can upload context documents to provide more information for the LLM.
![Context Document Upload](./media/member-context-doc-upload.png)

**View Context Document:**
Members can view uploaded context documents.
![View Context Document](./media/member-context-document.png)

**RAG Prompt:**
Members can set the Retrieval-Augmented Generation (RAG) prompt for the AI Assistant.
![RAG Prompt](./media/member-rag-prompt.png)

**Scoring Prompt:**
Members can set the scoring prompt to guide the LLM in evaluating responses.
![Scoring Prompt](./media/member-scoring-prompt.png)

**Chat Assistant:**
Members interact with the AI Assistant in a chat interface.
![Chat Assistant](./media/member-chat-assistant.png)

**Chat Sessions & Chat Settings:**
Members can view and manage their previous chat sessions, and configure chat settings for their AI interactions.

<p>
   <img src="./media/member-chat-sessions.png" alt="Chat Sessions" width="48%" style="display:inline-block; margin-right:2%;" />
   <img src="./media/member-chat-settings.png" alt="Chat Settings" width="48%" style="display:inline-block;" />
</p>
`
## Troubleshooting & Support

If you encounter any issues, please refer to the [modification guide](./modificationGuide.md) or contact your administrator.

---
