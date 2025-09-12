# Scoring Prompts

This folder contains prompt templates used by the scoring Lambda function.

## Available Prompts

### `base_scoring.txt`
Base prompt template for scoring individual responses against research metrics.

**Variables:**
- `{{metric_name}}` - Name of the scoring metric
- `{{metric_description}}` - Description of what the metric measures
- `{{text}}` - The response text to be scored

**Output:** Numeric score (1-10 scale)

## Usage

```python
from prompts import load_prompt

# Load the prompt template
template = load_prompt('base_scoring')

# Render with variables
prompt = render_prompt(template, 
                      text=response_text,
                      metric_name="Critical Thinking",
                      metric_description="Evidence of analytical reasoning")
```

## Template Syntax

The scoring prompts support both Jinja-style (`{{variable}}`) and Python format (`{variable}`) placeholders for maximum flexibility.