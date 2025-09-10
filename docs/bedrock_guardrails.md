# Bedrock Guardrails Implementation

This document explains the Bedrock Guardrails implementation added to the Research Data Insights project.

## Overview

Bedrock Guardrails have been integrated to protect against:

- Inappropriate content (sexual, violence, hate, insults, misconduct)
- Prompt injection attacks
- Sensitive information exposure (emails, phone numbers, SSNs, credit cards)
- Off-topic content not suitable for academic research

## Implementation Details

### Infrastructure (CDK)

The guardrails are defined in `cdk/stacks/api-stack.ts`:

```typescript
const bedrockGuardrail = new bedrock.CfnGuardrail(this, "BedrockGuardrail", {
  name: `${id}-research-guardrail`,
  description: "Guardrail for research data insights application",
  // Content filtering, PII detection, and topic policies
});
```

### Lambda Integration

The text generation Lambda function has been updated to:

1. **Input Filtering**: Check user queries before processing
2. **Output Filtering**: Validate AI responses before returning
3. **Graceful Handling**: Provide appropriate messages when content is blocked

### Configuration

Guardrails are configured with:

- **Content Filters**: HIGH strength for sexual, violence, hate, misconduct, and prompt attacks
- **PII Detection**: Blocks emails, phone numbers, SSNs, and credit card numbers
- **Topic Policies**: Prevents discussions of inappropriate content for academic research

## Usage

### Automatic Protection

Guardrails are automatically applied to:

- All user input queries
- All AI-generated responses
- No additional configuration required

### Testing

Use the provided test script:

```bash
cd cdk/lambda/text_generation
python test_guardrails.py
```

### Monitoring

Guardrail actions are logged in CloudWatch. Look for:

- `Guardrail check failed` warnings
- `GUARDRAIL_INTERVENED` actions in logs

## Deployment

1. **Deploy Infrastructure**:

   ```bash
   cd cdk
   npm run build
   cdk deploy
   ```

2. **Update Lambda Dependencies**:

   ```bash
   cd lambda/text_generation
   pip-compile requirements.in
   ```

3. **Redeploy Lambda**:
   The CI/CD pipeline will automatically rebuild and deploy the Lambda function.

## Error Handling

If guardrails fail:

- Input failures: Query processing continues with warning logged
- Output failures: Response filtering continues with warning logged
- Service unavailable: System continues without guardrail protection

## Customization

To modify guardrail settings:

1. Update the `bedrockGuardrail` configuration in `api-stack.ts`
2. Adjust filter strengths, add/remove PII types, or modify topic policies
3. Redeploy the CDK stack

## Cost Considerations

- Guardrails add ~$0.75 per 1,000 input units and ~$1.00 per 1,000 output units
- Monitor usage through AWS Cost Explorer
- Consider implementing caching for repeated queries if cost becomes significant

## Troubleshooting

### Common Issues

1. **Guardrail not found**: Ensure the guardrail is deployed and the ID is correct
2. **Permission denied**: Verify Lambda has `bedrock:ApplyGuardrail` permission
3. **High latency**: Guardrails add ~100-200ms per request

### Debug Steps

1. Check CloudWatch logs for guardrail-related errors
2. Verify SSM parameter contains correct guardrail ID
3. Test guardrails independently using the test script
4. Ensure boto3 version supports guardrails (>=1.34.0)
