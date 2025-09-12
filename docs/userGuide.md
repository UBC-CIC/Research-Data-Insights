# Research Data Insights - User Guide

\*\*Please ensure the application is deployed first. See the d## Researcher View

Researchers are the primary creators and managers of research agendas. They have all member capabilities plus advanced configuration options for AI models, collaborator management, and research project oversight.

### Researcher Dashboard

The researcher dashboard displays all active and recent research agendas:oyment guide:\*\*

- [Deployment Guide](./deploymentGuide.md)

This comprehensive user guide will help you navigate all available functions based on your role in the system.

## Table of Contents

| Role                                 | Description                                                         | Key Features                                                     |
| ------------------------------------ | ------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [Administrator](#administrator-view) | System administrators who manage researchers and global AI settings | User management, AI configuration, system oversight              |
| [Researcher](#researcher-view)       | Research team leaders who create and manage research agendas        | Agenda creation, collaborator management, AI model configuration |
| [Member](#member-view)               | Collaborators who participate in research projects                  | Document upload, response submission, AI chat assistant          |

## Getting Started

### Account Creation & Verification

All users begin by creating an account through the registration page:

![Create Account](./media/create-account.png)

1. **Sign Up**: Fill in your personal information (name, email, password)
2. **Email Verification**: Check your email for a confirmation code
3. **Account Activation**: Submit the verification code after signing-up
4. **Role Assignment**: Your role is a member by default. The researcher role can be assigned by an administrator

### User Roles & Permissions

The system supports three distinct user roles with different access levels:

- **Members**: Can participate in research agendas, upload documents, submit responses, and interact with AI
- **Researchers**: Have all member privileges plus the ability to create agendas, manage collaborators, and configure AI settings
- **Administrators**: Can manage researchers, configure global AI settings, and oversee system-wide operations

---

## Administrator View

Administrators have the highest level of access and are responsible for managing the overall system, including user roles and global AI configurations.

### Becoming an Administrator

To become an administrator, your user group must be changed through the AWS Cognito Console:

1. **Access Cognito Console**: Navigate to the user pool of the project
2. **Find Your User**: Go to "Users" in the left navigation and locate your email
   ![Users List](./media/users.png)

3. **Add to Admin Group**:

   - Click your email address
   - Scroll to "Group memberships" section
   - Select "Add user to group"
   - Choose the "admin" group from available options
     ![Add User Group](./media/add-user-group.png)
     ![Select Admin Group](./media/select-admin.png)

4. **Verify Admin Access**: Confirm the user has been added by checking "group attributes"
   ![Admin Added](./media/admin-added.png)

### Administrator Dashboard

Upon logging in, administrators access a comprehensive dashboard for researcher management:

![Admin Home Page](./media/admin-home-page.png)

#### Key Features:

**1. Researcher Management**

- View all researchers in the system
- See researcher details (name, email, status)
- Add new researchers to the platform
- Remove researcher privileges

**2. Adding New Researchers**
Click the "ADD RESEARCHER" button to promote existing users to researcher status:

![Add Researcher](./media/admin-add-researcher.png)

- Enter the email address of an existing user
- System validates the user exists before promotion
- Researchers gain access to advanced features immediately

**3. AI Settings Management**
Navigate to the AI Settings page to configure global system parameters:

![Admin Message Limit](./media/admin-message-limit.png)

- **Daily Message Limits**: Set how many AI interactions each user can have per day
- **Global AI Configuration**: Manage system-wide AI model settings
- **Usage Monitoring**: Track system usage across all users

### Administrator Responsibilities

- **User Role Management**: Promote members to researchers as needed
- **System Configuration**: Set global AI parameters and usage limits
- **Quality Assurance**: Monitor system usage and ensure proper functionality
- **Security Oversight**: Manage user access and system security

---

## Researcher Specific View

Upon logging in as a researcher, you’re greeted with a homepage that displays all of your recent agendas. To summarize, researchers have all the same functionality as members and more to dictate allowing them to make more AI-specific changes in order to dictate how the LLM performs during in RAG and scoring. To Avoid repitition in this user guide, this section will only go over the researcher-specific functionality.
![Researcher Home Page](./media/researcher-home-page.png)

#### Key Dashboard Features:

- **Agenda Overview**: View all your research projects at a glance
- **Quick Stats**: See response counts, document numbers, and activity status
- **Project Navigation**: Click any agenda to dive into detailed management
- **Create New Projects**: Start fresh research agendas with the "New Agenda" button

### Creating Research Agendas

Start new research projects by clicking "New Agenda":

![Researcher New Agenda](./media/researcher-new-agenda.png)

#### Agenda Creation Process:

**1. Basic Information**

- **Title**: Clear, descriptive name for your research project
- **Description**: Overview of research objectives and scope

**2. Scoring Configuration**

- **Metric Name**: Define what you're measuring (e.g., "User Satisfaction", "Content Quality")
- **Metric Description**: Detailed explanation of scoring criteria for AI models. For best scoring results, include a **Scoring Scale** and set numerical ranges and their meanings

**3. Initial Setup**

- **Context Documents**: Upload foundational materials for AI reference
- **Research Observation Data**: Upload research observations to be scored using the pre-defined metric and as context for the LLM.

### Researcher Navigation Tabs

Researchers have access to six main functional areas:

#### 1. Collaborators Tab

Manage team members and their access to your research agenda:

![Add Collaborators](./media/researcher-add-collaborators.png)

- **Add Members**: Invite users by email to join your research project
- **Access Control**: Manage who can view, edit, or contribute to different sections

#### 2. Responses Tab

Monitor and analyze submitted research data (detailed in Member View section)

#### 3. Context Documents Tab

Manage foundational materials for AI processing (detailed in Member View section)

#### 4. Prompt Settings Tab

Configure AI behavior and responses:

![RAG Prompt](./media/researcher-rag-prompt.png)
![Scoring Prompt](./media/researcher-scoring-prompt.png)

**RAG (Retrieval-Augmented Generation) Prompt:**

- **Purpose**: Define the AI assistant's role and behavior in chat interactions
- **Configuration**: Set conversational tone, expertise level, and response style
- **Default Settings**: Researchers can set organization-wide default prompts
- **Member Visibility**: Allow collaborators to see and understand current prompt settings

**Scoring Prompt:**

- **Purpose**: Guide AI models in evaluating and scoring submitted responses
- **Examples**: Provide concrete examples for each scoring level (e.g., 1-5 star criteria)
- **Context**: Include domain-specific knowledge for accurate assessments
- **Consistency**: Ensure uniform evaluation standards across all responses

#### 5. AI Settings Tab

Advanced configuration for AI model behavior:

![Researcher AI Settings](./media/researcher-ai-settings.png)

**Model Selection:**

- **Multiple Models**: Choose from various AI models for different tasks
- **Ensemble Scoring**: Use multiple models simultaneously for more robust evaluations

**Aggregation Methods:**

- **Mean**: Average scores from multiple AI models
- **Median**: Use middle value to reduce outlier impact
- **Majority**: Use most common score when models disagree

**Hyperparameter Tuning:**

- **Temperature**: Control randomness and creativity in AI responses
- **Top-P**: Adjust the diversity of word choices in generated text
- **Top-K**: Lower values (1-10) make output more focused and deterministic, while higher values (50-500) allow for more diverse responses

#### 6. Insights Generator Tab

AI-powered chat interface for research analysis (detailed in Member View section)

### Advanced Researcher Features

**Default Configuration Management:**

- Set organization-wide defaults for prompts and AI settings
- Provide templates and starting points for new collaborators
- Ensure consistency across multiple research projects

## Member View

Members are research collaborators who contribute data, interact with AI assistants, and participate in research projects created by researchers. They have access to core research functionality while researchers maintain administrative control.

### Member Dashboard

Members see the same agenda overview as researchers, displaying all research projects they have access to. The key difference is that members navigate directly to the "Responses" tab when entering an agenda.

### Member Navigation Tabs

Members have access to four main functional areas:

#### 1. Responses Tab

The primary workspace for data contribution and analysis:

![Add Responses](./media/member-add-responses.png)

**Response Management:**

- **Upload Responses**: Submit research data, observations, or survey responses
- **Bulk Import**: Upload multiple responses simultaneously via file upload
- **Response Formats**: Support for text, documents, and structured data

**AI Scoring & Analysis:**
![Responses Scored](./media/member-responses-scored.png)

- **Automated Scoring**: AI models evaluate responses based on researcher-defined criteria
- **Multiple Metrics**: Track various aspects of response quality simultaneously

#### 2. Context Documents Tab

Manage supporting materials and reference documents:

![Context Document Upload](./media/member-context-doc-upload.png)

**Document Management:**

- **Upload Materials**: Add PDFs, Word documents, MP3s, and other reference files

![View Context Document](./media/member-context-document.png)

**Document Features:**

- **Preview Mode**: View document contents without downloading
- **AI Integration**: Documents are automatically processed for AI chat context

#### 3. Prompt Settings Tab

Configure AI assistant behavior (with researcher oversight):

![RAG Prompt](./media/member-rag-prompt.png)
![Scoring Prompt](./media/member-scoring-prompt.png)

**RAG Prompt Configuration:**

- **Personal Customization**: Adjust AI assistant tone and focus for your workflow
- **Researcher Defaults**: View and build upon researcher-established baselines
- **Context Awareness**: Integrate project-specific knowledge into AI interactions
- **Best Practices**: Access templates and examples for effective prompt writing

**Scoring Prompt Guidance:**

- **Understanding Criteria**: Include detailed explanations of how responses are evaluated
- **Example Responses**: Include sample answers for different score levels

#### 4. Insights Generator Tab

AI-powered research assistant and analysis tool:

![Chat Assistant](./media/member-chat-assistant.png)

**Interactive Chat Features:**

- **Research Questions**: Ask the AI about project topics, methodologies, and findings
- **Data Analysis**: Get help interpreting results and identifying patterns
- **Writing Assistance**: Improve response quality and clarity with AI suggestions
- **Contextual Responses**: AI draws from uploaded documents and project materials

**Advanced Chat Management:**

<p>
   <img src="./media/member-chat-sessions.png" alt="Chat Sessions" width="48%" style="display:inline-block; margin-right:2%;" />
   <img src="./media/member-chat-settings.png" alt="Chat Settings" width="48%" style="display:inline-block;" />
</p>

**Chat Sessions:**

- **Session History**: Access previous conversations and maintain context
- **Topic Organization**: Group conversations by research themes
- **Collaboration Sharing**: Share insights with team members
- **Export Options**: Save important conversations for reference

**Chat Settings:**

- **Model Selection**: Choose from available AI models (researcher-approved)
- **Response Style**: Adjust formality, detail level, and focus areas
- **Document Sources**: Select which context documents to include in responses
- **Privacy Controls**: Manage personal data and conversation visibility

### Member Workflow Best Practices

#### Getting Started:

1. **Review Context**: Start by exploring uploaded context documents
2. **Understand Scoring**: Read through scoring prompts and criteria
3. **Practice with AI**: Use the chat assistant to clarify requirements
4. **Submit Responses**: Begin contributing data following project guidelines

#### Maximizing AI Assistance:

- **Ask Specific Questions**: Get better results with detailed, focused queries
- **Reference Documents**: Mention specific materials when seeking context
- **Iterate and Refine**: Use AI feedback to improve response quality
- **Collaborate Effectively**: Share useful AI interactions with team members

#### Quality Assurance:

- **Review Scores**: Understand AI evaluations and learn from feedback
- **Seek Clarification**: Use chat assistant to understand scoring rationale
- **Continuous Improvement**: Apply insights to enhance future submissions
- **Peer Learning**: Discuss strategies with other team members

---

## System Navigation & Tips

### Common Workflows

**For New Members:**

1. Wait for researcher invitation to join a project
2. Review context documents and scoring criteria
3. Practice using the AI chat assistant
4. Submit initial responses for feedback
5. Iterate based on AI scoring and researcher guidance

**For New Researchers:**

1. Get promoted to researcher role by administrator
2. Create your first research agenda with clear objectives
3. Upload context documents and define scoring metrics
4. Invite team members as collaborators
5. Configure AI settings for optimal evaluation

**For Administrators:**

1. Monitor system usage and user activity
2. Promote qualified users to researcher status
3. Adjust global AI settings and usage limits
4. Provide technical support and system oversight

### Key Features Summary

| Feature               | Members | Researchers | Administrators |
| --------------------- | ------- | ----------- | -------------- |
| View Agendas          | ✓       | ✓           | ✓              |
| Submit Responses      | ✓       | ✓           | ✓              |
| Upload Documents      | ✓       | ✓           | ✓              |
| Use AI Chat           | ✓       | ✓           | ✓              |
| Create Agendas        | ✗       | ✓           | ✓              |
| Manage Collaborators  | ✗       | ✓           | ✓              |
| Configure AI Settings | ✗       | ✓           | ✓              |
| Promote Users         | ✗       | ✗           | ✓              |
| Global Settings       | ✗       | ✗           | ✓              |

### Performance Optimization

**For Best AI Results:**

- Upload relevant, high-quality context documents
- Write clear, specific prompts
- Provide detailed scoring criteria with examples
- Use multiple AI models for ensemble scoring
- Regularly review and refine AI configurations

**For System Performance:**

- Keep file uploads under recommended size limits
- Use appropriate file formats (PDF, DOCX, MP3, CSV, TXT)
- Organize documents with descriptive names
- Regular cleanup of old chat sessions
- Monitor daily usage limits

**Technical Support:**

- Reference the [modification guide](./modificationGuide.md) for advanced configurations
- Contact your system administrator for account issues
- Reach out to agenda researchers for project-specific questions
- Use the AI chat assistant for guidance on research methods

---
