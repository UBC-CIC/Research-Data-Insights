# Text Generation Prompts

This folder contains prompt templates used by the text generation Lambda function.

## Available Prompts

### `default_system.txt`
Default system prompt used when no custom prompt is configured for a research agenda. Provides instructions for handling context documents vs. observation documents.

### `session_name_generation.txt`
Template for generating chat session names based on the first exchange between user and AI.

**Variables:**
- `{human_msg}` - First user message (truncated to 100 chars)
- `{ai_msg}` - First AI response (truncated to 100 chars)

## Usage

```python
from prompts import load_prompt

# Load a prompt
system_prompt = load_prompt('default_system')
session_template = load_prompt('session_name_generation')

# Use with variables
prompt = session_template.format(human_msg="Hello", ai_msg="Hi there!")
```