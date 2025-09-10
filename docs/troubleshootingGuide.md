# Troubleshooting Guide

## Table of Contents

- [Troubleshooting Guide](#troubleshooting-guide)
  - [Table of Contents](#table-of-contents)
  - [Common Issues](#common-issues)
    - [Deployment Issues](#deployment-issues)
    - [Authentication Issues](#authentication-issues)
    - [Lambda Function Issues](#lambda-function-issues)
    - [Database Issues](#database-issues)
    - [API Gateway Issues](#api-gateway-issues)
    - [Amplify Frontend Issues](#amplify-frontend-issues)
    - [S3 and File Upload Issues](#s3-and-file-upload-issues)
    - [Bedrock and AI Model Issues](#bedrock-and-ai-model-issues)
    - [Vector Database Issues](#vector-database-issues)
    - [Chat and RAG Issues](#chat-and-rag-issues)
    - [Collaborator Management Issues](#collaborator-management-issues)
    - [Data Ingestion Issues](#data-ingestion-issues)
  - [Debugging Tools and Techniques](#debugging-tools-and-techniques)
  - [Performance Issues](#performance-issues)
  - [Security Issues](#security-issues)
  - [Monitoring and Logging](#monitoring-and-logging)
  - [Getting Help](#getting-help)

## Common Issues

### Deployment Issues

#### CDK Bootstrap Not Run

**Problem**: `Error: Need to perform AWS CDK bootstrap in this environment`

**Solution**:

```powershell
# Bootstrap CDK in your AWS account/region
cdk bootstrap aws://<YOUR_AWS_ACCOUNT_ID>/<YOUR_ACCOUNT_REGION> --profile <your-profile-name>
```

#### Version Compatibility Issues

**Problem**: CDK version mismatch or Node.js version incompatibility

**Solution**:

- Ensure you have Node.js version 20.0.0 or higher
- Update CDK to version 2.146.0 or higher:

```powershell
npm install -g aws-cdk@latest
```

- Check versions:

```powershell
node --version
cdk --version
```

#### Missing Secrets or Parameters

**Problem**: Deployment fails due to missing GitHub token or database credentials

**Solution**:

1. Verify secrets exist in AWS Secrets Manager:

```powershell
aws secretsmanager list-secrets --profile <your-profile-name>
```

2. Recreate missing secrets:

```powershell
# GitHub token
aws secretsmanager create-secret `
    --name github-personal-access-token `
    --secret-string '{"my-github-token": "<YOUR-GITHUB-TOKEN>"}' `
    --profile <your-profile-name>

# Database credentials
aws secretsmanager create-secret `
    --name RDISecrets `
    --secret-string '{"DB_Username":"<YOUR-DB-USERNAME>"}' `
    --profile <your-profile-name>
```

3. Check SSM parameters:

```powershell
aws ssm get-parameter --name "rdi-owner-name" --profile <your-profile-name>
aws ssm get-parameter --name "/RDI/AllowedEmailDomains" --with-decryption --profile <your-profile-name>
```

#### Stack Context Issues

**Problem**: Missing or incorrect context parameters during deployment

**Solution**:
Ensure all required context parameters are provided:

```powershell
cdk deploy --all `
 --parameters <your-stack-prefix>-Amplify:githubRepoName=Research-Data-Insights `
 --context StackPrefix=<your-stack-prefix> `
 --context environment=dev `
 --context version=1.2.0 `
 --context githubRepo=Research-Data-Insights `
 --profile <your-profile-name>
```

### Authentication Issues

#### Cognito User Pool Configuration

**Problem**: Users cannot sign up or sign in

**Solutions**:

1. Check allowed email domains:

```powershell
aws ssm get-parameter --name "/RDI/AllowedEmailDomains" --with-decryption --profile <your-profile-name>
```

2. Verify user pool settings in AWS Console:

   - Go to Amazon Cognito
   - Check user pool configuration
   - Verify sign-up and sign-in policies

3. Check user attributes and verification settings

#### CORS Issues

**Problem**: Frontend cannot communicate with API due to CORS errors

**Solution**:

1. Check API Gateway CORS configuration
2. Verify that the frontend domain is allowed in CORS settings
3. Check browser developer tools for specific CORS error messages

### Lambda Function Issues

#### Cold Start Timeouts

**Problem**: Lambda functions timing out on first invocation

**Solutions**:

1. Increase Lambda timeout in CDK stack configuration
2. Consider using provisioned concurrency for critical functions
3. Optimize Lambda package size and dependencies

#### Memory Issues

**Problem**: Lambda functions running out of memory

**Solution**:

1. Check CloudWatch logs for memory usage patterns
2. Increase Lambda memory allocation in CDK configuration
3. Optimize code to reduce memory footprint

#### Package Size Too Large

**Problem**: Lambda deployment package exceeds size limits

**Solutions**:

1. Use Lambda layers for common dependencies
2. Remove unnecessary dependencies from `requirements.txt`
3. Use Docker-based Lambda deployments for larger packages

#### Environment Variable Issues

**Problem**: Lambda functions cannot access required environment variables

**Solution**:

1. Check Lambda configuration in AWS Console
2. Verify environment variables are set correctly in CDK stack
3. Ensure proper IAM permissions for accessing secrets/parameters

### Database Issues

#### RDS Connection Failures

**Problem**: Lambda functions cannot connect to PostgreSQL database

**Solutions**:

1. Check VPC configuration and security groups
2. Verify RDS Proxy configuration
3. Check database credentials in Secrets Manager
4. Ensure Lambda functions are in the correct VPC subnets

#### pgvector Extension Issues

**Problem**: Vector similarity search not working

**Solutions**:

1. Verify pgvector extension is installed:

```sql
SELECT * FROM pg_extension WHERE extname = 'vector';
```

2. If not installed, run in database:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

3. Check embedding table structure and indexes

#### Database Migration Issues

**Problem**: Database schema not properly initialized

**Solution**:

1. Check CloudWatch logs for database setup Lambda
2. Manually run migration scripts if needed
3. Verify database connection and permissions

### API Gateway Issues

#### 404 Not Found Errors

**Problem**: API endpoints returning 404 errors

**Solutions**:

1. Check API Gateway resource configuration
2. Verify Lambda integration is properly set up
3. Check request path and method matching

#### 500 Internal Server Errors

**Problem**: API returning internal server errors

**Solutions**:

1. Check Lambda function CloudWatch logs
2. Verify Lambda function has proper permissions
3. Check for unhandled exceptions in Lambda code

#### Rate Limiting Issues

**Problem**: API requests being throttled

**Solution**:

1. Check API Gateway throttling settings
2. Implement exponential backoff in client code
3. Consider upgrading API Gateway plan if needed

### Amplify Frontend Issues

#### Build Failures

**Problem**: Amplify build failing during deployment

**Solutions**:

1. Check Amplify build logs in AWS Console
2. Verify `package.json` dependencies
3. Check for environment-specific build settings
4. Ensure all required environment variables are set

#### Environment Configuration

**Problem**: Frontend cannot connect to backend services

**Solutions**:

1. Check Amplify environment variables:
   - API endpoints
   - Cognito configuration
   - AWS region settings
2. Verify `src/aws-exports.js` or equivalent configuration file

#### Deployment Branch Issues

**Problem**: Wrong branch being deployed by Amplify

**Solution**:

1. Check Amplify app configuration
2. Verify connected repository and branch
3. Update branch settings in Amplify console

### S3 and File Upload Issues

#### Presigned URL Failures

**Problem**: File uploads failing with presigned URLs

**Solutions**:

1. Check S3 bucket CORS configuration
2. Verify presigned URL expiration time
3. Check S3 bucket permissions and policies
4. Ensure Lambda function has proper S3 permissions

#### File Processing Issues

**Problem**: Uploaded files not being processed correctly

**Solutions**:

1. Check file format compatibility (PDF, DOCX, etc.)
2. Verify Lambda function for text extraction
3. Check CloudWatch logs for processing errors
4. Ensure proper file metadata and naming

### Bedrock and AI Model Issues

#### Model Access Denied

**Problem**: Cannot access Bedrock models

**Solutions**:

1. Enable required models in Bedrock console:
   - Amazon Titan Embeddings V2
   - Meta Llama 3 70B Instruct
2. Check IAM permissions for Bedrock access
3. Verify region availability for models

#### Embedding Generation Failures

**Problem**: Text embeddings not being generated

**Solutions**:

1. Check input text size limits
2. Verify Bedrock model permissions
3. Check for rate limiting issues
4. Validate text preprocessing

#### Guardrails Issues

**Problem**: Bedrock guardrails blocking legitimate content

**Solutions**:

1. Review guardrail configuration
2. Adjust sensitivity settings
3. Check guardrail version (DRAFT vs published)
4. Test with different content types

### Vector Database Issues

#### Embedding Search Performance

**Problem**: Slow similarity search performance

**Solutions**:

1. Check database indexes on embedding columns
2. Optimize vector search parameters
3. Consider database performance tuning
4. Monitor database CPU and memory usage

#### Embedding Dimension Mismatch

**Problem**: Vector dimensions don't match between embeddings

**Solution**:

1. Verify consistent embedding model usage
2. Check embedding generation parameters
3. Recreate embeddings if model changed

### Chat and RAG Issues

#### No Relevant Documents Retrieved

**Problem**: RAG system not finding relevant context

**Solutions**:

1. Check document indexing and embeddings
2. Adjust similarity search thresholds
3. Verify document metadata and types
4. Review search query preprocessing

#### Chat History Issues

**Problem**: Conversation history not persisting

**Solutions**:

1. Check DynamoDB table configuration
2. Verify session ID generation and usage
3. Check Lambda permissions for DynamoDB access
4. Review chat history table structure

#### Response Quality Issues

**Problem**: AI responses are poor quality or incorrect

**Solutions**:

1. Review custom prompts in database
2. Adjust RAG retrieval parameters
3. Check document quality and relevance
4. Consider prompt engineering improvements

### Collaborator Management Issues

#### Cannot Add Collaborators

**Problem**: Adding collaborators fails or throws errors

**Solutions**:

1. Verify the user email exists in the system
2. Check if user is already a collaborator
3. Ensure proper permissions for the agenda owner
4. Check API Gateway logs for specific errors

#### Cannot Remove Collaborators

**Problem**: Removing collaborators fails or doesn't work

**Solutions**:

1. Verify you have owner permissions for the agenda
2. Check that the collaborator ID exists in the database
3. Ensure proper foreign key constraints are handled
4. Check for related data that might prevent deletion

#### Access Control Issues

**Problem**: Collaborators can't access shared agendas or see wrong data

**Solutions**:

1. Check database foreign key relationships
2. Verify JWT token validation in Lambda authorizers
3. Ensure proper user_id mapping between Cognito and database
4. Check agenda_collaborators table entries

### Data Ingestion Issues

#### File Upload Failures

**Problem**: Files not uploading to S3 or processing failing

**Solutions**:

1. Check S3 bucket permissions and CORS configuration
2. Verify presigned URL generation and expiration
3. Check file size limits (Lambda has 500MB limit for temporary files)
4. Ensure supported file formats: PDF, DOCX, CSV, MP3, TXT
5. Check CloudWatch logs for the data ingestion Lambda function

#### Document Processing Errors

**Problem**: Uploaded files not being processed or vectorized

**Solutions**:

1. Check CloudWatch logs for data ingestion Lambda:

```powershell
aws logs filter-log-events --log-group-name "/aws/lambda/data-ingestion-function" --filter-pattern "ERROR" --profile <your-profile-name>
```

2. Common processing issues:

   - **PDF extraction failures**: Check if PDF is password-protected or corrupted
   - **DOCX parsing errors**: Verify document format and encoding
   - **CSV parsing issues**: Check delimiter format and encoding (UTF-8 expected)
   - **MP3 transcription failures**: Verify audio quality and format
   - **Memory issues**: Large files may exceed Lambda memory limits

3. Check S3 bucket structure:

```
bucket/
├── agendas/
│   └── {agenda_id}/
│       ├── context_documents/
│       └── observation_documents/
```

#### Vector Database Issues

**Problem**: Documents uploaded but not searchable in chat

**Solutions**:

1. Check pgvector extension installation and configuration
2. Verify embedding generation logs:

```powershell
aws logs filter-log-events --log-group-name "/aws/lambda/data-ingestion-function" --filter-pattern "embedding" --profile <your-profile-name>
```

3. Check langchain_pg_collection and langchain_pg_embedding tables:

```sql
-- Check if collections are created
SELECT name, cmetadata FROM langchain_pg_collection;

-- Check embedding count per collection
SELECT collection_id, COUNT(*) as embedding_count
FROM langchain_pg_embedding
GROUP BY collection_id;
```

4. Verify Bedrock embedding model access and permissions

#### File Format Specific Issues

##### PDF Processing Issues

**Problem**: PDF text extraction failing or incomplete

**Solutions**:

1. Check for password-protected PDFs
2. Verify PDF is not corrupted or scanned image
3. For scanned PDFs, consider OCR preprocessing
4. Check CloudWatch logs for PyPDF2 errors

##### DOCX Processing Issues

**Problem**: Word document processing failing

**Solutions**:

1. Verify DOCX format compatibility
2. Check for embedded objects that may cause issues
3. Ensure document is not corrupted
4. Check python-docx library limitations in logs

##### CSV Processing Issues

**Problem**: CSV file not being parsed correctly

**Solutions**:

1. Verify CSV encoding (UTF-8 expected)
2. Check delimiter format (comma-separated expected)
3. Ensure proper headers in first row
4. Check for empty rows or malformed data

##### MP3 Transcription Issues

**Problem**: Audio files not being transcribed

**Solutions**:

1. Check audio quality and format compatibility
2. Verify AWS Transcribe service limits and quotas
3. Check audio file size (Transcribe has file size limits)
4. Monitor Transcribe job status in AWS Console
5. Check for supported audio formats (MP3, MP4, WAV, FLAC)

#### S3 Event Trigger Issues

**Problem**: S3 uploads not triggering data ingestion Lambda

**Solutions**:

1. Check S3 bucket event configuration
2. Verify Lambda trigger is properly configured
3. Check CloudWatch logs for S3 event processing
4. Ensure bucket names match environment variables:
   - `RDI_DATA_INGESTION_BUCKET`
   - `EMBEDDING_BUCKET_NAME`
   - `SCORING_BUCKET`

#### Individual Response Parsing Issues

**Problem**: Research observations not being split into individual responses

**Solutions**:

1. Check LLM response parsing in CloudWatch logs
2. Verify Bedrock model access for Llama 3 70B
3. Check individual_responses table for stored data:

```sql
SELECT observation_id, COUNT(*) as response_count
FROM individual_responses
GROUP BY observation_id;
```

4. For CSV files, responses are stored directly without LLM parsing
5. Check JSON parsing errors in logs for non-CSV files

#### Upload Status Not Updating

**Problem**: Document upload_status stuck in 'processing' state

**Solutions**:

1. Check data ingestion Lambda completion status
2. Verify database update queries in CloudWatch logs
3. Check for Lambda timeout issues
4. Manually update status if needed:

```sql
UPDATE context_documents
SET upload_status = 'uploaded'
WHERE id_context_doc = '<document_id>';

UPDATE research_observations
SET upload_status = 'uploaded'
WHERE id_research_observations = '<observation_id>';
```

#### Semantic Chunking Issues

**Problem**: Documents not being properly chunked for search

**Solutions**:

1. Check BedrockEmbeddings initialization
2. Verify SemanticChunker configuration
3. Monitor chunk sizes and counts in logs
4. Check for text preprocessing issues

#### Debug Data Ingestion Process

To debug the complete data ingestion flow:

1. **Check S3 upload**:

```powershell
aws s3 ls s3://<bucket-name>/agendas/<agenda-id>/ --recursive --profile <your-profile-name>
```

2. **Monitor Lambda execution**:

```powershell
aws logs tail /aws/lambda/<data-ingestion-function-name> --follow --profile <your-profile-name>
```

3. **Check database entries**:

```sql
-- Check document records
SELECT * FROM context_documents WHERE upload_status = 'processing';
SELECT * FROM research_observations WHERE upload_status = 'processing';

-- Check vector embeddings
SELECT COUNT(*) FROM langchain_pg_embedding WHERE collection_id = '<doc_id>';
```

4. **Verify environment variables** in Lambda console:
   - `SM_DB_CREDENTIALS`
   - `RDS_PROXY_ENDPOINT`
   - `BUCKET`
   - `EMBEDDING_BUCKET_NAME`
   - `SCORING_BUCKET`
   - `EMBEDDING_MODEL_PARAM`

## Debugging Tools and Techniques

### CloudWatch Logs

1. Access CloudWatch Logs for each Lambda function
2. Set up log groups with appropriate retention periods
3. Use CloudWatch Insights for advanced log analysis

### AWS X-Ray Tracing

1. Enable X-Ray tracing for Lambda functions
2. Use service maps to identify bottlenecks
3. Analyze request traces for performance issues

### Local Development

1. Use AWS SAM for local Lambda testing
2. Set up local PostgreSQL with pgvector for development
3. Use environment variables for local frontend configuration

### Database Monitoring

1. Enable RDS Performance Insights
2. Monitor connection counts and query performance
3. Set up CloudWatch alarms for database metrics

## Getting Help

### AWS Support

- Use AWS Support cases for infrastructure issues
- Check AWS Service Health Dashboard
- Review AWS documentation and best practices

### Community Resources

- AWS Forums and Stack Overflow
- GitHub Issues for project-specific problems
- AWS re:Post for community support

### Internal Escalation

1. Check application logs and metrics first
2. Document error conditions and reproduction steps
3. Escalate to development team with detailed information

### Useful AWS CLI Commands

Check resource status:

```powershell
# List CloudFormation stacks
aws cloudformation list-stacks --profile <your-profile-name>

# Check Lambda function status
aws lambda list-functions --profile <your-profile-name>

# View RDS instances
aws rds describe-db-instances --profile <your-profile-name>

# Check S3 buckets
aws s3 ls --profile <your-profile-name>
```

Monitor resources:

```powershell
# Get CloudWatch logs
aws logs describe-log-groups --profile <your-profile-name>

# Check recent Lambda errors
aws logs filter-log-events --log-group-name "/aws/lambda/<function-name>" --filter-pattern "ERROR" --profile <your-profile-name>
```

Remember to replace `<your-profile-name>` and other placeholder values with your actual configuration when running these commands.
